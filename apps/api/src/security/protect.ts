import { createHash, timingSafeEqual } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { ApiError } from "@todoke/shared";
import type { Context, MiddlewareHandler } from "hono";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Whether a request carries the operator's credential (`Authorization: Bearer <secret>`).
 * Only the registrar's actions need it; everything else is protected by what it proves
 * (a zero-knowledge proof, a signed pass) and by the rate limit. Compared through a hash, so the
 * comparison takes the same time whatever the guess. Without a configured secret every request
 * counts as the operator's (local development; the Lambda refuses to start that way).
 */
export function operatorCheck(secret: string | undefined): (c: Context) => boolean {
  if (!secret) return () => true;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const expected = digest(secret);
  return (c) => {
    const match = /^Bearer (.+)$/.exec(c.req.header("Authorization") ?? "");
    return match?.[1] !== undefined && timingSafeEqual(digest(match[1]), expected);
  };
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
