import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkerBackendError, fetchWorkerJson, resolveWorkerBase, workerBackendEnabled } from '../src/lib/backend';

function backendError(fn: () => unknown): WorkerBackendError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerBackendError);
    return error as WorkerBackendError;
  }
  throw new Error('Expected WorkerBackendError');
}

describe('resolveWorkerBase', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reports whether the Worker backend is configured', () => {
    vi.stubEnv('AKARI_API_URL', '');
    expect(workerBackendEnabled()).toBe(false);
    vi.stubEnv('AKARI_API_URL', '   ');
    expect(workerBackendEnabled()).toBe(false);
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    expect(workerBackendEnabled()).toBe(true);
  });

  it('accepts an HTTPS origin with or without a trailing slash', () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev/');
    expect(resolveWorkerBase()).toBe('https://akari-api.example.workers.dev');
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    expect(resolveWorkerBase()).toBe('https://akari-api.example.workers.dev');
  });

  it('rejects paths, credentials, invalid URLs and non-HTTPS production origins', () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev/v1');
    expect(backendError(() => resolveWorkerBase()).status).toBe(500);
    vi.stubEnv('AKARI_API_URL', 'https://user:pass@akari-api.example.workers.dev');
    expect(backendError(() => resolveWorkerBase()).message).toMatch(/credentials/);
    vi.stubEnv('AKARI_API_URL', 'not a url');
    expect(backendError(() => resolveWorkerBase()).message).toMatch(/valid URL/);
    vi.stubEnv('AKARI_API_URL', 'http://akari-api.example.workers.dev');
    vi.stubEnv('NODE_ENV', 'production');
    expect(backendError(() => resolveWorkerBase()).message).toMatch(/HTTPS/);
  });

  it('allows plain HTTP only for local hosts in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AKARI_API_URL', 'http://localhost:8787');
    expect(resolveWorkerBase()).toBe('http://localhost:8787');
    vi.stubEnv('AKARI_API_URL', 'http://127.0.0.1:8787/');
    expect(resolveWorkerBase()).toBe('http://127.0.0.1:8787');
  });

  it('throws when AKARI_API_URL is missing', () => {
    vi.stubEnv('AKARI_API_URL', '');
    expect(backendError(() => resolveWorkerBase()).message).toMatch(/not configured/);
  });
});

describe('fetchWorkerJson', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('builds the upstream URL with defined params only and parses JSON', async () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ items: [1, 2] }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const data = await fetchWorkerJson<{ items: number[] }>('/v1/search', {
      q: 'sintel',
      kind: 'all',
      genre: undefined,
      year: null,
      page: 2,
      perPage: 24,
    });

    expect(data).toEqual({ items: [1, 2] });
    const [target, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(target.origin).toBe('https://akari-api.example.workers.dev');
    expect(target.pathname).toBe('/v1/search');
    expect(Array.from(target.searchParams.entries())).toEqual([
      ['q', 'sintel'],
      ['kind', 'all'],
      ['page', '2'],
      ['perPage', '24'],
    ]);
    expect((init.headers as Record<string, string>).Accept).toBe('application/json');
  });

  it('surfaces the Worker error message and status', async () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Title not found.' }), { status: 404 })),
    );
    await expect(fetchWorkerJson('/v1/detail', { kind: 'anime', id: '1' })).rejects.toMatchObject({
      name: 'WorkerBackendError',
      status: 404,
      message: 'Title not found.',
    });
  });

  it('uses a generic message for non-JSON error bodies', async () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })));
    await expect(fetchWorkerJson('/v1/home')).rejects.toMatchObject({
      status: 502,
      message: 'The AKARI catalog service returned 502.',
    });
  });

  it('maps network failures to 503 and unreadable successes to 502', async () => {
    vi.stubEnv('AKARI_API_URL', 'https://akari-api.example.workers.dev');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(fetchWorkerJson('/v1/home')).rejects.toMatchObject({
      status: 503,
      message: 'The AKARI catalog service could not be reached.',
    });

    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 200 })));
    await expect(fetchWorkerJson('/v1/home')).rejects.toMatchObject({
      status: 502,
      message: 'The AKARI catalog service returned an unreadable response.',
    });
  });
});
