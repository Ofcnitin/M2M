/** Rules for a NEW password (sign-up already requires 8+; bcrypt only uses the first 72 bytes). */
export const PASSWORD_MIN = 8, PASSWORD_MAX = 72;
const COMMON = new Set(["password", "password1", "password123", "12345678", "123456789", "1234567890", "qwertyui", "qwerty123", "iloveyou", "11111111", "00000000", "abc12345", "letmein1", "welcome1", "admin123", "monkey123", "dragon123", "football1", "sunshine1", "princess1", "m2mcomics", "comics123"]);

export function validateNewPassword(o: { password: unknown; current?: unknown; email?: string | null; username?: string | null }): { ok: true } | { ok: false; error: string } {
  if (typeof o.password !== "string") return { ok: false, error: "Enter a new password." };
  const p = o.password;
  if (p.length < PASSWORD_MIN) return { ok: false, error: `Use at least ${PASSWORD_MIN} characters.` };
  if (new TextEncoder().encode(p).length > PASSWORD_MAX) return { ok: false, error: `Use at most ${PASSWORD_MAX} bytes (about 70 characters).` };
  if (!p.trim()) return { ok: false, error: "A password cannot be only spaces." };
  if (new Set(p).size === 1) return { ok: false, error: "Choose a less repetitive password." };
  if (typeof o.current === "string" && p === o.current) return { ok: false, error: "Your new password must be different from the current one." };
  const low = p.toLowerCase(); const local = (o.email ?? "").split("@")[0].toLowerCase(), user = (o.username ?? "").toLowerCase();
  if ((local.length >= 4 && low.includes(local)) || (user.length >= 4 && low.includes(user))) return { ok: false, error: "Do not include your email or username in your password." };
  if (COMMON.has(low)) return { ok: false, error: "That password is too common. Choose another." };
  return { ok: true };
}
