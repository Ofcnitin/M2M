/** Separate admin session cookie. Kept import-free so Edge middleware can use it. */
export const PORTAL_COOKIE = "m2m-admin-auth";
export const portalCookieOptions = () => ({ name: PORTAL_COOKIE, path: "/", sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 12 });
