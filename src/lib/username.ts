/** Client/server mirror of the DB rules in migration 0032 (the database remains the authority). */
export const USERNAME_RE = /^[a-z0-9_]{3,30}$/;
export const USERNAME_COOLDOWN_DAYS = 30;

export type UsernameVerdict = "invalid" | "reserved" | "taken" | "similar" | "held" | "available";

export const normalizeUsername = (v: unknown): string => String(v ?? "").normalize("NFKC").trim().toLowerCase().replace(/^@/, "");

/** Syntax only (no database): lowercase letters, digits, underscore; 3-30; no leading/trailing/double underscore. */
export function validateUsernameSyntax(raw: unknown): { ok: true; username: string } | { ok: false; error: string } {
  const u = normalizeUsername(raw);
  if (u.length < 3) return { ok: false, error: "Usernames need at least 3 characters." };
  if (u.length > 30) return { ok: false, error: "Usernames can be at most 30 characters." };
  if (!USERNAME_RE.test(u)) return { ok: false, error: "Use only lowercase letters, numbers and underscores." };
  if (/^_|_$|__/.test(u)) return { ok: false, error: "Underscores cannot start, end or repeat in a username." };
  return { ok: true, username: u };
}

/** Same skeleton as SQL username_skeleton(): 0->o, 1/i->l, 3->e, 5->s, '_' removed, rn->m, vv->w. */
export function usernameSkeleton(u: string): string {
  const map: Record<string, string> = { "0": "o", "1": "l", i: "l", "3": "e", "5": "s" };
  return u.toLowerCase().replace(/[01i35]/g, (c) => map[c]).replace(/_/g, "").replace(/rn/g, "m").replace(/vv/g, "w");
}

const MESSAGES: Record<UsernameVerdict, string> = {
  available: "Available",
  invalid: "That username is not valid.",
  reserved: "That username is reserved.",
  taken: "That username is already taken.",
  similar: "That username is too similar to an existing one.",
  held: "That username was recently released and is on hold.",
};
export const verdictMessage = (v: UsernameVerdict): string => MESSAGES[v] ?? MESSAGES.invalid;
export const isVerdict = (v: unknown): v is UsernameVerdict => typeof v === "string" && v in MESSAGES;

/** Maps a Postgres error from the profiles update (guard trigger) to a user-facing message. */
export function usernameErrorMessage(err: { code?: string; message?: string } | null | undefined): string {
  const m = err?.message ?? "";
  if (m.includes("username_cooldown")) return `You can change your username once every ${USERNAME_COOLDOWN_DAYS} days.`;
  const hit = /username_unavailable:(\w+)/.exec(m);
  if (hit && isVerdict(hit[1])) return verdictMessage(hit[1]);
  if (err?.code === "23505") return verdictMessage("taken");
  if (err?.code === "23514") return verdictMessage("invalid");
  return "Could not change your username. Please try again.";
}
