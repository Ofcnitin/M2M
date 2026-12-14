const cdn = process.env.NEXT_PUBLIC_CDN_URL ? new URL(process.env.NEXT_PUBLIC_CDN_URL).hostname : undefined;

// CSP note: globals.css imports the Sora font from Google Fonts. The previous policy
// blocked that stylesheet (style-src) and its font files (font-src), so text silently
// fell back. The two Google font origins are allowed explicitly and nothing else is
// widened. Self-hosting the font would remove these two origins — see docs/SECURITY.md.
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob: https:",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.r2.cloudflarestorage.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: csp },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

export default {
  images: { remotePatterns: cdn ? [{ protocol: "https", hostname: cdn }] : [] },
  // Next's parallel route-prerender workers can race while creating the same
  // bracketed dynamic-route directories on Windows. Keep local Windows builds deterministic.
  ...(process.platform === "win32" ? { experimental: { cpus: 1, webpackBuildWorker: false } } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
