/** Privacy: strip personal data/secrets from text BEFORE it is sent to the model or stored. */
const RULES: [RegExp, string][] = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/\b(?:gsk_|sk-|sbp_|sb_secret_|ghp_|xox[bp]-)[A-Za-z0-9_-]{8,}/g, "[secret]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.?[A-Za-z0-9_-]*/g, "[secret]"],
  [/\b(password|passcode|pwd|passwd|pin)\b\s*(?:is|:|=)?\s*\S+/gi, "$1 [redacted]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[number]"],
  [/(?<![\d-])(?!\d{4}-\d{2}-\d{2})\+?\d[\d ().-]{8,}\d(?!\d)/g, "[phone]"],
];
export function redact(s: string): { text: string; redacted: boolean } {
  let t = String(s ?? ""), hit = false;
  for (const [re, rep] of RULES) { re.lastIndex = 0; if (re.test(t)) { hit = true; re.lastIndex = 0; t = t.replace(re, rep); } }
  return { text: t, redacted: hit };
}
