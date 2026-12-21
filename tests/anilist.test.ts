import { afterEach, describe, expect, it, vi } from 'vitest';
import { browseAnime, CatalogError, getAnimeDetail, searchAnime } from '../src/lib/providers/anilist';

function graphqlResponse(media: unknown[], pageInfo: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      data: {
        Page: {
          pageInfo: { total: media.length, currentPage: 1, lastPage: 1, hasNextPage: false, ...pageInfo },
          media,
        },
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function captureFetch(response: Response | (() => Response | Promise<Response>)) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    typeof response === 'function' ? response() : response.clone(),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastVariables(fetchMock: ReturnType<typeof captureFetch>): Record<string, unknown> {
  const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
  return JSON.parse(String(calls[calls.length - 1][1].body)).variables as Record<string, unknown>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browseAnime GraphQL variables', () => {
  it('omits unset optional filters instead of sending null (AniList returns zero results for nulls)', async () => {
    const fetchMock = captureFetch(graphqlResponse([]));
    await browseAnime({ search: 'frieren' });

    const variables = lastVariables(fetchMock);
    expect(variables).toEqual({ page: 1, perPage: 24, sort: ['POPULARITY_DESC'], search: 'frieren' });
    expect(Object.keys(variables).sort()).toEqual(['page', 'perPage', 'search', 'sort']);
    expect('genre' in variables).toBe(false);
    expect('year' in variables).toBe(false);
    expect('format' in variables).toBe(false);
  });

  it('includes only the filters that were actually provided and trims the search term', async () => {
    const fetchMock = captureFetch(graphqlResponse([]));
    await browseAnime({ search: '  attack  ', genre: 'Action', year: 2013, format: 'TV', sort: 'SCORE_DESC', page: 3, perPage: 12 });

    expect(lastVariables(fetchMock)).toEqual({
      page: 3,
      perPage: 12,
      sort: ['SCORE_DESC'],
      search: 'attack',
      genre: 'Action',
      year: 2013,
      format: 'TV',
    });
  });

  it('never sends an empty search string and defaults to trending when browsing', async () => {
    const fetchMock = captureFetch(graphqlResponse([]));
    await browseAnime({ search: '   ' });
    const variables = lastVariables(fetchMock);
    expect('search' in variables).toBe(false);
    expect(variables.sort).toEqual(['TRENDING_DESC']);
  });

  it('clamps page and perPage before calling AniList', async () => {
    const fetchMock = captureFetch(graphqlResponse([]));
    await browseAnime({ page: 0, perPage: 500 });
    expect(lastVariables(fetchMock)).toMatchObject({ page: 1, perPage: 30 });
  });
});

describe('browseAnime response mapping', () => {
  it('filters adult and music entries and maps pageInfo', async () => {
    const fetchMock = captureFetch(
      graphqlResponse(
        [
          {
            id: 1,
            title: { english: 'Frieren', romaji: 'Sousou no Frieren', native: '葬送のフリーレン' },
            coverImage: { large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/x.jpg' },
            genres: ['Adventure', 'Drama'],
            format: 'TV',
            episodes: 28,
            isAdult: false,
            averageScore: 92,
          },
          { id: 2, title: { romaji: 'Adult title' }, isAdult: true, genres: [], format: 'TV' },
          { id: 3, title: { romaji: 'Music video' }, isAdult: false, genres: [], format: 'MUSIC' },
        ],
        { total: 31, hasNextPage: true },
      ),
    );

    const result = await browseAnime({ search: 'frieren', sort: 'SCORE_DESC' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.items.map((item) => item.id)).toEqual(['1']);
    expect(result.items[0]).toMatchObject({
      kind: 'anime',
      source: 'anilist',
      title: 'Frieren',
      nativeTitle: '葬送のフリーレン',
      format: 'TV series',
      score: 92,
      genres: ['Adventure', 'Drama'],
    });
    expect(result.total).toBe(31);
    expect(result.hasNextPage).toBe(true);
  });

  it('searchAnime short-circuits blank queries and delegates otherwise', async () => {
    const fetchMock = captureFetch(graphqlResponse([]));
    expect(await searchAnime('   ')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    await searchAnime('frieren', 6);
    expect(lastVariables(fetchMock)).toEqual({ page: 1, perPage: 6, sort: ['POPULARITY_DESC'], search: 'frieren' });
  });

  it('maps rate limits to a 429 CatalogError and network failures to 503', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    captureFetch(new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '30' } }));
    await expect(browseAnime({ search: 'frieren' })).rejects.toMatchObject({ name: 'CatalogError', status: 429 });

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const error = await browseAnime({ search: 'frieren' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CatalogError);
    expect((error as CatalogError).status).toBe(503);
  });
});

describe('missing titles', () => {
  it('preserves AniList 404s so unknown ids resolve to null instead of a 500', async () => {
    captureFetch(
      new Response(JSON.stringify({ errors: [{ message: 'Not Found.', status: 404 }], data: { Media: null } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(getAnimeDetail(999999999)).resolves.toBeNull();

    // Other upstream failures must still surface as errors rather than "not found".
    captureFetch(new Response('Server Error', { status: 500 }));
    await expect(getAnimeDetail(154587)).rejects.toMatchObject({ name: 'CatalogError', status: 502 });
  });
});
