/**
 * fetch() with a hard deadline, for server-side Supabase calls (middleware, server components, actions).
 * Without it an unreachable or black-holed Supabase host makes every request wait for the platform's connect
 * timeout (30 s or more): a backend outage then looks like a frozen site instead of the empty/error states the
 * pages already render. Uses AbortController + setTimeout so it also runs in the edge/middleware runtime.
 */
export const SERVER_FETCH_TIMEOUT_MS = 8_000;
export const MIDDLEWARE_FETCH_TIMEOUT_MS = 5_000;

export function envTimeout(fallback: number): number {
  const n = Number(process.env.SUPABASE_FETCH_TIMEOUT_MS);
  return Number.isFinite(n) && n >= 500 && n <= 60_000 ? n : fallback;
}

export function timeoutFetch(ms: number = SERVER_FETCH_TIMEOUT_MS, base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error(`Supabase request timed out after ${ms} ms`)), ms);
    const caller = init?.signal;
    const onCallerAbort = () => ctrl.abort(caller?.reason);
    if (caller) { if (caller.aborted) ctrl.abort(caller.reason); else caller.addEventListener("abort", onCallerAbort, { once: true }); }
    try {
      return await base(input, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener("abort", onCallerAbort);
    }
  };
}
