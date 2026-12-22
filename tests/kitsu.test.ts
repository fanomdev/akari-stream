import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContentDetail, OfficialLink } from '../src/lib/types';
import {
  clearKitsuMemo,
  enrichWithKitsuStreamingLinks,
  findKitsuIdByAnilistId,
  getKitsuStreamingLinks,
  getKitsuStreamingLinksForAnilist,
  mergeOfficialLinks,
  normalizeStreamingUrl,
} from '../src/lib/providers/kitsu';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/vnd.api+json' } });
}

type Route = (url: URL) => Response | Promise<Response>;

function stubKitsuFetch(route: Route) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    return route(url);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const MAPPING_DOC = {
  data: [
    {
      id: '254628',
      type: 'mappings',
      attributes: { externalSite: 'anilist/anime', externalId: '16498' },
      relationships: { item: { data: { type: 'anime', id: '7442' } } },
    },
  ],
  included: [{ id: '7442', type: 'anime', attributes: { canonicalTitle: 'Attack on Titan' } }],
};

const STREAMING_DOC = {
  data: [
    {
      id: '100',
      type: 'streamingLinks',
      attributes: { url: 'https://www.netflix.com/title/70299043', subs: ['en'], dubs: ['ja'] },
      relationships: { streamer: { data: { type: 'streamers', id: '6' } } },
    },
    {
      id: '103',
      type: 'streamingLinks',
      attributes: { url: 'http://www.crunchyroll.com/attack-on-titan', subs: ['en'], dubs: [] },
      relationships: { streamer: { data: { type: 'streamers', id: '3' } } },
    },
  ],
  included: [
    { id: '6', type: 'streamers', attributes: { siteName: 'Netflix' } },
    { id: '3', type: 'streamers', attributes: { siteName: 'Crunchyroll' } },
  ],
};

function anilistDetail(overrides: Partial<ContentDetail> = {}): ContentDetail {
  return {
    id: '16498',
    kind: 'anime',
    source: 'anilist',
    title: 'Attack on Titan',
    altTitles: [],
    genres: ['Action'],
    officialLinks: [],
    related: [],
    recommendations: [],
    episodeList: [],
    playback: [],
    ...overrides,
  };
}

afterEach(() => {
  clearKitsuMemo();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('findKitsuIdByAnilistId', () => {
  it('queries the anilist/anime mapping with the JSON:API Accept header and returns the Kitsu anime id', async () => {
    const fetchMock = stubKitsuFetch((url) => {
      expect(url.origin + url.pathname).toBe('https://kitsu.io/api/edge/mappings');
      expect(url.searchParams.get('filter[externalSite]')).toBe('anilist/anime');
      expect(url.searchParams.get('filter[externalId]')).toBe('16498');
      expect(url.searchParams.get('include')).toBe('item');
      return jsonResponse(MAPPING_DOC);
    });

    await expect(findKitsuIdByAnilistId(16498)).resolves.toBe('7442');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Accept).toBe('application/vnd.api+json');
  });

  it('accepts a string id and rejects anything that is not numeric without calling the network', async () => {
    const fetchMock = stubKitsuFetch(() => jsonResponse(MAPPING_DOC));
    await expect(findKitsuIdByAnilistId('16498')).resolves.toBe('7442');
    await expect(findKitsuIdByAnilistId('anilist-16498')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when there is no mapping or the mapping points at a non-anime item', async () => {
    stubKitsuFetch(() => jsonResponse({ data: [] }));
    await expect(findKitsuIdByAnilistId(999999)).resolves.toBeNull();

    stubKitsuFetch(() =>
      jsonResponse({
        data: [{ id: '1', type: 'mappings', relationships: { item: { data: { type: 'manga', id: '5' } } } }],
      }),
    );
    await expect(findKitsuIdByAnilistId(999999)).resolves.toBeNull();
  });

  it('returns null instead of throwing on HTTP errors and network failures', async () => {
    stubKitsuFetch(() => jsonResponse({ errors: [{ title: 'nope' }] }, 500));
    await expect(findKitsuIdByAnilistId(16498)).resolves.toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    await expect(findKitsuIdByAnilistId(16498)).resolves.toBeNull();
  });
});

describe('getKitsuStreamingLinks', () => {
  it('maps streamer names, upgrades http to https, and describes subtitle/audio tracks', async () => {
    stubKitsuFetch((url) => {
      expect(url.pathname).toBe('/api/edge/anime/7442/streaming-links');
      expect(url.searchParams.get('include')).toBe('streamer');
      return jsonResponse(STREAMING_DOC);
    });

    const links = await getKitsuStreamingLinks('7442');
    expect(links).toEqual([
      {
        provider: 'Netflix',
        url: 'https://www.netflix.com/title/70299043',
        language: 'Subtitles: English · Audio: Japanese',
        kind: 'streaming',
      },
      {
        provider: 'Crunchyroll',
        url: 'https://www.crunchyroll.com/attack-on-titan',
        language: 'Subtitles: English',
        kind: 'streaming',
      },
    ]);
  });

  it('falls back to the hostname for the provider name and skips non-http urls', async () => {
    stubKitsuFetch(() =>
      jsonResponse({
        data: [
          { id: '1', type: 'streamingLinks', attributes: { url: 'javascript:alert(1)' } },
          { id: '2', type: 'streamingLinks', attributes: { url: 'https://www.hidive.com/stream/foo', subs: [], dubs: [] } },
        ],
      }),
    );

    const links = await getKitsuStreamingLinks('1');
    expect(links).toEqual([{ provider: 'Hidive', url: 'https://www.hidive.com/stream/foo', language: null, kind: 'streaming' }]);
  });

  it('deduplicates links that normalise to the same URL', async () => {
    stubKitsuFetch(() =>
      jsonResponse({
        data: [
          { id: '1', type: 'streamingLinks', attributes: { url: 'https://www.crunchyroll.com/show/' } },
          { id: '2', type: 'streamingLinks', attributes: { url: 'http://www.crunchyroll.com/show#ep1' } },
        ],
      }),
    );

    const links = await getKitsuStreamingLinks('1');
    expect(links).toHaveLength(1);
    expect(links[0].url).toBe('https://www.crunchyroll.com/show');
  });

  it('returns an empty list for a 404, a malformed body, or an invalid id', async () => {
    stubKitsuFetch(() => jsonResponse({ errors: [] }, 404));
    await expect(getKitsuStreamingLinks('7442')).resolves.toEqual([]);

    stubKitsuFetch(() => new Response('not json', { status: 200 }));
    await expect(getKitsuStreamingLinks('7442')).resolves.toEqual([]);

    const fetchMock = stubKitsuFetch(() => jsonResponse(STREAMING_DOC));
    await expect(getKitsuStreamingLinks('../evil')).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('getKitsuStreamingLinksForAnilist', () => {
  it('chains the mapping lookup and the streaming-links request', async () => {
    stubKitsuFetch((url) => (url.pathname.endsWith('/mappings') ? jsonResponse(MAPPING_DOC) : jsonResponse(STREAMING_DOC)));
    const links = await getKitsuStreamingLinksForAnilist(16498);
    expect(links.map((link) => link.provider)).toEqual(['Netflix', 'Crunchyroll']);
  });

  it('does not request streaming links when there is no mapping', async () => {
    const fetchMock = stubKitsuFetch(() => jsonResponse({ data: [] }));
    await expect(getKitsuStreamingLinksForAnilist(1)).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('mergeOfficialLinks', () => {
  const anilistLinks: OfficialLink[] = [
    { provider: 'Crunchyroll', url: 'https://www.crunchyroll.com/attack-on-titan', language: 'en', kind: 'streaming' },
    { provider: 'Official Site', url: 'https://shingeki.tv/', kind: 'info' },
  ];

  it('keeps existing links first and appends only services AniList has not already recorded', () => {
    const kitsuLinks: OfficialLink[] = [
      { provider: 'Crunchyroll', url: 'https://crunchyroll.com/different-path', kind: 'streaming' },
      { provider: 'Netflix', url: 'https://www.netflix.com/title/70299043', kind: 'streaming' },
    ];
    const merged = mergeOfficialLinks(anilistLinks, kitsuLinks);
    expect(merged.map((link) => `${link.provider}:${link.url}`)).toEqual([
      'Crunchyroll:https://www.crunchyroll.com/attack-on-titan',
      'Official Site:https://shingeki.tv/',
      'Netflix:https://www.netflix.com/title/70299043',
    ]);
  });

  it('never drops existing AniList links, even when two share a provider name', () => {
    const existing: OfficialLink[] = [
      { provider: 'YouTube', url: 'https://youtube.com/@channel', kind: 'streaming' },
      { provider: 'YouTube', url: 'https://www.youtube.com/playlist?list=PL1', kind: 'streaming' },
    ];
    const merged = mergeOfficialLinks(existing, [
      { provider: 'YouTube', url: 'https://youtube.com/watch?v=abc', kind: 'streaming' },
      { provider: 'Netflix', url: 'https://www.netflix.com/title/1', kind: 'streaming' },
    ]);
    expect(merged).toEqual([
      ...existing,
      { provider: 'Netflix', url: 'https://www.netflix.com/title/1', kind: 'streaming' },
    ]);
  });

  it('treats http/https, trailing slash and hash variants as the same URL even under a different provider name', () => {
    const merged = mergeOfficialLinks(
      [{ provider: 'Crunchyroll', url: 'https://www.crunchyroll.com/attack-on-titan/', kind: 'streaming' }],
      [{ provider: 'Crunchyroll (Kitsu)', url: 'http://www.crunchyroll.com/attack-on-titan#top', kind: 'streaming' }],
    );
    expect(merged).toHaveLength(1);
  });
});

describe('enrichWithKitsuStreamingLinks', () => {
  it('adds Kitsu streaming links to an AniList anime detail', async () => {
    stubKitsuFetch((url) => (url.pathname.endsWith('/mappings') ? jsonResponse(MAPPING_DOC) : jsonResponse(STREAMING_DOC)));

    const detail = await enrichWithKitsuStreamingLinks(
      anilistDetail({
        officialLinks: [{ provider: 'Crunchyroll', url: 'https://www.crunchyroll.com/attack-on-titan', language: 'en', kind: 'streaming' }],
      }),
    );

    expect(detail.officialLinks).toEqual([
      { provider: 'Crunchyroll', url: 'https://www.crunchyroll.com/attack-on-titan', language: 'en', kind: 'streaming' },
      {
        provider: 'Netflix',
        url: 'https://www.netflix.com/title/70299043',
        language: 'Subtitles: English · Audio: Japanese',
        kind: 'streaming',
      },
    ]);
  });

  it('adds Kitsu links when AniList only lists its own links under the same provider names', async () => {
    stubKitsuFetch((url) => (url.pathname.endsWith('/mappings') ? jsonResponse(MAPPING_DOC) : jsonResponse(STREAMING_DOC)));

    const detail = await enrichWithKitsuStreamingLinks(
      anilistDetail({
        officialLinks: [
          { provider: 'Crunchyroll', url: 'http://www.crunchyroll.com/attack-on-titan', kind: 'streaming' },
          { provider: 'Hulu', url: 'http://www.hulu.com/attack-on-titan', kind: 'streaming' },
          { provider: 'YouTube', url: 'https://youtube.com/@channel', kind: 'streaming' },
          { provider: 'YouTube', url: 'https://www.youtube.com/playlist?list=PL1', kind: 'streaming' },
        ],
      }),
    );

    expect(detail.officialLinks).toHaveLength(5);
    expect(detail.officialLinks.at(-1)).toMatchObject({ provider: 'Netflix', url: 'https://www.netflix.com/title/70299043' });
    expect(detail.officialLinks.filter((link) => link.provider === 'YouTube')).toHaveLength(2);
  });

  it('returns the same detail object when Kitsu adds nothing', async () => {
    stubKitsuFetch((url) => (url.pathname.endsWith('/mappings') ? jsonResponse(MAPPING_DOC) : jsonResponse({ data: [] })));
    const original = anilistDetail();
    await expect(enrichWithKitsuStreamingLinks(original)).resolves.toBe(original);
  });

  it('never calls Kitsu for non-AniList ids or movie sources', async () => {
    const fetchMock = stubKitsuFetch(() => jsonResponse(STREAMING_DOC));
    const nonNumeric = anilistDetail({ id: 'ia-sintel' });
    const cm = anilistDetail({ id: '603', source: 'cinemeta', kind: 'movie' });

    await expect(enrichWithKitsuStreamingLinks(nonNumeric)).resolves.toBe(nonNumeric);
    await expect(enrichWithKitsuStreamingLinks(cm)).resolves.toBe(cm);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the detail intact when Kitsu is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const original = anilistDetail();
    await expect(enrichWithKitsuStreamingLinks(original)).resolves.toBe(original);
  });
});

describe('normalizeStreamingUrl', () => {
  it('normalises to https without hash or trailing slash and rejects unsafe values', () => {
    expect(normalizeStreamingUrl('http://www.hulu.com/attack-on-titan/#x')).toBe('https://www.hulu.com/attack-on-titan');
    expect(normalizeStreamingUrl('https://example.com/')).toBe('https://example.com');
    expect(normalizeStreamingUrl('https://example.com/?a=1')).toBe('https://example.com/?a=1');
    expect(normalizeStreamingUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeStreamingUrl('not a url')).toBeNull();
    expect(normalizeStreamingUrl('')).toBeNull();
  });
});
