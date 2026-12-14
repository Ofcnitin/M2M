import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersResponseStoreSelfContainedConfig } from "@vinext/cloudflare/cache/config";

// Set M2M_WORKER_NAME at build/deploy time to isolate staging from production.
// The cache bucket follows the Worker name unless explicitly overridden.
const workerName = process.env.M2M_WORKER_NAME?.trim() || "m2m-web";
if (!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(workerName)) {
  throw new Error("M2M_WORKER_NAME must be a 2–63 character lowercase Worker name using letters, numbers and hyphens.");
}
const cacheBucket = process.env.M2M_CACHE_BUCKET?.trim() || `${workerName}-response-store-cache-bodies`;
if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(cacheBucket)) {
  throw new Error("M2M_CACHE_BUCKET must be a valid 3–63 character lowercase R2 bucket name.");
}

const cache = await createWorkersResponseStoreSelfContainedConfig({
  worker: workerName,
  bucket: cacheBucket,
});

export default defineConfig({
  worker: defineWorker({
    ...cache,
    name: workerName,
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ...cache.env,
      ASSETS: bindings.assets(),
    },
  }),
});
