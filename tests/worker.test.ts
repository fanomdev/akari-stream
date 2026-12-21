import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker/src/index';
import type { Env } from '../worker/src/env';

let ipCounter = 0;

function createEnv(overrides: Partial<Env> = {}): Env {
  return {
    CORS_ORIGINS: 'https://akari.example',
    EDGE_CACHE: 'false',
    RATE_LIMIT_PER_MINUTE: '120',
    ...overrides,
  };
}

function createContext(): { ctx: ExecutionContext; flush: () => Promise<void> } {
  const pending: Array<Promise<unknown>> = [];
  const ctx = {
    waitUntil(promise: Promise<unknown>) {
      pending.push(Promise.resolve(promise));
    },
    passThroughOnException() {},
  } as unknown as ExecutionContext;
  return { ctx, flush: async () => void (await Promise.allSettled(pending)) };
}

function call(
  path: string,
  init: { method?: string; headers?: Record<string, string>; url?: string } = {},
  env: Env = createEnv(),
) {
  ipCounter += 1;
  const headers: Record<string, string> = { 'cf-connecting-ip': `203.0.113.${ipCounter % 250}`, ...(init.headers ?? {}) };
  const request = new Request(`${init.url ?? 'https://api.akari.test'}${path}`, { method: init.method ?? 'GET', headers });
  const { ctx, flush } = createContext();
  return { request, env, ctx, flush, response: worker.fetch(request, env, ctx) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Worker basics', () => {
  it('serves API info at / and /v1 with security headers and request id', async () => {
    const { response, flush } = call('/');
    const res = await response;
    await flush();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-akari-request-id')).toMatch(/[0-9a-f-]{36}/);
    const body = (await res.json()) as { service: string; endpoints: Record<string, string> };
    expect(body.service).toBe('akari-api');
    expect(body.endpoints.health).toBe('/v1/health');

    const v1 = await call('/v1').response;
    expect(v1.status).toBe(200);
  });

  it('reports feature flags from env on /v1/health', async () => {
    const res = await call(
      '/v1/health',
      {},
      createEnv({ RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) } as unknown as RateLimit }),
    ).response;
    const body = (await res.json()) as { status: string; features: Record<string, string | boolean> };
    expect(body.status).toBe('ok');
    expect(body.features).toMatchObject({
      movieMetadata: 'Cinemeta',
      edgeCache: false,
      rateLimiter: 'binding',
      subtitleCache: 'disabled',
    });
    expect(res.headers.get('x-ratelimit-limit')).toBe('120');
  });

  it('returns 404 for unknown endpoints and never leaks stack traces', async () => {
    const res = await call('/v1/nope').response;
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Endpoint not found.' });
  });

  it('allows GET and OPTIONS only', async () => {
    const post = await call('/v1/health', { method: 'POST', headers: { Origin: 'https://akari.example' } }).response;
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, OPTIONS');
    expect(post.headers.get('access-control-allow-origin')).toBe('https://akari.example');

    const del = await call('/v1/health', { method: 'DELETE' }).response;
    expect(del.status).toBe(405);
  });
});

describe('CORS and origin allowlist', () => {
  it('echoes the origin for allow-listed cross-origin GET requests and adds Vary', async () => {
    const res = await call('/v1/health', { headers: { Origin: 'https://akari.example' } }).response;
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://akari.example');
    expect(res.headers.get('vary')).toBe('Origin');
  });

  it('treats same-origin requests as allowed even when not listed', async () => {
    const res = await call('/v1/health', { headers: { Origin: 'https://api.akari.test' } }).response;
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://api.akari.test');
  });

  it('rejects unknown origins and malformed Origin headers with 403', async () => {
    const res = await call('/v1/health', { headers: { Origin: 'https://evil.example' } }).response;
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(await res.json()).toEqual({ error: 'Origin is not allowed.' });

    const malformed = await call('/v1/health', { headers: { Origin: 'null' } }).response;
    expect(malformed.status).toBe(403);
  });

  it('answers preflight requests with 204 for allowed origins and 403 otherwise', async () => {
    const ok = await call('/v1/search', {
      method: 'OPTIONS',
      headers: { Origin: 'https://akari.example', 'Access-Control-Request-Method': 'GET' },
    }).response;
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://akari.example');
    expect(ok.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
    expect(ok.headers.get('access-control-max-age')).toBe('86400');

    const denied = await call('/v1/search', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }).response;
    expect(denied.status).toBe(403);
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('normalises trailing slashes in CORS_ORIGINS entries', async () => {
    const env = createEnv({ CORS_ORIGINS: ' https://akari.example/ , https://preview.example ' });
    const res = await call('/v1/health', { headers: { Origin: 'https://preview.example' } }, env).response;
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://preview.example');
  });
});

describe('rate limiting', () => {
  it('uses the distributed binding and returns 429 with Retry-After when denied', async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const env = createEnv({ RATE_LIMITER: { limit } as unknown as RateLimit });
    const { response, flush } = call('/v1/health', { headers: { 'cf-connecting-ip': '198.51.100.77' } }, env);
    const res = await response;
    await flush();
    expect(limit).toHaveBeenCalledWith({ key: '198.51.100.77' });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(res.headers.get('x-ratelimit-remaining')).toBe('0');
    expect(await res.json()).toEqual({ error: 'Too many requests. Slow down for a moment and try again.' });
  });

  it('falls back to the in-isolate limiter when the binding throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const env = createEnv({
      RATE_LIMITER: {
        limit: vi.fn(async () => {
          throw new Error('binding unavailable');
        }),
      } as unknown as RateLimit,
      RATE_LIMIT_PER_MINUTE: '10',
    });
    const headers = { 'cf-connecting-ip': '198.51.100.88' };
    for (let i = 1; i <= 10; i += 1) {
      const res = await call('/v1/health', { headers }, env).response;
      expect(res.status).toBe(200);
      expect(res.headers.get('x-ratelimit-remaining')).toBe(String(10 - i));
    }
    const blocked = await call('/v1/health', { headers }, env).response;
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('does not rate limit non-API paths', async () => {
    const env = createEnv({
      RATE_LIMITER: { limit: vi.fn(async () => ({ success: false })) } as unknown as RateLimit,
    });
    const res = await call('/', {}, env).response;
    expect(res.status).toBe(200);
    expect(res.headers.get('x-ratelimit-limit')).toBeNull();
  });
});

describe('/v1/subtitles', () => {
  const srtUrl = 'https://archive.org/download/sintel/sintel.en.srt';

  it('rejects missing and unapproved sources without making any outbound request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect((await call('/v1/subtitles').response).status).toBe(400);
    const cases = [
      'http://archive.org/download/sintel/sintel.en.srt',
      'https://evil.example/download/sintel/sintel.en.srt',
      'https://archive.org/details/sintel',
      'https://archive.org/download/sintel/sintel.srt.exe',
      'https://user@archive.org/download/sintel/sintel.srt',
    ];
    for (const src of cases) {
      const res = await call(`/v1/subtitles?src=${encodeURIComponent(src)}`).response;
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toContain('application/json');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches an allow-listed SRT, converts it to WebVTT and sends no-store on errors only', async () => {
    const srt = '1\n00:00:01,000 --> 00:00:02,500\nHello from Sintel\n';
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(srt, { status: 200, headers: { 'content-type': 'text/plain', 'content-length': String(srt.length) } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { response, flush } = call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`);
    const res = await response;
    await flush();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/vtt; charset=utf-8');
    expect(res.headers.get('x-akari-subtitle-cache')).toBe('miss');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    const body = await res.text();
    expect(body.startsWith('WEBVTT\n\n')).toBe(true);
    expect(body).toContain('00:00:01.000 --> 00:00:02.500');
    expect(body).toContain('Hello from Sintel');

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(srtUrl);
    expect(calledInit.redirect).toBe('manual');
    expect(calledInit.headers).toMatchObject({ 'User-Agent': 'AKARI/1.0 (subtitle proxy)' });
  });

  it('refuses upstream redirects and upstream HTTP errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'http://169.254.169.254/latest/meta-data/' } }))
      .mockResolvedValueOnce(new Response('missing', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const redirect = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(redirect.status).toBe(502);
    expect(redirect.headers.get('cache-control')).toBe('no-store');
    expect(await redirect.json()).toEqual({ error: 'Subtitle source redirected unexpectedly.' });

    const notFound = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(notFound.status).toBe(502);
    expect(await notFound.json()).toEqual({ error: 'Subtitle source returned 404.' });
  });

  it('rejects HTML responses, oversized declared bodies and oversized streams', async () => {
    const html = '<!DOCTYPE html><html><body>Login page</body></html>';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(html, { status: 200 })));
    const htmlRes = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(htmlRes.status).toBe(400);
    expect(await htmlRes.json()).toEqual({ error: 'Subtitle source did not return a subtitle file.' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('small', { status: 200, headers: { 'content-length': String(600 * 1024) } })),
    );
    const declared = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(declared.status).toBe(413);

    const big = 'a'.repeat(512 * 1024 + 64);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(big, { status: 200 })));
    const streamed = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(streamed.status).toBe(413);
    expect(await streamed.json()).toEqual({ error: 'Subtitle file is too large.' });
  });

  it('maps upstream network failures to 502 without leaking details', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:443'))));
    const res = await call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`).response;
    expect(res.status).toBe(502);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ error: 'Subtitles could not be loaded right now.' });
    expect(body).not.toContain('ECONNREFUSED');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('reports R2 cache misses and hits when a SUBTITLE_CACHE bucket is bound', async () => {
    const store = new Map<string, { body: string; uploaded: Date }>();
    const bucket = {
      get: vi.fn(async (key: string) => {
        const hit = store.get(key);
        return hit ? { text: async () => hit.body, uploaded: hit.uploaded } : null;
      }),
      put: vi.fn(async (key: string, value: string) => {
        store.set(key, { body: value, uploaded: new Date() });
      }),
      delete: vi.fn(async (key: string) => {
        store.delete(key);
      }),
    };
    const env = createEnv({ SUBTITLE_CACHE: bucket as unknown as R2Bucket });
    const srt = '1\n00:00:03,000 --> 00:00:04,000\nCached line\n';
    const fetchMock = vi.fn(async () => new Response(srt, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`, {}, env);
    const firstRes = await first.response;
    await first.flush();
    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get('x-akari-subtitle-cache')).toBe('miss');
    expect(await firstRes.text()).toContain('Cached line');
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(vi.mocked(bucket.put).mock.calls[0][0]).toMatch(/^vtt\/v1\/[0-9a-f]{64}\.vtt$/);

    const second = call(`/v1/subtitles?src=${encodeURIComponent(srtUrl)}`, {}, env);
    const secondRes = await second.response;
    await second.flush();
    expect(secondRes.headers.get('x-akari-subtitle-cache')).toBe('r2');
    expect(await secondRes.text()).toContain('Cached line');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
