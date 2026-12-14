export const GRACE_DAYS = 14;
/** The three explicit confirmations required before a deletion request is sent. */
export function deletionConfirmed(o: { typed: unknown; username: string | null | undefined; acknowledged: unknown }): { ok: true } | { ok: false; error: string } {
  if (!o.username) return { ok: false, error: "Could not confirm your account." };
  if (String(o.typed ?? "").trim().toLowerCase().replace(/^@/, "") !== o.username.toLowerCase()) return { ok: false, error: "Type your username exactly to confirm." };
  if (o.acknowledged !== "on" && o.acknowledged !== true) return { ok: false, error: "Tick the box to confirm you understand this cannot be undone after the waiting period." };
  return { ok: true };
}
export const daysLeft = (scheduledIso: string, now = Date.now()): number => Math.max(0, Math.ceil((Date.parse(scheduledIso) - now) / 86_400_000));
