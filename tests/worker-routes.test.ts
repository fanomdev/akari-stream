import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../worker/src/index';
import { CatalogError } from '../src/lib/providers/anilist';
import type { Env } from '../worker/src/env';
import type { ContentDetail, SearchResult } from '../src/lib/types';

const catalog = vi.hoisted(() => ({
  CATALOG_SORTS: ['TRENDING_DESC', 'POPULARITY_DESC', 'SCORE_DESC', 'START_DATE_DESC', 'UPDATED_AT_DESC'],
  getAnime: vi.fn(),
  getHomeData: vi.fn(),
  getMovieDetail: vi.fn(),
  searchCatalog: vi.fn(),
  suggestCatalog: vi.fn(),
}));

vi.mock('../src/lib/catalog', () => catalog);

const homeFixture = {
  hero: [],
  trendingAnime: [],
  popularAnime: [],
  updatedAnime: [],
  latestEpisodes: [],
  trendingMovies: [],
  popularMovies: [],
  recentMovies: [],
  recommended: [],
  movieProviderLabel: 'Internet Archive open films',
  warnings: [],
  generatedAt: '2026-12-20T00:00:00.000Z',
};

const searchFixture: SearchResult = {
  items: [],
  total: 0,
  page: 1,
  hasNextPage: false,
  genres: [],
  years: [],
  query: '',
  tookMs: 1,
  movieProvider: 'Internet Archive open films',
};

let cacheStore: Map<string, Response>;
let pending: Array<Promise<unknown>>;

function makeEnv(overrides: Partial<Env> = {}): Env {
  return { CORS_ORIGINS: 'https://akari.example,https://preview.example', EDGE_CACHE: 'true', RATE_LIMIT_PER_MINUTE: '120', ...overrides };
}

function makeCtx(): ExecutionContext {
  return {
    waitUntil(promise: Promise<unknown>) {
      pending.push(Promise.resolve(promise));
    },
    passThroughOnException() {},
  } as unknown as ExecutionContext;
}

let ip = 0;

async function call(path: string, init: { headers?: Record<string, string>; env?: Env; url?: string } = {}) {
  ip += 1;
  const env = init.env ?? makeEnv();
  const request = new Request(`${init.url ?? 'https://api.akari.test'}${path}`, {
    headers: { 'cf-connecting-ip': `192.0.2.${ip % 250}`, ...(init.headers ?? {}) },
  });
  const response = await worker.fetch(request, env, makeCtx());
  // Let edge-cache writes and R2 writes settle before assertions.
  await Promise.allSettled(pending.splice(0));
  return response;
}

beforeEach(() => {
  cacheStore = new Map();
  pending = [];
  vi.stubGlobal('caches', {
    default: {
      async match(request: Request) {
        const hit = cacheStore.get(request.url);
        return hit ? hit.clone() : undefined;
      },
      async put(request: Request, response: Response) {
        cacheStore.set(request.url, response);
      },
    },
  });
  catalog.getHomeData.mockResolvedValue(homeFixture);
  catalog.searchCatalog.mockResolvedValue(searchFixture);
  catalog.suggestCatalog.mockResolvedValue([]);
  catalog.getAnime.mockResolvedValue(null);
  catalog.getMovieDetail.mockResolvedValue(null);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('edge caching of catalog routes', () => {
  it('serves a cached /v1/home copy to a different allowed origin with origin-neutral CORS', async () => {
    const first = await call('/v1/home', { headers: { Origin: 'https://akari.example' } });
    expect(first.status).toBe(200);
    expect(first.headers.get('x-akari-cache')).toBe('MISS');
    expect(first.headers.get('access-control-allow-origin')).toBe('https://akari.example');
    expect(first.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
    expect(catalog.getHomeData).toHaveBeenCalledTimes(1);

    const second = await call('/v1/home', { headers: { Origin: 'https://preview.example' } });
    expect(second.status).toBe(200);
    expect(second.headers.get('x-akari-cache')).toBe('HIT');
    expect(second.headers.get('access-control-allow-origin')).toBe('https://preview.example');
    expect(catalog.getHomeData).toHaveBeenCalledTimes(1);
    expect(await second.json()).toEqual(homeFixture);
  });

  it('normalises search params into one canonical cache key', async () => {
    const first = await call('/v1/search?q=Action&kind=all&page=1&perPage=24&junk=1');
    expect(first.headers.get('x-akari-cache')).toBe('MISS');
    expect(first.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
    // q is lowercased, defaults (kind=all, page=1, perPage=24) and unknown params are dropped from the key.
    expect(Array.from(cacheStore.keys())).toEqual(['https://api.akari.test/v1/search?_v=7&q=action']);

    const second = await call('/v1/search?perPage=24&page=1&kind=all&q=action');
    expect(second.headers.get('x-akari-cache')).toBe('HIT');
    expect(catalog.searchCatalog).toHaveBeenCalledTimes(1);
  });

  it('passes validated and clamped search params to the catalog', async () => {
    await call('/v1/search?q=%20frieren%20&kind=anime&genre=Fantasy&year=2024&page=999&perPage=500&sort=SCORE_DESC&format=TV');
    expect(catalog.searchCatalog).toHaveBeenCalledWith({
      query: 'frieren',
      kind: 'anime',
      genre: 'Fantasy',
      year: 2024,
      page: 100,
      perPage: 30,
      sort: 'SCORE_DESC',
      format: 'TV',
    });

    catalog.searchCatalog.mockClear();
    await call('/v1/search?kind=bogus&year=abc&page=abc&perPage=-4&sort=DROP&format=DROP');
    expect(catalog.searchCatalog).toHaveBeenCalledWith({
      query: '',
      kind: 'all',
      genre: '',
      year: undefined,
      page: 1,
      perPage: 1,
      sort: undefined,
      format: undefined,
    });
  });

  it('does not cache /v1/suggest for short queries but caches longer ones', async () => {
    const short = await call('/v1/suggest?q=a');
    expect(short.status).toBe(200);
    expect(await short.json()).toEqual({ items: [] });
    expect(short.headers.get('x-akari-cache')).toBeNull();
    expect(catalog.suggestCatalog).not.toHaveBeenCalled();

    catalog.suggestCatalog.mockResolvedValue([{ id: '1', kind: 'anime', title: 'Frieren' }]);
    const long = await call('/v1/suggest?q=Frieren');
    expect(long.headers.get('x-akari-cache')).toBe('MISS');
    expect(catalog.suggestCatalog).toHaveBeenCalledWith('Frieren');
    const cached = await call('/v1/suggest?q=frieren');
    expect(cached.headers.get('x-akari-cache')).toBe('HIT');
    expect(catalog.suggestCatalog).toHaveBeenCalledTimes(1);
  });

  it('bypasses the cache when EDGE_CACHE is false', async () => {
    const env = makeEnv({ EDGE_CACHE: 'false' });
    const first = await call('/v1/home', { env });
    expect(first.headers.get('x-akari-cache')).toBe('DISABLED');
    expect(first.headers.get('cache-control')).toBe('no-store');
    await call('/v1/home', { env });
    expect(catalog.getHomeData).toHaveBeenCalledTimes(2);
    expect(cacheStore.size).toBe(0);
  });

  it('does not cache error responses and marks cache read/write failures as BYPASS', async () => {
    catalog.getAnime.mockResolvedValue(null);
    const notFound = await call('/v1/detail?kind=anime&id=999');
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get('x-akari-cache')).toBeNull();
    expect(cacheStore.size).toBe(0);

    vi.stubGlobal('caches', {
      default: {
        async match() {
          throw new Error('cache backend down');
        },
        async put() {
          throw new Error('cache backend down');
        },
      },
    });
    const bypass = await call('/v1/home');
    expect(bypass.status).toBe(200);
    expect(bypass.headers.get('x-akari-cache')).toBe('BYPASS');
  });
});

describe('/v1/detail validation', () => {
  it('requires kind and id', async () => {
    expect((await call('/v1/detail')).status).toBe(400);
    expect((await call('/v1/detail?kind=anime')).status).toBe(400);
    expect((await call('/v1/detail?kind=anime&id=abc')).status).toBe(400);
    expect((await call('/v1/detail?kind=movie&id=../../etc/passwd')).status).toBe(400);
    expect((await call('/v1/detail?kind=movie&id=not-a-movie')).status).toBe(400);
    expect((await call('/v1/detail?kind=book&id=21')).status).toBe(400);
    expect(catalog.getAnime).not.toHaveBeenCalled();
    expect(catalog.getMovieDetail).not.toHaveBeenCalled();
  });

  it('routes valid ids to the right provider and caches successful detail responses', async () => {
    const detail = { id: '21', kind: 'anime', title: 'Fixture' } as ContentDetail;
    catalog.getAnime.mockResolvedValue(detail);
    const res = await call('/v1/detail?kind=anime&id=21');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-akari-cache')).toBe('MISS');
    expect(catalog.getAnime).toHaveBeenCalledWith('21');
    expect(await res.json()).toEqual(detail);

    catalog.getMovieDetail.mockResolvedValue({ id: 'ia-sintel', kind: 'movie', title: 'Sintel' } as ContentDetail);
    const movie = await call('/v1/detail?kind=movie&id=ia-sintel');
    expect(movie.status).toBe(200);
    expect(catalog.getMovieDetail).toHaveBeenCalledWith('ia-sintel');

    const cm = await call('/v1/detail?kind=movie&id=cm-tt603');
    expect(cm.status).toBe(200);
    expect(catalog.getMovieDetail).toHaveBeenCalledWith('cm-tt603');
  });

  it('returns 404 when a title does not exist', async () => {
    catalog.getMovieDetail.mockResolvedValue(null);
    const res = await call('/v1/detail?kind=movie&id=ia-missing');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Title not found.' });
  });
});

describe('provider error mapping', () => {
  it('maps CatalogError statuses to 429/503 and everything else to 502 without leaking internals', async () => {
    catalog.getHomeData.mockRejectedValueOnce(new CatalogError('AniList rate limit secret detail', 429));
    const limited = await call('/v1/home');
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'The anime catalog is rate limiting requests. Try again shortly.' });

    catalog.getHomeData.mockRejectedValueOnce(new CatalogError('upstream down at 10.0.0.5', 503));
    const unavailable = await call('/v1/home');
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({ error: 'A catalog provider is temporarily unavailable. Try again shortly.' });

    catalog.getHomeData.mockRejectedValueOnce(new Error('unexpected boom with internal paths /srv/app'));
    const failed = await call('/v1/home');
    expect(failed.status).toBe(502);
    const body = await failed.text();
    expect(JSON.parse(body)).toEqual({ error: 'The catalog is temporarily unavailable.' });
    expect(body).not.toContain('/srv/app');
  });
});
