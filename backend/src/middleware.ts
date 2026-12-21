/**
 * Cross-cutting middleware: in-memory rate limiting (no new dependency),
 * request logging (method/path/status/duration only — never bodies,
 * query strings or secrets) and a centralized JSON error handler that
 * never leaks stack traces or internal messages on 5xx.
 */
import { NextFunction, Request, Response } from "express";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** Bucket name so auth and general limits count separately. */
  name: string;
  /** Paths (req.path) exempt from this limiter. */
  skipPaths?: string[];
}

interface Bucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.RATE_LIMIT_DISABLED === "1") {
      next();
      return;
    }
    if (options.skipPaths?.includes(req.path)) {
      next();
      return;
    }
    const now = Date.now();
    // Opportunistic cleanup so the map cannot grow unboundedly.
    if (buckets.size > 10_000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key);
      }
    }
    const key = `${options.name}:${req.ip || req.socket?.remoteAddress || "unknown"}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, options.max - bucket.count);
    res.setHeader("X-RateLimit-Limit", String(options.max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));
    if (bucket.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: "Trop de requêtes. Réessayez dans quelques instants.",
        retryAfterSeconds,
      });
      return;
    }
    next();
  };
}

function envInt(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

const isTest = () => process.env.NODE_ENV === "test";

/** General API limit: RATE_LIMIT_MAX per RATE_LIMIT_WINDOW_MS (per IP). */
export function generalRateLimiter() {
  return createRateLimiter({
    name: "general",
    windowMs: envInt("RATE_LIMIT_WINDOW_MS", 15 * 60_000),
    // Effectively disabled under tests unless explicitly configured.
    max: envInt("RATE_LIMIT_MAX", isTest() ? 100_000 : 600),
    skipPaths: ["/api/health"],
  });
}

/** Stricter limit for credential endpoints (login/register/2FA). */
export function authRateLimiter() {
  return createRateLimiter({
    name: "auth",
    windowMs: envInt("AUTH_RATE_LIMIT_WINDOW_MS", 15 * 60_000),
    max: envInt("AUTH_RATE_LIMIT_MAX", isTest() ? 100_000 : 20),
  });
}

/** Logs `METHOD /path STATUS Nms` on response finish. No bodies/secrets. */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  res.on("finish", () => {
    if (isTest() && process.env.REQUEST_LOG !== "1") return;
    console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - startedAt}ms`);
  });
  next();
}

/** Centralized error handler: JSON only, no stack or internal detail. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const candidate = err as { status?: unknown; statusCode?: unknown; type?: unknown };
  const rawStatus =
    typeof candidate?.status === "number"
      ? candidate.status
      : typeof candidate?.statusCode === "number"
        ? candidate.statusCode
        : 500;
  const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  if (status >= 500) {
    // Server-side only; the client gets a generic message.
    console.error(err instanceof Error ? err.message : "Erreur serveur.");
    res.status(status).json({ error: "Erreur serveur." });
    return;
  }
  const message =
    candidate?.type === "entity.parse.failed"
      ? "Corps JSON invalide."
      : err instanceof Error && err.message
        ? err.message
        : "Requête invalide.";
  res.status(status).json({ error: message });
}
