import type { Express, Request, Response, NextFunction } from "express";

function sameOrigin(req: Request) {
  const origin = req.get("origin");
  if (!origin) return true;
  if (origin === "null") return false;
  try {
    const parsed = new URL(origin);
    const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto || req.protocol;
    return (
      parsed.host === req.get("host") && parsed.protocol === `${protocol}:`
    );
  } catch {
    return false;
  }
}

function protectMutationOrigin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (
    req.method === "POST" &&
    req.path.startsWith("/api/trpc") &&
    !sameOrigin(req)
  ) {
    res.status(403).json({ error: "cross-origin mutation ditolak" });
    return;
  }
  next();
}

export function installSecurityMiddleware(app: Express) {
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(self), geolocation=(), payment=()"
    );
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    if (process.env.NODE_ENV === "production") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    next();
  });
  app.use(protectMutationOrigin);
}
