import { defineConfig, devices } from "@playwright/test";

// Browser end-to-end tests for the ANONYMOUS/public journeys, runnable without any
// production account. Authenticated journeys (registration, creator studio, upload,
// moderation) need a staging Supabase project and are documented in
// docs/RELEASE_VERIFICATION_REPORT.md — they are not faked here.
//
// Run locally:  npm run build && npx playwright install chromium && npm run test:e2e
// CI:           the "e2e" job builds, starts `next start`, and runs this config.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const node = process.execPath.includes(" ") ? `"${process.execPath}"` : process.execPath;

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `${node} node_modules/next/dist/bin/next start --port ${PORT} --hostname 127.0.0.1`,
    // Liveness route with no backend dependency: `/` queries Supabase, which hangs against the dummy CI URL.
    url: `http://127.0.0.1:${PORT}/api/live`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "ci-dummy-anon-key",
      NEXT_PUBLIC_CDN_URL: process.env.NEXT_PUBLIC_CDN_URL ?? "https://media.example.com",
    },
  },
});
