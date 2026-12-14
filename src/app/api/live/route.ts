// Liveness only: proves the server process is up. No backend or configuration dependency (see /api/health for readiness).
export const dynamic = "force-dynamic";
export function GET() {
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
