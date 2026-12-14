/** Presentation helpers for the active-session list. */
export function describeUserAgent(ua: string | null | undefined): string {
  const s = String(ua ?? ""); if (!s) return "Unknown device";
  const browser = /Edg(e|A|iOS)?\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\/|FxiOS\//.test(s) ? "Firefox" : /CriOS\/|Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) && /Version\//.test(s) ? "Safari" : "Browser";
  const os = /iPhone|iPad|iPod/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "macOS" : /CrOS/.test(s) ? "ChromeOS" : /Linux/.test(s) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}
/** Coarse IP for display (the user's own sessions only): a.b.x.x / first IPv6 groups. */
export function maskIp(ip: string | null | undefined): string {
  const s = String(ip ?? "").trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return s.split(".").slice(0, 2).join(".") + ".x.x";
  if (s.includes(":")) return s.split(":").slice(0, 2).join(":") + "::";
  return "";
}
