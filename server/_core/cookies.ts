import type { CookieOptions, Request } from "express";

/**
 * Mark the session cookie Secure only when the browser is actually on HTTPS.
 * Forcing `secure` on plain-HTTP localhost makes browsers drop the cookie and
 * silently blocks local login. Both direct TLS and reverse-proxy termination
 * are handled.
 */
export function getSessionCookieOptions(req: Request): CookieOptions {
  const forwarded = req.headers?.["x-forwarded-proto"];
  const forwardedProto = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
    ?.split(",")[0]
    ?.trim();
  const secure =
    req.secure === true ||
    req.protocol === "https" ||
    forwardedProto === "https";
  return { httpOnly: true, path: "/", sameSite: "lax", secure };
}
