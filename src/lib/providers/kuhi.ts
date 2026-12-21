import type { ContentDetail, PlaybackSource, SubtitleTrack } from '../types';
import { isHttpUrl } from '../utils';

/**
 * Kuhi streaming provider adapter.
 *
 * Kitsu remains the catalogue (titles, art, episode guide, official watch
 * options). Kuhi is the video layer: its `/anime/extract/{anilistId}` endpoint
 * races local/native providers and returns real HLS/MP4 sources. Kitsu anime
 * are mapped to AniList ids through Kitsu's own mappings relationship, so no
 * title guessing is needed.
 */

const DEFAULT_KUHI_BASE = 'http://127.0.0.1:9797';
// The Vercel route caps at 60s; keep the whole extract + fallback under that.
const EXTRACT_TIMEOUT_MS = 32_000;
const FALLBACK_TIMEOUT_MS = 14_000;
const MAPPING_TIMEOUT_MS = 6_000;
// Kuhi's episode-metadata endpoint races every provider (up to 60s server-side).
const EPISODES_TIMEOUT_MS = 58_000;
// Keep successful episode metadata hot inside the server process so a CDN
// cache miss does not trigger another 40s Kuhi race.
const EPISODE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const episodeCache = new Map<number, { expires: number; result: KuhiEpisodeResult }>();
// Explicitly request this provider first; Kuhi's `provider` query only accepts
// names from provider_race.RANKING (anikoto, anizone, ...), never "vidplay".
const DEFAULT_PROVIDER = 'anikoto';
// Providers known to return browser-playable HLS/MP4. Used only when Kuhi's
// automatic race answered with nothing hls.js can play (e.g. a DASH-only stream).
const FALLBACK_PROVIDERS = ['anizone', 'anikoto', 'reanime'];

/**
 * Video bytes (HLS playlists, segments, MP4 mirrors) must not stream through
 * the Vercel frontend. For a remote Kuhi base (the `akari-kuhi` Cloudflare
 * worker in production) hand the browser absolute URLs on that worker origin
 * so hls.js/the <video> element fetch directly from Cloudflare. Local
 * development keeps the same-origin `/kuhi/...` rewrite path.
 */
function publicVideoBase(): string | null {
  const raw = process.env.KUHI_PUBLIC_URL?.trim() || process.env.KUHI_API_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (isLocalKuhiBase(url.origin)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Route a third-party embed URL through the `akari-kuhi` Worker's /e/<host>/
 * reverse proxy when a remote video base is configured. In local development
 * (or when unset) the original provider URL is returned unchanged.
 */
export function embedProxyUrl(target: string): string {
  const base = publicVideoBase();
  if (!base) return target;
  try {
    const url = new URL(target);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return target;
    if (url.username || url.password) return target;
    return `${base}/e/${url.hostname.toLowerCase()}${url.pathname}${url.search}`;
  } catch {
    return target;
  }
}

function proxyUrl(endpoint: 'proxy_m3u8' | 'proxy_segment', url: string, referer?: string): string {
  const params = new URLSearchParams({ url });
  if (referer) params.set('referer', referer);
  const path = `/${endpoint}?${params.toString()}`;
  const base = publicVideoBase();
  return base ? `${base}${path}` : `/kuhi${path}`;
}

export function kuhiBase(): string {
  const raw = process.env.KUHI_API_URL?.trim() || DEFAULT_KUHI_BASE;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('KUHI_API_URL must be a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('KUHI_API_URL must use HTTP(S).');
  if (url.username || url.password) throw new Error('KUHI_API_URL must not contain credentials.');
  return url.toString().replace(/\/+$/, '');
}

export function isKuhiConfigured(): boolean {
  return Boolean(process.env.KUHI_API_URL?.trim());
}

export function isLocalKuhiBase(base = kuhiBase()): boolean {
  try {
    const host = new URL(base).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

interface KuhiStream {
  type?: string;
  url?: string;
  server?: string;
  audio?: string;
  quality?: string;
  referer?: string;
}

interface KuhiSubtitle {
  url?: string;
  language?: string;
  format?: string;
  default?: boolean;
}

interface KuhiExtract {
  anilistId?: number;
  episode?: number;
  type?: string;
  provider?: string;
  streams?: KuhiStream[];
  subtitles?: KuhiSubtitle[];
}

/** Kitsu anime id → AniList id, via Kitsu's exact external mapping. */
export async function anilistIdForAnime(detail: ContentDetail): Promise<number | null> {
  if (detail.source === 'anilist') {
    const id = Number(detail.id.replace(/^anilist-/, ''));
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  const kitsuId = detail.id.replace(/^kitsu-/i, '');
  if (!/^\d{1,12}$/.test(kitsuId)) return null;

  const params = new URLSearchParams({ 'filter[externalSite]': 'anilist/anime', 'page[limit]': '5' });
  let response: Response;
  try {
    response = await fetch(`https://kitsu.io/api/edge/anime/${kitsuId}/mappings?${params.toString()}`, {
      headers: { Accept: 'application/vnd.api+json', 'User-Agent': 'AKARI/1.0 (anime player)' },
      signal: AbortSignal.timeout(MAPPING_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  try {
    const document = (await response.json()) as {
      data?: Array<{ attributes?: { externalSite?: string; externalId?: string } }>;
    };
    const row = (document.data ?? []).find((item) => item.attributes?.externalSite === 'anilist/anime');
    const id = Number(row?.attributes?.externalId);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function subtitleLang(language: string | undefined): string {
  const value = (language ?? '').toLowerCase();
  const map: Array<[string, string]> = [
    ['english', 'en'],
    ['spanish', 'es'],
    ['portuguese', 'pt'],
    ['french', 'fr'],
    ['german', 'de'],
    ['italian', 'it'],
    ['arabic', 'ar'],
    ['japanese', 'ja'],
    ['korean', 'ko'],
    ['chinese', 'zh'],
    ['russian', 'ru'],
    ['thai', 'th'],
    ['indonesian', 'id'],
  ];
  for (const [needle, code] of map) if (value.startsWith(needle)) return code;
  const match = /\(([a-z]{2,3})(?:[-_][a-z0-9]+)?\)/.exec(value);
  return match?.[1] ?? 'und';
}

function subtitleTracks(entries: KuhiSubtitle[] | undefined): SubtitleTrack[] {
  const tracks: SubtitleTrack[] = [];
  const seen = new Set<string>();
  for (const entry of entries ?? []) {
    const url = entry.url;
    const format = (entry.format ?? '').toLowerCase();
    if (!url || !isHttpUrl(url)) continue;
    if (format !== 'srt' && format !== 'vtt' && !/\.(srt|vtt)(\?|$)/i.test(url)) continue;
    const lang = subtitleLang(entry.language);
    if (seen.has(lang)) continue;
    seen.add(lang);
    const host = new URL(url).hostname;
    tracks.push({
      src: `/api/anime/subtitle?src=${encodeURIComponent(url)}&host=${encodeURIComponent(host)}`,
      lang,
      label: entry.language || lang.toUpperCase(),
      default: Boolean(entry.default) || tracks.length === 0,
    });
  }
  return tracks;
}

/** Kuhi extract response → AKARI PlaybackSource[] for the existing Theatre player. */
export function mapKuhiSources(payload: KuhiExtract, episode: number, title: string): PlaybackSource[] {
  const tracks = subtitleTracks(payload.subtitles);
  const sources: PlaybackSource[] = [];
  const seen = new Set<string>();
  const labelCounts = new Map<string, number>();
  // Present the VidPlay server stream first so it is the default source in the
  // player while still keeping every other Kuhi mirror selectable.
  const ordered = [...(payload.streams ?? [])].sort((a, b) => {
    const av = (a.server ?? '').toLowerCase() === 'vidplay' ? 0 : 1;
    const bv = (b.server ?? '').toLowerCase() === 'vidplay' ? 0 : 1;
    return av - bv;
  });
  for (const stream of ordered) {
    const type = (stream.type ?? '').toLowerCase();
    const url = stream.url;
    if (!url || !isHttpUrl(url)) continue;
    if (type === 'embed' || type === 'dash') continue;
    if ((type !== 'hls' && type !== 'mp4') && !/\.m3u8(\?|$)/i.test(url) && !/\.mp4(\?|$)/i.test(url)) continue;

    let sourceUrl = url;
    const isHls = type === 'hls' || /\.m3u8(\?|$)/i.test(url);
    if (isHls) {
      // Kuhi's proxy injects the required Referer and rewrites every playlist
      // URL back to its own origin, which keeps hls.js working from the browser.
      sourceUrl = proxyUrl('proxy_m3u8', url, stream.referer || undefined);
    } else if (stream.referer) {
      // Direct MP4 mirrors (Animegg) reject requests without their Referer,
      // which a <video> element cannot send — stream them through the segment
      // proxy so playback (including Range requests) works in the browser.
      sourceUrl = proxyUrl('proxy_segment', url, stream.referer);
    }
    if (seen.has(sourceUrl)) continue;
    seen.add(sourceUrl);

    const kind = sourceUrl.includes('/proxy_m3u8') || /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'mp4';
    const serverName = stream.server || payload.provider || 'Kuhi';
    const baseLabel = `Kuhi (${serverName}) · ${stream.audio === 'dub' ? 'Dub' : 'Sub'}`;
    const labelCount = (labelCounts.get(baseLabel) ?? 0) + 1;
    labelCounts.set(baseLabel, labelCount);
    const label = labelCount === 1 ? baseLabel : baseLabel.replace(`(${serverName})`, `(${serverName} #${labelCount})`);
    sources.push({
      id: `kuhi-${serverName}-${episode}-${sources.length + 1}`,
      provider: 'Kuhi',
      label,
      kind,
      url: sourceUrl,
      quality: kind === 'hls' ? 'Adaptive' : 'Direct',
      subtitles: tracks,
      official: false,
      attribution: `${title} · streamed through Kuhi (${payload.provider || serverName})`,
    });
  }
  return sources;
}

export interface KuhiStreamResult {
  sources: PlaybackSource[];
  provider: string | null;
  /** Human-readable reason when no playable source was returned. */
  reason?: string | null;
}

/** Episode title/artwork metadata from Kuhi's `/anime/episodes/{id}` endpoint. */
export interface KuhiEpisodeMeta {
  number: number;
  title: string;
  thumbnail: string | null;
  airDate: string | null;
}

export interface KuhiEpisodeResult {
  episodes: KuhiEpisodeMeta[];
  provider: string | null;
}

interface KuhiEpisodeEntry {
  number?: number | string | null;
  title?: string | null;
  image?: string | null;
  airDate?: string | null;
}

interface KuhiEpisodeProvider {
  episodes?: { sub?: KuhiEpisodeEntry[]; dub?: KuhiEpisodeEntry[] } | KuhiEpisodeEntry[] | null;
}

interface KuhiEpisodesPayload {
  providers?: Record<string, KuhiEpisodeProvider> | null;
}

function episodeLists(data: KuhiEpisodeProvider): { sub: KuhiEpisodeEntry[]; dub: KuhiEpisodeEntry[] } {
  const eps = data.episodes;
  if (Array.isArray(eps)) return { sub: eps, dub: [] };
  if (!eps || typeof eps !== 'object') return { sub: [], dub: [] };
  return {
    sub: Array.isArray(eps.sub) ? eps.sub : [],
    dub: Array.isArray(eps.dub) ? eps.dub : [],
  };
}

function normalizeKuhiEpisode(entry: KuhiEpisodeEntry): KuhiEpisodeMeta | null {
  const number = typeof entry.number === 'number' ? entry.number : Number(entry.number);
  if (!Number.isInteger(number) || number <= 0) return null;
  const title = typeof entry.title === 'string' ? entry.title.trim() : '';
  const image = typeof entry.image === 'string' && isHttpUrl(entry.image) ? entry.image : null;
  const airDate = typeof entry.airDate === 'string' && entry.airDate.trim() ? entry.airDate.trim() : null;
  return { number, title, thumbnail: image, airDate };
}

/**
 * Ask Kuhi for the episode guide metadata (titles, screenshots, air dates).
 * Used only by the anime detail page's Episode guide; the watch page's episode
 * switcher keeps using AniList.
 */
export async function getKuhiEpisodes(
  anilistId: number,
  options: { timeoutMs?: number } = {},
): Promise<KuhiEpisodeResult> {
  if (!Number.isInteger(anilistId) || anilistId <= 0) return { episodes: [], provider: null };

  const cached = episodeCache.get(anilistId);
  if (cached && cached.expires > Date.now() && cached.result.episodes.length) return cached.result;

  let response: Response;
  try {
    response = await fetch(`${kuhiBase()}/anime/episodes/${encodeURIComponent(String(anilistId))}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI-web/1.0' },
      signal: AbortSignal.timeout(options.timeoutMs ?? EPISODES_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return { episodes: [], provider: null };
  }
  if (!response.ok) return { episodes: [], provider: null };

  let payload: KuhiEpisodesPayload;
  try {
    payload = (await response.json()) as KuhiEpisodesPayload;
  } catch {
    return { episodes: [], provider: null };
  }

  // Kuhi returns every provider it raced. Pick the most complete one (most
  // subtitled episodes, then dubbed, then entries that carry artwork).
  let bestName: string | null = null;
  let bestList: KuhiEpisodeMeta[] = [];
  let bestScore: [number, number, number] = [-1, -1, -1];
  for (const [name, data] of Object.entries(payload.providers ?? {})) {
    if (!data || typeof data !== 'object') continue;
    const lists = episodeLists(data);
    const sub = lists.sub.map(normalizeKuhiEpisode).filter((ep): ep is KuhiEpisodeMeta => Boolean(ep));
    const dub = lists.dub.map(normalizeKuhiEpisode).filter((ep): ep is KuhiEpisodeMeta => Boolean(ep));
    if (sub.length === 0 && dub.length === 0) continue;
    // Merge sub first, then dub only for numbers sub did not cover.
    const byNumber = new Map<number, KuhiEpisodeMeta>();
    for (const ep of sub) byNumber.set(ep.number, ep);
    for (const ep of dub) if (!byNumber.has(ep.number)) byNumber.set(ep.number, ep);
    const withArt = Array.from(byNumber.values()).filter((ep) => ep.thumbnail).length;
    const score: [number, number, number] = [sub.length, dub.length, withArt];
    if (
      score[0] > bestScore[0] ||
      (score[0] === bestScore[0] && score[1] > bestScore[1]) ||
      (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] > bestScore[2])
    ) {
      bestScore = score;
      bestName = name;
      bestList = Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
    }
  }

  const result: KuhiEpisodeResult = { episodes: bestList, provider: bestName };
  if (bestList.length) {
    episodeCache.set(anilistId, { expires: Date.now() + EPISODE_CACHE_TTL_MS, result });
  }
  return result;
}

interface KuhiAttempt {
  payload: KuhiExtract | null;
  notFound: boolean;
  error: string | null;
  timedOut: boolean;
}

async function extractOnce(
  anilistId: number,
  episode: number,
  type: 'sub' | 'dub',
  provider: string | null,
  timeoutMs: number,
): Promise<KuhiAttempt> {
  const query = new URLSearchParams({ e: String(Math.max(1, Math.floor(episode))), type });
  if (provider) query.set('provider', provider);
  const url = `${kuhiBase()}/anime/extract/${encodeURIComponent(String(anilistId))}?${query.toString()}`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI-web/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (cause) {
    const timedOut = (cause as Error)?.name === 'TimeoutError' || (cause as Error)?.name === 'AbortError';
    return {
      payload: null,
      notFound: false,
      error: timedOut ? 'The Kuhi stream service timed out.' : 'The Kuhi stream service could not be reached.',
      timedOut,
    };
  }

  if (response.status === 404) return { payload: null, notFound: true, error: null, timedOut: false };
  if (!response.ok) {
    let detail = '';
    try {
      const body = (await response.json()) as { detail?: unknown; error?: unknown };
      const raw = typeof body.detail === 'string' ? body.detail : typeof body.error === 'string' ? body.error : '';
      detail = raw.trim().slice(0, 200);
    } catch {
      // Non-JSON error bodies fall back to the status code.
    }
    return {
      payload: null,
      notFound: false,
      error: detail ? `Kuhi returned ${response.status}: ${detail}` : `Kuhi returned ${response.status}.`,
      timedOut: false,
    };
  }
  try {
    return { payload: (await response.json()) as KuhiExtract, notFound: false, error: null, timedOut: false };
  } catch {
    return { payload: null, notFound: false, error: 'Kuhi returned an unreadable response.', timedOut: false };
  }
}

/** Ask Kuhi for real video sources for one episode. */
export async function getKuhiStreams(
  anilistId: number,
  episode: number,
  options: { type?: 'sub' | 'dub'; provider?: string; title?: string; timeoutMs?: number } = {},
): Promise<KuhiStreamResult> {
  if (!Number.isInteger(anilistId) || anilistId <= 0) return { sources: [], provider: null };
  const type = options.type === 'dub' ? 'dub' : 'sub';
  const provider = options.provider && /^[a-z0-9_-]{1,40}$/i.test(options.provider) ? options.provider.toLowerCase() : null;
  const title = options.title || `Anime ${anilistId}`;
  const extractTimeout = options.timeoutMs ?? EXTRACT_TIMEOUT_MS;

  const toResult = (attempt: KuhiAttempt): KuhiStreamResult => ({
    sources: attempt.payload ? mapKuhiSources(attempt.payload, episode, title) : [],
    provider: attempt.payload?.provider ?? null,
  });

  // Default to anikoto (which exposes a VidPlay server stream) when no
  // provider is explicitly chosen. Kuhi rejects unknown provider names such as
  // "vidplay" with HTTP 422, so never send that.
  const preferred = provider || DEFAULT_PROVIDER;
  const first = await extractOnce(anilistId, episode, type, preferred, extractTimeout);
  if (first.payload) {
    const result = toResult(first);
    if (result.sources.length) return result;
  }

  // Attempt 2: retry once. For the default path, let Kuhi race all providers
  // (no provider param) so a single-provider miss can still recover. When the
  // caller explicitly chose a provider (e.g. slow AniZone), only retry if it
  // failed to answer at all, so we stay inside the 60s route budget.
  if (!first.timedOut && (!provider || !first.payload)) {
    const second = await extractOnce(anilistId, episode, type, provider, extractTimeout);
    if (second.payload) {
      const result = toResult(second);
      if (result.sources.length) return result;
    }
  }

  // Attempt 3+: the race answered but only with DASH/embed streams (or nothing).
  // Ask known HLS providers directly so the browser gets something playable.
  if (!provider) {
    const fallbacks = type === 'dub' ? FALLBACK_PROVIDERS.slice(0, 1) : FALLBACK_PROVIDERS.slice(0, 2);
    for (const fallback of fallbacks) {
      const attempt = await extractOnce(anilistId, episode, type, fallback, FALLBACK_TIMEOUT_MS);
      if (attempt.payload) {
        const result = toResult(attempt);
        if (result.sources.length) return result;
      }
      if (attempt.timedOut) break;
    }
  }

  if (!first.payload) {
    if (first.notFound) return { sources: [], provider: null, reason: 'Kuhi has no source for this episode yet.' };
    throw new Error(first.error || 'The Kuhi stream service could not be reached.');
  }

  const returnedTypes = Array.from(
    new Set((first.payload.streams ?? []).map((stream) => (stream.type ?? '').toLowerCase()).filter(Boolean)),
  );
  const reason = returnedTypes.length
    ? `Kuhi only returned streams this player cannot play (${returnedTypes.join(', ')}). Try another audio track or retry.`
    : 'Kuhi returned no stream URLs for this episode.';
  return { sources: [], provider: first.payload.provider ?? null, reason };
}
