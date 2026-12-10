import { getConnInfo } from "@hono/node-server/conninfo";
import type { ApiError } from "@todoke/shared";
import type { Context, MiddlewareHandler } from "hono";
import { bearerAuth } from "hono/bearer-auth";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Requires `Authorization: Bearer <secret>` on every request that changes state or spends
 * (starting runs, issuing and funding passes, settlement, returns). Reads stay public.
 * Hono's `bearerAuth` compares the secret through a hash, so the check is constant time.
 * Without a secret the guard is off (local development); the server refuses that in production.
 */
export function protectWrites(secret: string | undefined): MiddlewareHandler {
  if (!secret) return (_c, next) => next();
  const auth = bearerAuth({ token: secret });
  return (c, next) => (SAFE_METHODS.has(c.req.method) ? next() : auth(c, next));
}

export type RateLimitOptions = { max: number; windowMs: number; now?: () => number };

/** The caller's socket address. `app.request` in tests has none, so they share one bucket. */
function clientKey(c: Context): string {
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Fixed-window rate limit on state-changing requests, per client address (in memory).
 * Behind a proxy every client would share the proxy's address: put the limit at the gateway then.
 */
export function rateLimitWrites(options: RateLimitOptions): MiddlewareHandler {
  const now = options.now ?? Date.now;
  const buckets = new Map<string, { resetAt: number; count: number }>();

  return (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    const t = now();
    if (buckets.size > 1000) {
      for (const [key, b] of buckets) if (b.resetAt <= t) buckets.delete(key);
    }
    const key = clientKey(c);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= t) {
      bucket = { resetAt: t + options.windowMs, count: 0 };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      const body: ApiError = { error: { code: "rate_limited", message: "Too many requests" } };
      c.header("Retry-After", String(Math.ceil((bucket.resetAt - t) / 1000)));
      return Promise.resolve(c.json(body, 429));
    }
    return next();
  };
}
