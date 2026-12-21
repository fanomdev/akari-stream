import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker-kuhi/index.js';

const ORIGIN = 'https://kuhi-origin.example';

interface UpstreamCall {
  url: string;
  method: string;
  headers: Headers;
}

function mockUpstream(handler: (call: UpstreamCall) => Response | Promise<Response>) {
  const calls: UpstreamCall[] = [];
  const mock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    const call = { url, method: init?.method ?? 'GET', headers };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal('fetch', mock);
  return { mock, calls };
}

function call(workerRequest: Request, origin = ORIGIN) {
  return worker.fetch(workerRequest, { KUHI_ORIGIN: origin });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('akari-kuhi worker: request validation', () => {
  it('answers CORS preflight without touching the upstream', async () => {
    const { mock } = mockUpstream(() => new Response('should not be called'));
    const response = await call(new Request('https://akari-kuhi.example/proxy_m3u8', { method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-methods')).toBe('GET,HEAD,POST,OPTIONS');
    expect(response.headers.get('access-control-allow-headers')).toContain('Range');
    expect(response.headers.get('access-control-expose-headers')).toContain('Content-Range');
    expect(mock).not.toHaveBeenCalled();
  });

  it('rejects methods other than GET, HEAD and OPTIONS', async () => {
    const { mock } = mockUpstream(() => new Response('nope'));
    const response = await call(new Request('https://akari-kuhi.example/proxy_m3u8', { method: 'POST' }));
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await response.json()).toEqual({ detail: 'Method not allowed.' });
    expect(mock).not.toHaveBeenCalled();
  });

  it('forwards POST bodies for the /anilist GraphQL relay only', async () => {
    const bodies: Array<string | null> = [];
    const methods: string[] = [];
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        urls.push(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
        methods.push(init?.method ?? 'GET');
        bodies.push(init?.body ? await new Response(init.body as BodyInit).text() : null);
        return new Response('{"data":{"Media":{"episodes":25}}}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const payload = JSON.stringify({ query: 'query($id:Int){ Media(id:$id,type:ANIME){ episodes } }', variables: { id: 16498 } });
    const relay = await call(
      new Request('https://akari-kuhi.example/anilist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: payload,
      }),
    );
    expect(relay.status).toBe(200);
    expect(urls[0]).toBe(`${ORIGIN}/anilist`);
    expect(methods[0]).toBe('POST');
    expect(bodies[0]).toBe(payload);
    expect(await relay.json()).toEqual({ data: { Media: { episodes: 25 } } });
    expect(relay.headers.get('access-control-allow-origin')).toBe('*');

    const blocked = await call(
      new Request('https://akari-kuhi.example/proxy_m3u8', { method: 'POST', body: 'x' }),
    );
    expect(blocked.status).toBe(405);
    expect(methods).toHaveLength(1);
  });

  it('returns 500 when KUHI_ORIGIN is missing or is not a bare HTTP(S) origin', async () => {
    const { mock } = mockUpstream(() => new Response('nope'));
    const badOrigins = ['', '   ', 'not a url', 'ftp://kuhi.example', 'https://kuhi.example/api', 'https://user:pass@kuhi.example'];
    for (const origin of badOrigins) {
      const response = await call(new Request('https://akari-kuhi.example/health'), origin);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ detail: 'KUHI_ORIGIN is not configured with a valid origin.' });
    }
    expect(mock).not.toHaveBeenCalled();
  });

  it('accepts origins with a trailing slash', async () => {
    const { calls } = mockUpstream(() => new Response('{"status":"ok"}', { status: 200 }));
    const response = await call(new Request('https://akari-kuhi.example/health'), `${ORIGIN}/`);
    expect(response.status).toBe(200);
    expect(calls[0].url).toBe(`${ORIGIN}/health`);
  });
});

describe('akari-kuhi worker: proxying', () => {
  it('forwards path, query, Range and Accept, and sets a deliberate user agent', async () => {
    const { calls } = mockUpstream(
      () =>
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 206,
          headers: {
            'content-type': 'video/mp2t',
            'content-range': 'bytes 0-3/400',
            'content-length': '4',
            'accept-ranges': 'bytes',
          },
        }),
    );

    const response = await call(
      new Request('https://akari-kuhi.example/proxy_segment?url=https%3A%2F%2Fcdn.example%2Fseg.ts&referer=https%3A%2F%2Fsite.example%2F', {
        headers: { Range: 'bytes=0-3', Accept: '*/*', 'Accept-Encoding': 'br', Origin: 'https://akari-stream.vercel.app' },
      }),
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${ORIGIN}/proxy_segment?url=https%3A%2F%2Fcdn.example%2Fseg.ts&referer=https%3A%2F%2Fsite.example%2F`);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].headers.get('range')).toBe('bytes=0-3');
    expect(calls[0].headers.get('accept')).toBe('*/*');
    expect(calls[0].headers.get('user-agent')).toBe('AKARI-kuhi-proxy/1.0');
    expect(calls[0].headers.get('accept-encoding')).toBeNull();
    expect(calls[0].headers.get('origin')).toBeNull();

    expect(response.status).toBe(206);
    expect(response.headers.get('content-type')).toBe('video/mp2t');
    expect(response.headers.get('content-range')).toBe('bytes 0-3/400');
    expect(response.headers.get('content-length')).toBe('4');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-expose-headers')).toContain('Content-Range');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([1, 2, 3, 4]);
  });

  it('preserves upstream error statuses and JSON detail bodies', async () => {
    mockUpstream(() => new Response(JSON.stringify({ detail: 'Kuhi has no source' }), { status: 404, headers: { 'content-type': 'application/json' } }));
    const response = await call(new Request('https://akari-kuhi.example/anime/extract/999999?e=1&type=sub'));
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await response.json()).toEqual({ detail: 'Kuhi has no source' });
  });

  it('returns 502 when the upstream fetch throws', async () => {
    mockUpstream(() => Promise.reject(new TypeError('network down')));
    const response = await call(new Request('https://akari-kuhi.example/health'));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ detail: 'The Kuhi stream service could not be reached.' });
  });

  it('handles HEAD with an empty body and forwarded length', async () => {
    const { calls } = mockUpstream(
      () => new Response(null, { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl', 'content-length': '512' } }),
    );
    const response = await call(new Request('https://akari-kuhi.example/proxy_m3u8?url=https%3A%2F%2Fcdn.example%2Fm.m3u8&referer=x', { method: 'HEAD' }));
    expect(calls[0].method).toBe('HEAD');
    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
    expect(response.headers.get('content-length')).toBe('512');
    expect(response.headers.get('content-type')).toBe('application/vnd.apple.mpegurl');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
  });

  it('defaults accept-ranges to bytes when the upstream omits it', async () => {
    mockUpstream(() => new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } }));
    const response = await call(new Request('https://akari-kuhi.example/health'));
    expect(response.headers.get('accept-ranges')).toBe('bytes');
  });
});
