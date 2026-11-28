import type { Request, RequestHandler } from "express";
import { tooMany } from "./errors.js";
import { clientIp } from "./http.js";

// In-process fixed-window counters. One backend instance is the supported topology;
// running several instances needs a shared store (Redis) behind this same interface.
type Window = { count: number; resetAt: number };
const windows = new Map<string, Window>();

export type RateResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

export function consume(key: string, limit: number, windowMs: number, now = Date.now()): RateResult {
  let w = windows.get(key);
  if (!w || w.resetAt <= now) {
    w = { count: 0, resetAt: now + windowMs };
    windows.set(key, w);
  }
  w.count += 1;
  const allowed = w.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - w.count),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((w.resetAt - now) / 1000)),
  };
}

export function peek(key: string, now = Date.now()): { count: number; retryAfterSeconds: number } {
  const w = windows.get(key);
  if (!w || w.resetAt <= now) return { count: 0, retryAfterSeconds: 0 };
  return { count: w.count, retryAfterSeconds: Math.max(1, Math.ceil((w.resetAt - now) / 1000)) };
}

export function reset(key: string): void {
  windows.delete(key);
}

export function resetAllRateLimits(): void {
  windows.clear();
}

export function enforce(key: string, limit: number, windowMs: number): void {
  const r = consume(key, limit, windowMs);
  if (!r.allowed) throw tooMany(r.retryAfterSeconds);
}

export function isLoopback(ip: string | null): boolean {
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

export function rateLimit(opts: {
  name: string;
  limit: number;
  windowMs: number;
  key?: (req: Request) => string;
  skip?: (req: Request) => boolean;
}): RequestHandler {
  return (req, _res, next) => {
    if (opts.skip?.(req)) return next();
    const k = `${opts.name}:${opts.key ? opts.key(req) : (clientIp(req) ?? "unknown")}`;
    const r = consume(k, opts.limit, opts.windowMs);
    if (!r.allowed) return next(tooMany(r.retryAfterSeconds));
    next();
  };
}

const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
}, 60_000);
sweeper.unref();
