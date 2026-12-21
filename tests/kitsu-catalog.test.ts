import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browseKitsuAnime,
  getKitsuAnimeDetail,
  kitsuIdFromSlug,
  kitsuIdToSlug,
  kitsuSort,
  searchKitsuAnime,
} from '../src/lib/providers/kitsu';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/vnd.api+json' } });
}

type Route = (url: URL) => Response | Promise<Response>;

function stubKitsuFetch(route: Route) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
      return route(url);
    }),
  );
}

const ANIME = {
  id: '7442',
  type: 'anime',
  attributes: {
    canonicalTitle: 'Shingeki no Kyojin',
    titles: { en: 'Attack on Titan', en_jp: 'Shingeki no Kyojin', ja_jp: '進撃の巨人' },
    synopsis: '<p>Humanity fights giants.</p>',
    posterImage: { large: 'https://media.kitsu.app/anime/poster_images/7442/large.jpg' },
    coverImage: { large: 'https://media.kitsu.app/anime/cover_images/7442/large.jpg' },
    startDate: '2013-04-06',
    status: 'current',
    subtype: 'tv',
    episodeCount: 25,
    episodeLength: 24,
    averageRating: 86.4,
    nsfw: false,
    youtubeVideoId: 'MGRMiDPJNyo',
    slug: 'attack-on-titan',
  },
  relationships: {
    categories: { data: [{ type: 'categories', id: 'action' }] },
    mediaRelationships: { data: [{ type: 'mediaRelationships', id: 'rel-1' }] },
  },
};

const DETAIL_DOC = {
  data: ANIME,
  included: [
    { id: 'action', type: 'categories', attributes: { title: 'Action' } },
    {
      id: 'rel-1',
      type: 'mediaRelationships',
      attributes: { role: 'sequel' },
      relationships: { destination: { data: { type: 'anime', id: '12345' } } },
    },
    {
      id: '12345',
      type: 'anime',
      attributes: { canonicalTitle: 'Attack on Titan: The Final Season', titles: { en: 'Attack on Titan: The Final Season' } },
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Kitsu slugs and sorts', () => {
  it('only treats prefixed ids as Kitsu slugs and converts back', () => {
    expect(kitsuIdFromSlug('kitsu-7442')).toBe('7442');
    expect(kitsuIdFromSlug('7442')).toBeNull();
    expect(kitsuIdFromSlug('anilist-7442')).toBeNull();
    expect(kitsuIdToSlug('7442')).toBe('kitsu-7442');
    expect(kitsuIdToSlug('kitsu-7442')).toBe('kitsu-7442');
  });

  it('maps AKARI sort names to Kitsu sort values', () => {
    expect(kitsuSort('TRENDING_DESC')).toBe('popularityRank');
    expect(kitsuSort('SCORE_DESC')).toBe('ratingRank');
    expect(kitsuSort('START_DATE_DESC')).toBe('-startDate');
    expect(kitsuSort('UPDATED_AT_DESC')).toBe('-updatedAt');
    expect(kitsuSort('nonsense')).toBe('popularityRank');
  });
});

describe('browseKitsuAnime', () => {
  it('maps a Kitsu JSON:API page into ContentSummary items with prefixed ids and genres', async () => {
    stubKitsuFetch((url) => {
      expect(url.origin + url.pathname).toBe('https://kitsu.io/api/edge/anime');
      expect(url.searchParams.get('sort')).toBe('ratingRank');
      expect(url.searchParams.get('filter[categories]')).toBe('slice-of-life');
      expect(['24', '44']).toContain(url.searchParams.get('page[offset]'));
      return jsonResponse({
        data: [ANIME],
        included: [{ id: 'action', type: 'categories', attributes: { title: 'Action' } }],
        meta: { count: 1200 },
      });
    });

    const result = await browseKitsuAnime({ page: 2, perPage: 24, sort: 'SCORE_DESC', genre: 'Slice of Life' });
    expect(result.total).toBe(1200);
    expect(result.lastPage).toBe(50);
    expect(result.hasNextPage).toBe(true);
    expect(result.items[0]).toMatchObject({
      id: 'kitsu-7442',
      source: 'kitsu',
      kind: 'anime',
      title: 'Attack on Titan',
      nativeTitle: '進撃の巨人',
      synopsis: 'Humanity fights giants.',
      score: 86.4,
      episodes: 25,
      format: 'TV series',
      status: 'Airing',
      providerLabel: 'Kitsu',
      genres: ['Action'],
      poster: 'https://media.kitsu.app/anime/poster_images/7442/large.jpg',
    });
  });

  it('uses the text filter for suggestions', async () => {
    stubKitsuFetch((url) => {
      expect(url.searchParams.get('filter[text]')).toBe('frieren');
      return jsonResponse({ data: [], meta: { count: 0 } });
    });
    await expect(searchKitsuAnime('frieren', 5)).resolves.toEqual([]);
  });

  it('throws on a Kitsu outage so callers can fall back', async () => {
    stubKitsuFetch(() => jsonResponse({ errors: [] }, 503));
    await expect(browseKitsuAnime()).rejects.toThrow('Kitsu returned 503.');
  });
});

describe('getKitsuAnimeDetail', () => {
  it('returns null for an invalid id without calling the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getKitsuAnimeDetail('not-an-id')).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('builds a detail with episodes, categories, relations, trailer and watch links', async () => {
    stubKitsuFetch((url) => {
      if (url.pathname.endsWith('/streaming-links')) {
        return jsonResponse({
          data: [{ id: 's1', type: 'streamingLinks', attributes: { url: 'https://www.netflix.com/title/1' } }],
        });
      }
      if (url.pathname.endsWith('/episodes')) {
        return jsonResponse({
          data: [
            {
              id: 'e1',
              type: 'episodes',
              attributes: { number: 2, canonicalTitle: 'The second episode', airdate: '2013-04-13' },
            },
            { id: 'e2', type: 'episodes', attributes: { number: 1, canonicalTitle: 'The first episode' } },
          ],
        });
      }
      expect(url.searchParams.get('include')).toContain('mediaRelationships.destination');
      return jsonResponse(DETAIL_DOC);
    });

    const detail = await getKitsuAnimeDetail('kitsu-7442');
    expect(detail).not.toBeNull();
    expect(detail?.id).toBe('kitsu-7442');
    expect(detail?.source).toBe('kitsu');
    expect(detail?.genres).toEqual(['Action']);
    expect(detail?.episodeList.map((episode) => episode.number)).toEqual([1, 2]);
    expect(detail?.episodeList[0].title).toBe('The first episode');
    expect(detail?.related).toMatchObject([{ title: 'Attack on Titan: The Final Season', relation: 'Sequel' }]);
    expect(detail?.trailer?.url).toBe('https://www.youtube.com/watch?v=MGRMiDPJNyo');
    expect(detail?.officialLinks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: 'Netflix', kind: 'streaming' }),
        expect.objectContaining({ provider: 'Kitsu', kind: 'info' }),
      ]),
    );
    expect(detail?.availableEpisodeCount).toBe(25);
  });

  it('returns null for a Kitsu 404', async () => {
    stubKitsuFetch(() => jsonResponse({ errors: [] }, 404));
    await expect(getKitsuAnimeDetail('kitsu-999999')).resolves.toBeNull();
  });
});
