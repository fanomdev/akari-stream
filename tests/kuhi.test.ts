import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  anilistIdForAnime,
  getKuhiEpisodes,
  getKuhiStreams,
  isKuhiConfigured,
  isLocalKuhiBase,
  kuhiBase,
  mapKuhiSources,
} from '../src/lib/providers/kuhi';
import type { ContentDetail } from '../src/lib/types';

const REMOTE_KUHI = 'https://kuhi.example';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(handler: (url: URL) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: string | URL | Request) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return handler(new URL(raw));
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

function detailFor(id: string, source: ContentDetail['source'] = 'kitsu'): ContentDetail {
  return { id, source, title: 'Attack on Titan' } as ContentDetail;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('kuhiBase', () => {
  it('defaults to the local service, and treats blank/whitespace as unset', () => {
    vi.stubEnv('KUHI_API_URL', '');
    expect(kuhiBase()).toBe('http://127.0.0.1:9797');
    vi.stubEnv('KUHI_API_URL', '   ');
    expect(kuhiBase()).toBe('http://127.0.0.1:9797');
    expect(isKuhiConfigured()).toBe(false);
  });

  it('accepts an HTTP(S) origin with or without a trailing slash', () => {
    vi.stubEnv('KUHI_API_URL', 'https://akari-kuhi.example.workers.dev/');
    expect(kuhiBase()).toBe('https://akari-kuhi.example.workers.dev');
    expect(isKuhiConfigured()).toBe(true);
    vi.stubEnv('KUHI_API_URL', ' https://akari-kuhi.example.workers.dev ');
    expect(kuhiBase()).toBe('https://akari-kuhi.example.workers.dev');
  });

  it('rejects invalid URLs, non-HTTP protocols and credentials', () => {
    vi.stubEnv('KUHI_API_URL', 'not a url');
    expect(() => kuhiBase()).toThrow(/valid URL/);
    vi.stubEnv('KUHI_API_URL', 'ftp://kuhi.example');
    expect(() => kuhiBase()).toThrow(/HTTP/);
    vi.stubEnv('KUHI_API_URL', 'https://user:pass@kuhi.example');
    expect(() => kuhiBase()).toThrow(/credentials/);
  });

  it('detects local hosts only', () => {
    expect(isLocalKuhiBase('http://127.0.0.1:9797')).toBe(true);
    expect(isLocalKuhiBase('http://localhost:9797')).toBe(true);
    expect(isLocalKuhiBase('http://[::1]:9797')).toBe(true);
    expect(isLocalKuhiBase(REMOTE_KUHI)).toBe(false);
    expect(isLocalKuhiBase('not a url')).toBe(false);
  });
});

describe('anilistIdForAnime', () => {
  it('reads anilist ids directly and never calls fetch for them', async () => {
    const fetchMock = mockFetch(() => jsonResponse({}));
    expect(await anilistIdForAnime(detailFor('anilist-16498', 'anilist'))).toBe(16498);
    expect(await anilistIdForAnime(detailFor('anilist-0', 'anilist'))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a kitsu id through Kitsu external mappings', async () => {
    const fetchMock = mockFetch((url) => {
      expect(url.origin + url.pathname).toBe('https://kitsu.io/api/edge/anime/7442/mappings');
      expect(url.searchParams.get('filter[externalSite]')).toBe('anilist/anime');
      return jsonResponse({
        data: [
          { attributes: { externalSite: 'myanimelist/anime', externalId: '16498' } },
          { attributes: { externalSite: 'anilist/anime', externalId: '16498' } },
        ],
      });
    });
    expect(await anilistIdForAnime(detailFor('kitsu-7442'))).toBe(16498);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null for malformed kitsu ids without fetching', async () => {
    const fetchMock = mockFetch(() => jsonResponse({}));
    expect(await anilistIdForAnime(detailFor('kitsu-abc'))).toBeNull();
    expect(await anilistIdForAnime(detailFor('kitsu-7442-extra'))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns null on mapping failures and unreadable bodies', async () => {
    mockFetch(() => new Response('upstream down', { status: 503 }));
    expect(await anilistIdForAnime(detailFor('kitsu-7442'))).toBeNull();

    mockFetch(() => new Response('not json', { status: 200 }));
    expect(await anilistIdForAnime(detailFor('kitsu-7442'))).toBeNull();

    mockFetch(() => Promise.reject(new TypeError('fetch failed')));
    expect(await anilistIdForAnime(detailFor('kitsu-7442'))).toBeNull();
  });
});

describe('mapKuhiSources', () => {
  const payload = {
    provider: 'anizone',
    streams: [
      { type: 'dash', url: 'https://cdn.example/manifest.mpd', server: 'DASH' },
      { type: 'embed', url: 'https://cdn.example/embed/1', server: 'Embed' },
      {
        type: 'hls',
        url: 'https://cdn.example/master.m3u8',
        server: 'AniZone',
        audio: 'sub',
        referer: 'https://ref.example/e/1',
      },
      {
        type: 'hls',
        url: 'https://cdn.example/master.m3u8',
        server: 'Duplicate',
        audio: 'sub',
        referer: 'https://ref.example/e/1',
      },
      { type: 'mp4', url: 'https://cdn.example/video.mp4', server: 'Direct', audio: 'dub' },
      { type: 'hls', url: 'javascript:alert(1)', server: 'Bad' },
    ],
    subtitles: [
      { url: 'https://subs.example/en.srt', language: 'English', format: 'srt', default: true },
      { url: 'https://subs.example/en-us.vtt', language: 'English (US)', format: 'vtt' },
      { url: 'https://subs.example/es.srt', language: 'Spanish (LatAm)' },
      { url: 'https://subs.example/ja.ass', language: 'Japanese', format: 'ass' },
      { url: 'https://subs.example/fr.vtt', language: 'French (FR)', format: 'vtt', default: false },
      { url: 'not a url', language: 'German', format: 'srt' },
    ],
  };

  it('keeps only browser-playable streams, proxies HLS through the same-origin Kuhi path and dedupes', () => {
    vi.stubEnv('KUHI_API_URL', `${REMOTE_KUHI}/`);
    const sources = mapKuhiSources(payload, 1, 'Attack on Titan');

    expect(sources.map((source) => [source.kind, source.provider, source.label])).toEqual([
      ['hls', 'Kuhi', 'Kuhi (AniZone) · Sub'],
      ['mp4', 'Kuhi', 'Kuhi (Direct) · Dub'],
    ]);

    const hls = sources[0];
    expect(hls.url.startsWith('/kuhi/proxy_m3u8?')).toBe(true);
    const proxied = new URL(hls.url, 'https://akari.devs.surf');
    expect(proxied.origin).toBe('https://akari.devs.surf');
    expect(proxied.pathname).toBe('/kuhi/proxy_m3u8');
    expect(proxied.searchParams.get('url')).toBe('https://cdn.example/master.m3u8');
    expect(proxied.searchParams.get('referer')).toBe('https://ref.example/e/1');
    expect(hls.url).not.toContain('kuhi.example');
    expect(hls.id).toBe('kuhi-AniZone-1-1');
    expect(hls.quality).toBe('Adaptive');
    expect(hls.official).toBe(false);
    expect(hls.attribution).toContain('anizone');

    expect(sources[1].url).toBe('https://cdn.example/video.mp4');
    expect(sources[1].quality).toBe('Direct');
    expect(sources[1].subtitles).toHaveLength(3);
  });

  it('proxies Animegg MP4 mirrors that require a Referer through the same-origin segment proxy', () => {
    vi.stubEnv('KUHI_API_URL', `${REMOTE_KUHI}/`);
    const sources = mapKuhiSources(
      {
        provider: 'animegg',
        streams: [
          { type: 'mp4', url: 'https://www.animegg.org/play/1/video.mp4?for=abc', server: 'Animegg', audio: 'sub', referer: 'https://www.animegg.org/' },
          { type: 'mp4', url: 'https://www.animegg.org/play/2/video.mp4?for=abc', server: 'Animegg', audio: 'sub', referer: 'https://www.animegg.org/', quality: '720p' },
        ],
      },
      1,
      'Attack on Titan',
    );
    expect(sources).toHaveLength(2);
    expect(sources.map((s) => s.label)).toEqual(['Kuhi (Animegg) · Sub', 'Kuhi (Animegg #2) · Sub']);
    expect(sources.every((s) => s.kind === 'mp4')).toBe(true);
    const proxied = new URL(sources[0].url, 'https://akari.devs.surf');
    expect(proxied.pathname).toBe('/kuhi/proxy_segment');
    expect(proxied.searchParams.get('url')).toBe('https://www.animegg.org/play/1/video.mp4?for=abc');
    expect(proxied.searchParams.get('referer')).toBe('https://www.animegg.org/');
  });

  it('uses a same-origin rewrite path without exposing a default referer for a local Kuhi', () => {
    vi.stubEnv('KUHI_API_URL', 'http://127.0.0.1:9797');
    const sources = mapKuhiSources(
      { provider: 'anikoto', streams: [{ type: 'hls', url: 'https://cdn.example/master.m3u8' }] },
      3,
      'Show',
    );
    expect(sources).toHaveLength(1);
    const local = new URL(sources[0].url, 'http://akari.local');
    expect(local.pathname).toBe('/kuhi/proxy_m3u8');
    expect(local.searchParams.get('referer')).toBeNull();
    expect(sources[0].url.startsWith('/kuhi/proxy_m3u8?')).toBe(true);
    expect(sources[0].provider).toBe('Kuhi');
    expect(sources[0].label).toBe('Kuhi (anikoto) · Sub');
    expect(sources[0].id).toBe('kuhi-anikoto-3-1');
  });

  it('maps subtitle tracks to the subtitle proxy with deduped language codes', () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const [source] = mapKuhiSources(
      {
        streams: [{ type: 'hls', url: 'https://cdn.example/m.m3u8' }],
        subtitles: [
          { url: 'https://subs.example/en.srt', language: 'English', format: 'srt', default: true },
          { url: 'https://subs.example/en-us.vtt', language: 'English (US)', format: 'vtt' },
          { url: 'https://subs.example/es.srt', language: 'Spanish (LatAm)' },
          { url: 'https://subs.example/ja.ass', language: 'Japanese', format: 'ass' },
          { url: 'https://subs.example/fr.vtt', language: 'French (FR)', format: 'vtt', default: false },
          { url: 'not a url', language: 'German', format: 'srt' },
        ],
      },
      1,
      'Show',
    );
    expect(source.subtitles).toEqual([
      {
        src: `/api/anime/subtitle?src=${encodeURIComponent('https://subs.example/en.srt')}&host=${encodeURIComponent('subs.example')}`,
        lang: 'en',
        label: 'English',
        default: true,
      },
      {
        src: `/api/anime/subtitle?src=${encodeURIComponent('https://subs.example/es.srt')}&host=${encodeURIComponent('subs.example')}`,
        lang: 'es',
        label: 'Spanish (LatAm)',
        default: false,
      },
      {
        src: `/api/anime/subtitle?src=${encodeURIComponent('https://subs.example/fr.vtt')}&host=${encodeURIComponent('subs.example')}`,
        lang: 'fr',
        label: 'French (FR)',
        default: false,
      },
    ]);
  });

  it('returns no sources when only DASH or embed streams are present', () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    expect(
      mapKuhiSources(
        { streams: [{ type: 'dash', url: 'https://cdn.example/m.mpd' }, { type: 'embed', url: 'https://cdn.example/e' }] },
        1,
        'Show',
      ),
    ).toEqual([]);
  });
});

describe('getKuhiStreams', () => {
  const hlsPayload = (provider: string) => ({
    anilistId: 16498,
    provider,
    streams: [{ type: 'hls', url: `https://cdn.example/${provider}/master.m3u8`, server: provider, audio: 'sub' }],
  });
  const dashPayload = (provider: string) => ({
    anilistId: 16498,
    provider,
    streams: [{ type: 'dash', url: `https://cdn.example/${provider}/manifest.mpd`, server: provider }],
  });

  it('requests anikoto (which exposes VidPlay) first and returns with one request when playable', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const fetchMock = mockFetch(() => jsonResponse(hlsPayload('anineko')));

    const result = await getKuhiStreams(16498, 1, { title: 'Attack on Titan' });
    expect(result.provider).toBe('anineko');
    expect(result.reason).toBeUndefined();
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].url).toContain('/kuhi/proxy_m3u8?url=');
    expect(result.sources[0].url).not.toContain(REMOTE_KUHI);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requested = new URL(fetchMock.mock.calls[0][0] as string);
    expect(requested.pathname).toBe('/anime/extract/16498');
    expect(requested.searchParams.get('e')).toBe('1');
    expect(requested.searchParams.get('type')).toBe('sub');
    expect(requested.searchParams.get('provider')).toBe('anikoto');
  });

  it('sorts the VidPlay server first and disambiguates duplicate mirror labels', () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const sources = mapKuhiSources(
      {
        provider: 'anikoto',
        streams: [
          { type: 'hls', url: 'https://cdn.example/a.m3u8', server: 'Vidstream-1', audio: 'sub' },
          { type: 'hls', url: 'https://cdn.example/b.m3u8', server: 'HD-2', audio: 'sub' },
          { type: 'hls', url: 'https://cdn.example/vp.m3u8', server: 'VidPlay', audio: 'sub' },
          { type: 'mp4', url: 'https://cdn.example/k1.mp4', server: 'Kiwi', audio: 'sub' },
          { type: 'mp4', url: 'https://cdn.example/k2.mp4', server: 'Kiwi', audio: 'sub' },
        ],
      },
      5,
      'One Piece',
    );
    expect(sources.map((s) => s.label)).toEqual([
      'Kuhi (VidPlay) · Sub',
      'Kuhi (Vidstream-1) · Sub',
      'Kuhi (HD-2) · Sub',
      'Kuhi (Kiwi) · Sub',
      'Kuhi (Kiwi #2) · Sub',
    ]);
    expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length);
  });

  it('falls back to known HLS providers when the race only returns DASH streams', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const requested: string[] = [];
    const fetchMock = mockFetch((url) => {
      requested.push(`${url.pathname}?${url.searchParams.toString()}`);
      const provider = url.searchParams.get('provider');
      if (provider === 'anizone') return jsonResponse(hlsPayload('anizone'));
      return jsonResponse(dashPayload(provider ?? 'animeonsen'));
    });

    const result = await getKuhiStreams(16498, 2, { title: 'Attack on Titan' });
    expect(result.provider).toBe('anizone');
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].kind).toBe('hls');
    // anikoto first, then the automatic race, then fallback providers in order until one is playable
    expect(requested).toEqual([
      '/anime/extract/16498?e=2&type=sub&provider=anikoto',
      '/anime/extract/16498?e=2&type=sub',
      '/anime/extract/16498?e=2&type=sub&provider=anizone',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('tries the second HLS fallback when the first one also returns nothing playable', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const providers: Array<string | null> = [];
    let calls = 0;
    mockFetch((url) => {
      const provider = url.searchParams.get('provider');
      providers.push(provider);
      calls += 1;
      if (provider === 'anikoto' && calls > 1) return jsonResponse(hlsPayload('anikoto'));
      return jsonResponse(provider ? { provider, streams: [] } : dashPayload('animeonsen'));
    });

    const result = await getKuhiStreams(16498, 1);
    expect(result.provider).toBe('anikoto');
    expect(providers).toEqual(['anikoto', null, 'anizone', 'anikoto']);
  });

  it('only tries one HLS fallback for dub', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const providers: Array<string | null> = [];
    mockFetch((url) => {
      const provider = url.searchParams.get('provider');
      providers.push(provider);
      return jsonResponse(provider === 'anizone' ? hlsPayload('anizone') : dashPayload(provider ?? 'animeonsen'));
    });

    const result = await getKuhiStreams(16498, 1, { type: 'dub' });
    expect(result.provider).toBe('anizone');
    expect(providers).toEqual(['anikoto', null, 'anizone']);
  });

  it('does not call fallback providers when the caller picked a provider explicitly', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const fetchMock = mockFetch(() => jsonResponse(dashPayload('animeonsen')));

    const result = await getKuhiStreams(16498, 1, { provider: 'AniZone' });
    expect(result.sources).toEqual([]);
    expect(result.provider).toBe('animeonsen');
    expect(result.reason).toMatch(/cannot play \(dash\)/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requested = new URL(fetchMock.mock.calls[0][0] as string);
    expect(requested.searchParams.get('provider')).toBe('anizone');
  });

  it('returns a clean reason when Kuhi has no source (404)', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch(() => jsonResponse({ detail: 'Not found' }, 404));
    const result = await getKuhiStreams(999999, 1);
    expect(result).toEqual({ sources: [], provider: null, reason: 'Kuhi has no source for this episode yet.' });
  });

  it('returns a clean reason when Kuhi answers with no streams at all', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch(() => jsonResponse({ anilistId: 16498, provider: 'anizone', streams: [] }));
    const result = await getKuhiStreams(16498, 1);
    expect(result.sources).toEqual([]);
    expect(result.provider).toBe('anizone');
    expect(result.reason).toBe('Kuhi returned no stream URLs for this episode.');
  });

  it('surfaces the upstream status and detail for server errors', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch(() => jsonResponse({ detail: 'provider race crashed' }, 500));
    await expect(getKuhiStreams(16498, 1)).rejects.toThrow('Kuhi returned 500: provider race crashed');
  });

  it('uses a plain status message when the error body is not JSON', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch(() => new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(getKuhiStreams(16498, 1)).rejects.toThrow('Kuhi returned 502.');
  });

  it('throws when Kuhi cannot be reached', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const fetchMock = mockFetch(() => Promise.reject(new TypeError('fetch failed')));
    await expect(getKuhiStreams(16498, 1)).rejects.toThrow('The Kuhi stream service could not be reached.');
    // race + retry, then the two sub fallback providers
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('skips the retry after the unqualified race times out and reports unplayable streams', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const requested: Array<string | null> = [];
    mockFetch((url) => {
      requested.push(url.searchParams.get('provider'));
      if (!url.searchParams.has('provider')) {
        const timeout = new Error('The operation was aborted due to timeout');
        timeout.name = 'TimeoutError';
        return Promise.reject(timeout);
      }
      return jsonResponse(dashPayload(url.searchParams.get('provider') || 'fallback'));
    });

    const result = await getKuhiStreams(16498, 1);
    expect(result.sources).toEqual([]);
    expect(result.reason).toMatch(/cannot play \(dash\)/);
    expect(requested).toEqual(['anikoto', null, 'anizone', 'anikoto']);
  });

  it('returns the fallback provider result when the race times out but a fallback is playable', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch((url) => {
      if (url.searchParams.get('provider') === 'anizone') return jsonResponse(hlsPayload('anizone'));
      const timeout = new Error('timeout');
      timeout.name = 'TimeoutError';
      return Promise.reject(timeout);
    });

    const result = await getKuhiStreams(16498, 1);
    expect(result.provider).toBe('anizone');
    expect(result.sources).toHaveLength(1);
  });

  it('rejects invalid AniList ids without fetching', async () => {
    const fetchMock = mockFetch(() => jsonResponse(hlsPayload('anineko')));
    expect(await getKuhiStreams(0, 1)).toEqual({ sources: [], provider: null });
    expect(await getKuhiStreams(-5, 1)).toEqual({ sources: [], provider: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


describe('getKuhiEpisodes', () => {
  it('picks the most complete provider and merges sub titles, screenshots and air dates', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    const fetchMock = mockFetch((url) =>
      jsonResponse({
        anilistId: 195604,
        providers: {
          anizone: {
            episodes: {
              sub: [{ number: 1, title: 'The Battle Begins', image: 'https://serveproxy.com/url?url=https://artworks.thetvdb.com/a.jpg', airDate: '2026-10-03' }],
              dub: [],
            },
          },
          anikoto: {
            episodes: {
              sub: [
                { number: 1, title: 'The Battle Begins', image: 'https://serveproxy.com/url?url=https://artworks.thetvdb.com/a.jpg', airDate: '2026-10-03' },
                { number: 2, title: '', image: null, airDate: null },
              ],
              dub: [{ number: 1, title: 'The Battle Begins', image: null, airDate: null }],
            },
          },
        },
      }),
    );

    const result = await getKuhiEpisodes(195604);
    expect(result.provider).toBe('anikoto');
    expect(result.episodes).toEqual([
      {
        number: 1,
        title: 'The Battle Begins',
        thumbnail: 'https://serveproxy.com/url?url=https://artworks.thetvdb.com/a.jpg',
        airDate: '2026-10-03',
      },
      { number: 2, title: '', thumbnail: null, airDate: null },
    ]);
    const requested = new URL(fetchMock.mock.calls[0][0] as string);
    expect(requested.pathname).toBe('/anime/episodes/195604');
  });

  it('returns an empty list when Kuhi fails or the id is invalid', async () => {
    vi.stubEnv('KUHI_API_URL', REMOTE_KUHI);
    mockFetch(() => new Response('nope', { status: 503 }));
    // Use a different id than the cached test above: successful metadata is
    // intentionally kept hot in-process for repeat requests.
    expect(await getKuhiEpisodes(9999)).toEqual({ episodes: [], provider: null });

    const fetchMock = mockFetch(() => jsonResponse({}));
    fetchMock.mockClear();
    expect(await getKuhiEpisodes(0)).toEqual({ episodes: [], provider: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
