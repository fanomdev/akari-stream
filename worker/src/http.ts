import type { Env } from './env';

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

const DEFAULT_DEV_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

export function jsonResponse(
  body: unknown,
  init: { status?: number; cacheControl?: string; headers?: Record<string, string> } = {},
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': init.cacheControl ?? 'no-store',
    ...SECURITY_HEADERS,
    ...init.headers,
  });
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

export function errorResponse(status: number, message: string, headers: Record<string, string> = {}): Response {
  return jsonResponse({ error: message }, { status, cacheControl: 'no-store', headers });
}

export function allowedOrigins(env: Env): string[] {
  if (env.CORS_ORIGINS === undefined) return DEFAULT_DEV_ORIGINS;
  return env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isOriginAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    if (new URL(origin).origin === new URL(request.url).origin) return true;
  } catch {
    return false;
  }
  const allowed = allowedOrigins(env);
  if (allowed.includes('*')) return true;
  return allowed.includes(origin.replace(/\/+$/, ''));
}

export function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  const base: Record<string, string> = { Vary: 'Origin' };
  if (!origin || !isOriginAllowed(request, env)) return base;
  return {
    ...base,
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

export function preflightResponse(request: Request, env: Env): Response {
  if (!isOriginAllowed(request, env)) {
    return errorResponse(403, 'Origin is not allowed.', { Vary: 'Origin' });
  }
  return new Response(null, { status: 204, headers: { ...corsHeaders(request, env), ...SECURITY_HEADERS } });
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;

export function configuredRateLimit(env: Env): number {
  const parsed = Number(env.RATE_LIMIT_PER_MINUTE ?? 120);
  if (!Number.isFinite(parsed)) return 120;
  return Math.min(1200, Math.max(10, Math.floor(parsed)));
}

function clientKey(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'anonymous'
  );
}

/**
 * Uses Cloudflare's distributed Rate Limiting binding when one is configured,
 * otherwise falls back to a per-isolate fixed window. The fallback is useful for
 * local development and small deployments, but is not global across colos.
 */
export async function checkRateLimit(request: Request, env: Env): Promise<RateLimitResult> {
  const limit = configuredRateLimit(env);
  const key = clientKey(request);

  if (env.RATE_LIMITER) {
    try {
      const outcome = await env.RATE_LIMITER.limit({ key });
      return {
        allowed: outcome.success,
        limit,
        remaining: outcome.success ? Math.max(0, limit - 1) : 0,
        resetSeconds: 60,
      };
    } catch (error) {
      console.error('rate_limit_binding_error', error instanceof Error ? error.message : String(error));
    }
  }

  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    if (memoryBuckets.size > 2000) {
      for (const bucketKey of memoryBuckets.keys()) {
        if (memoryBuckets.size <= 1500) break;
        memoryBuckets.delete(bucketKey);
      }
    }
    return { allowed: true, limit, remaining: limit - 1, resetSeconds: 60 };
  }

  existing.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetSeconds,
  };
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetSeconds),
  };
  if (!result.allowed) headers['Retry-After'] = String(result.resetSeconds);
  return headers;
}

export function finalizeResponse(
  request: Request,
  env: Env,
  response: Response,
  requestId: string,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request, env))) headers.set(key, value);
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  headers.set('X-Akari-Request-Id', requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
