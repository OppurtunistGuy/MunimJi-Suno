import type { NextFunction, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { ERROR_CODES } from '../../shared/toolsContract.ts';

function normalizeHost(value: string): string {
  return value.trim().toLowerCase().replace(/:\d+$/, (portSuffix) => {
    return portSuffix === ':80' || portSuffix === ':443' ? '' : portSuffix;
  });
}

function firstHeader(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) || '';
}

/**
 * Resolves the client IP used as the rate-limit key.
 *
 * The left-most X-Forwarded-For entry is written by the caller and can be
 * spoofed to dodge per-IP limits, so it is only used as a last resort:
 * - On Vercel, the platform-set `x-real-ip` / `x-vercel-forwarded-for` headers win.
 * - With TRUST_PROXY_HOPS=N (N >= 1), the Nth entry from the right of
 *   X-Forwarded-For is used (the address seen by your N trusted proxies).
 *   TRUST_PROXY_HOPS=0 ignores X-Forwarded-For and uses the socket address.
 * - Otherwise the legacy behaviour (left-most entry) is kept so that hosts with
 *   an unknown proxy chain do not end up sharing one rate-limit bucket.
 */
export function extractClientIp(
  req: {
    ip?: string;
    headers?: IncomingMessage['headers'];
    socket?: { remoteAddress?: string | null };
  },
  env: { VERCEL?: string; TRUST_PROXY_HOPS?: string } = process.env
): string {
  const clean = (value: string) => value.trim().replace(/^::ffff:/i, '') || 'unknown';
  const socketIp = req.ip || req.socket?.remoteAddress || '';

  if (env.VERCEL) {
    const vercelIp =
      firstHeader(req.headers?.['x-vercel-forwarded-for']).split(',')[0] ||
      firstHeader(req.headers?.['x-real-ip']);
    if (vercelIp.trim()) return clean(vercelIp);
  }

  const forwarded = firstHeader(req.headers?.['x-forwarded-for'])
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const hopsRaw = (env.TRUST_PROXY_HOPS ?? '').trim();
  if (hopsRaw !== '' && Number.isInteger(Number(hopsRaw)) && Number(hopsRaw) >= 0) {
    const hops = Number(hopsRaw);
    if (hops === 0 || forwarded.length === 0) return clean(socketIp || 'unknown');
    return clean(forwarded[Math.max(0, forwarded.length - hops)]);
  }

  return clean(forwarded[0] || socketIp || 'unknown');
}

export interface OriginCheckOptions {
  originHeader?: string | string[];
  hostHeader?: string | string[];
  forwardedHostHeader?: string | string[];
  allowedOriginsCsv?: string;
  appUrlEnv?: string;
  firebaseProjectId?: string;
}

export function isAllowedBrowserOrigin(opts: OriginCheckOptions): boolean {
  const rawOrigin = Array.isArray(opts.originHeader) ? opts.originHeader[0] : opts.originHeader;
  if (rawOrigin === undefined || rawOrigin === '') {
    // Non-browser scripts / Node SDK / curl requests do not emit an Origin header.
    // Rate limiting and Firebase Bearer verification still protect routes.
    return true;
  }

  const trimmedOrigin = rawOrigin.trim();
  if (!trimmedOrigin || trimmedOrigin.toLowerCase() === 'null') {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(trimmedOrigin);
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }

  const originHostname = parsedOrigin.hostname.toLowerCase();
  const originHost = normalizeHost(parsedOrigin.host);

  // 1. Always permit local development loopback origins
  if (originHostname === 'localhost' || originHostname === '127.0.0.1' || originHostname === '[::1]') {
    return true;
  }

  // 2. Match incoming Host / X-Forwarded-Host header (same-origin browser calls)
  const rawForwardedHost = Array.isArray(opts.forwardedHostHeader)
    ? opts.forwardedHostHeader[0]
    : opts.forwardedHostHeader;
  const rawHost = Array.isArray(opts.hostHeader) ? opts.hostHeader[0] : opts.hostHeader;
  for (const h of [rawForwardedHost, rawHost]) {
    if (h && normalizeHost(h) === originHost) {
      return true;
    }
  }

  // 3. Permit official AI Studio preview / Google AI Studio shell origins
  if (
    originHostname === 'aistudio.google.com' ||
    originHostname.endsWith('.aistudio.google.com') ||
    /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(originHostname)
  ) {
    return true;
  }

  // 4. Permit configured APP_URL origin if present
  const appUrl = (opts.appUrlEnv ?? process.env.APP_URL ?? '').trim();
  if (appUrl) {
    try {
      const parsedAppUrl = new URL(appUrl);
      if (normalizeHost(parsedAppUrl.host) === originHost) {
        return true;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }

  // 5. Permit this project's official Firebase Hosting domains if configured
  const projectId = (opts.firebaseProjectId ?? process.env.FIREBASE_PROJECT_ID ?? '').trim().toLowerCase();
  if (projectId) {
    if (originHostname === `${projectId}.web.app` || originHostname === `${projectId}.firebaseapp.com`) {
      return true;
    }
  }

  // 6. Explicit owner-configured ALLOWED_ORIGINS allowlist (comma-separated URLs or hostnames)
  const csv = (opts.allowedOriginsCsv ?? process.env.ALLOWED_ORIGINS ?? '').trim();
  if (csv) {
    for (const entry of csv.split(',')) {
      const cleaned = entry.trim().toLowerCase();
      if (!cleaned) continue;
      if (cleaned === '*') {
        // Explicit wildcard intentionally unsupported for anti-cloning
        continue;
      }
      if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
        try {
          const allowedUrl = new URL(cleaned);
          if (
            allowedUrl.protocol === parsedOrigin.protocol &&
            normalizeHost(allowedUrl.host) === originHost
          ) {
            return true;
          }
        } catch {
          // ignore malformed entry
        }
      } else if (normalizeHost(cleaned) === originHost || cleaned === originHostname) {
        return true;
      }
    }
  }

  return false;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  count: number;
}

export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: { maxRequests: number; windowMs: number; maxKeys?: number }) {
    this.maxRequests = Math.max(1, options.maxRequests);
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxKeys = options.maxKeys ?? 5000;
  }

  private pruneStaleBuckets(cutoff: number): void {
    for (const [key, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        this.buckets.delete(key);
      } else if (active.length !== timestamps.length) {
        this.buckets.set(key, active);
      }
    }
  }

  check(key: string, nowMs = Date.now()): RateLimitCheckResult {
    const cutoff = nowMs - this.windowMs;
    if (this.buckets.size > this.maxKeys) {
      this.pruneStaleBuckets(cutoff);
    }

    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((t) => t > cutoff);

    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
        count: active.length,
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSec: 0,
      count: active.length,
    };
  }
}

export function originProtectionMiddleware(req: Request, res: Response, next: NextFunction) {
  const allowed = isAllowedBrowserOrigin({
    originHeader: req.headers.origin,
    hostHeader: req.headers.host,
    forwardedHostHeader: req.headers['x-forwarded-host'],
  });
  if (!allowed) {
    return res.status(403).json({
      ok: false,
      error: {
        code: 'ORIGIN_NOT_ALLOWED',
        message: 'Unauthorized origin blocked by Munim Ji anti-cloning guard.',
      },
    });
  }
  return next();
}

export function rateLimitMiddleware(options: {
  maxRequests: number;
  windowMs: number;
  keyPrefix: string;
}) {
  const limiter = new SlidingWindowRateLimiter({
    maxRequests: options.maxRequests,
    windowMs: options.windowMs,
  });
  return (req: Request, res: Response, next: NextFunction) => {
    const clientIp = extractClientIp(req);
    const result = limiter.check(`${options.keyPrefix}:${clientIp}`);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: {
          code: ERROR_CODES.RATE_LIMITED,
          message: `Too many requests from this IP. Please retry in ${result.retryAfterSec}s.`,
          retryAfterSec: result.retryAfterSec,
        },
      });
    }
    return next();
  };
}
