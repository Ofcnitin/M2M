#!/usr/bin/env node
// Runs every migration + every SQL suite against a real, throwaway PostgreSQL using an
// embedded (rootless, no Docker) server. Complements:
//   scripts/test-db.sh          — full local Supabase (Docker + CLI)
//   scripts/test-db-local.sh    — plain local PostgreSQL you already run
// Usage: npm run test:db:embedded
//
// It creates a disposable database, never touches production, and exits non-zero on the
// first failing suite (all suites still run and are reported).
import EmbeddedPostgres from "embedded-postgres";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";

const ROOT = process.cwd();
const PORT = Number(process.env.PG_TEST_PORT ?? 55432);
const DB = process.env.PG_TEST_DB ?? "m2mtest";
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "m2m-pg-"));

const epg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "postgres",
  password: "postgres",
  port: PORT,
  persistent: false,
  // Windows can inherit a legacy code page (for example WIN1252), which cannot
  // send Unicode SQL comments from migrations. Keep the disposable test DB UTF-8.
  initdbFlags: ["--no-locale", "--encoding=UTF8"],
  // Postgres refuses to run as root (CI containers, some VMs): let embedded-postgres create/use a postgres user.
  createPostgresUser: typeof process.getuid === "function" && process.getuid() === 0,
  onLog: () => {},
});

const runFile = async (client, file) => {
  const sql = fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("\\")) // psql meta-commands
    .join("\n");
  await client.query(sql);
};

let client;
let failed = 0;
try {
  await epg.initialise();
  await epg.start();
  await epg.createDatabase(DB).catch(() => {});
  client = new pg.Client({ host: "127.0.0.1", port: PORT, user: "postgres", password: "postgres", database: DB });
  await client.connect();

  await runFile(client, path.join(ROOT, "scripts/supabase-stub.sql"));

  const migrations = fs.readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const m of migrations) {
    process.stdout.write(`migration ${m} ... `);
    await runFile(client, path.join(ROOT, "supabase/migrations", m));
    console.log("ok");
  }

  const tests = fs.readdirSync(path.join(ROOT, "supabase/tests")).filter((f) => f.endsWith(".sql")).sort();
  for (const t of tests) {
    process.stdout.write(`test ${t} ... `);
    try {
      await runFile(client, path.join(ROOT, "supabase/tests", t));
      console.log("PASS");
    } catch (e) {
      failed++;
      console.log("FAIL");
      console.log("    " + String(e.message).slice(0, 1200));
    }
    try { await client.query("rollback"); await client.query("reset role"); } catch { /* ignore */ }
  }
} finally {
  if (client) await client.end().catch(() => {});
  if (process.platform === "win32") {
    // embedded-postgres' Windows stop() can miss its child's exit event after
    // taskkill, leaving the test process and temporary data directory hanging.
    const pgCtl = path.join(ROOT, "node_modules", "@embedded-postgres", "windows-x64", "native", "bin", "pg_ctl.exe");
    const stop = spawnSync(pgCtl, ["-D", dataDir, "-m", "fast", "-w", "stop"], { stdio: "ignore", timeout: 15_000, windowsHide: true });
    const pidFile = path.join(dataDir, "postmaster.pid");
    if (stop.status !== 0 && fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, "utf8").split(/\r?\n/, 1)[0]);
      if (Number.isInteger(pid) && pid > 0) spawnSync("taskkill", ["/pid", String(pid), "/f", "/t"], { stdio: "ignore", timeout: 10_000, windowsHide: true });
    }
  } else {
    await epg.stop().catch(() => {});
  }
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
}

console.log(failed ? `\n${failed} SQL SUITE(S) FAILED` : "\nALL SQL SUITES PASSED");
process.exitCode = failed ? 1 : 0;
