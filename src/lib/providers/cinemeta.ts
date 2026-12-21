import type { ContentDetail, ContentSummary, OfficialLink } from '../types';
import { getPublicDomainMeta, listPublicDomainImdbIds, publicDomainPlayback } from './publicDomain';

const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';

interface CinemetaMeta {
  id: string;
  imdb_id?: string;
  type?: string;
  name?: string;
  poster?: string;
  background?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  year?: string | number;
  runtime?: string;
  genres?: string[];
  genre?: string[];
  imdbRating?: string;
  country?: string;
  director?: string[];
  cast?: string[];
  writer?: string[];
  awards?: string;
  trailers?: Array<{ source?: string; type?: string }>;
  trailerStreams?: Array<{ title?: string; ytId?: string }>;
  links?: Array<{ name?: string; category?: string; url?: string }>;
  behaviorHints?: { defaultVideoId?: string };
}

interface CatalogResponse {
  metas?: CinemetaMeta[];
}

interface MetaResponse {
  meta?: CinemetaMeta;
}

async function cinemetaFetch<T>(path: string): Promise<T> {
  const response = await fetch(`${CINEMETA_BASE}${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Cinemeta request failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

function imdbIdOf(meta: CinemetaMeta): string | null {
  const candidate = meta.imdb_id || (meta.id?.startsWith('tt') ? meta.id : null);
  return candidate && /^tt\d+$/.test(candidate) ? candidate : null;
}

export function parseCinemetaId(id: string): string | null {
  const raw = id.replace(/^cm-/, '').replace(/^fmdb-/, '');
  return /^tt\d+$/.test(raw) ? raw : null;
}

function scoreOf(meta: CinemetaMeta): number | null {
  const value = Number(meta.imdbRating);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 10); // 0-100, matches scoreLabel() convention
}

function yearOf(meta: CinemetaMeta): number | null {
  const raw = meta.year ?? meta.releaseInfo;
  const match = String(raw ?? '').match(/\d{4}/);
  const value = match ? Number(match[0]) : NaN;
  return Number.isFinite(value) && value > 1800 ? value : null;
}

function runtimeOf(meta: CinemetaMeta): number | null {
  const match = String(meta.runtime ?? '').match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function genresOf(meta: CinemetaMeta): string[] {
  return (meta.genres ?? meta.genre ?? []).filter((g): g is string => typeof g === 'string' && g.length > 0);
}

function mapMeta(meta: CinemetaMeta): ContentSummary | null {
  const imdbId = imdbIdOf(meta);
  if (!imdbId || !meta.name) return null;
  return {
    id: `cm-${imdbId}`,
    kind: 'movie',
    source: 'cinemeta',
    title: meta.name,
    nativeTitle: null,
    altTitles: [],
    synopsis: meta.description ?? '',
    poster: meta.poster || null,
    backdrop: meta.background || meta.poster || null,
    year: yearOf(meta),
    releaseDate: null,
    status: null,
    score: scoreOf(meta),
    genres: genresOf(meta),
    format: 'Feature film',
    episodes: null,
    duration: runtimeOf(meta),
    playable: publicDomainPlayback(imdbId).length > 0,
    providerLabel: 'Cinemeta',
    ageRating: null,
  };
}

function trailerOf(meta: CinemetaMeta): string | null {
  const yt = meta.trailerStreams?.[0]?.ytId || meta.trailers?.[0]?.source;
  return yt ? `https://www.youtube.com/watch?v=${yt}` : null;
}

function officialLinksOf(meta: CinemetaMeta, imdbId: string): OfficialLink[] {
  const links: OfficialLink[] = [];
  const seen = new Set<string>();
  for (const link of meta.links ?? []) {
    const url = link.url;
    if (!url || !/^https?:/i.test(url) || seen.has(url)) continue;
    // Skip internal stremio:/// links
    seen.add(url);
    const name = link.category === 'imdb' ? 'IMDb' : (link.name || 'Link');
    links.push({ provider: name, url, kind: link.category === 'imdb' ? 'info' : 'info' });
  }
  // Ensure IMDb link exists
  const imdbUrl = `https://www.imdb.com/title/${imdbId}/`;
  if (!seen.has(imdbUrl)) {
    links.unshift({ provider: 'IMDb', url: imdbUrl, kind: 'info' });
  }
  return links;
}

/** Public-domain titles remain openable even when Cinemeta is unreachable. */
function publicDomainSummary(imdbId: string): ContentSummary | null {
  const meta = getPublicDomainMeta(imdbId);
  if (!meta) return null;
  const year = Number((meta.releaseInfo.match(/\d{4}/) ?? [])[0]) || null;
  const minutes = Number((meta.runtime.match(/\d+/) ?? [])[0]) || null;
  return {
    id: `cm-${imdbId}`,
    kind: 'movie',
    source: 'cinemeta',
    title: meta.name,
    nativeTitle: null,
    altTitles: [],
    synopsis: meta.description,
    poster: meta.poster || null,
    backdrop: meta.background || meta.poster || null,
    year,
    releaseDate: null,
    status: 'Available now',
    score: null,
    genres: meta.genres,
    format: 'Feature film',
    episodes: null,
    duration: minutes,
    playable: true,
    providerLabel: 'Stremio public domain',
    ageRating: null,
  };
}

function searchPublicDomain(query: string, limit: number): ContentSummary[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches: ContentSummary[] = [];
  for (const imdbId of listPublicDomainImdbIds()) {
    const summary = publicDomainSummary(imdbId);
    if (!summary) continue;
    const hay = [summary.title, summary.synopsis ?? '', ...summary.genres].join(' ').toLowerCase();
    if (!hay.includes(needle)) continue;
    matches.push(summary);
    if (matches.length >= limit) break;
  }
  return matches;
}

function dedupeByTitle(items: ContentSummary[]): ContentSummary[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.title.trim().toLowerCase()}|${item.year ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function searchCinemetaMovies(query: string, limit = 20): Promise<ContentSummary[]> {
  const local = searchPublicDomain(query, limit);
  let remote: ContentSummary[] = [];
  try {
    const data = await cinemetaFetch<CatalogResponse>(`/catalog/movie/top/search=${encodeURIComponent(query)}.json`);
    remote = (data.metas ?? []).map(mapMeta).filter((item): item is ContentSummary => Boolean(item));
  } catch (error) {
    if (!local.length) throw error;
  }
  return dedupeByTitle([...local, ...remote]).slice(0, limit);
}

export interface CinemetaBrowseParams {
  genre?: string;
  year?: number;
  skip?: number;
}

export async function browseCinemetaMovies(params: CinemetaBrowseParams = {}): Promise<ContentSummary[]> {
  // Cinemeta's "year" catalog requires genre=<year>; "top" supports genre=<genre name>.
  let path: string;
  if (params.year) {
    path = `/catalog/movie/year/genre=${encodeURIComponent(String(params.year))}.json`;
  } else if (params.genre) {
    path = `/catalog/movie/top/genre=${encodeURIComponent(params.genre)}.json`;
  } else {
    path = `/catalog/movie/top.json`;
  }
  const skip = Math.max(0, Math.floor(params.skip ?? 0));
  const finalPath = skip > 0 ? `${path}${path.includes('?') ? '&' : path.endsWith('.json') ? path.replace('.json', '') + '/' : ''}` : path;
  // skip is passed as /skip=N.json in addon protocol; easier to use query-like extra form
  const url = skip > 0
    ? (params.year
        ? `/catalog/movie/year/genre=${encodeURIComponent(String(params.year))}/skip=${skip}.json`
        : params.genre
          ? `/catalog/movie/top/genre=${encodeURIComponent(params.genre)}/skip=${skip}.json`
          : `/catalog/movie/top/skip=${skip}.json`)
    : path;
  const data = await cinemetaFetch<CatalogResponse>(url);
  let items = (data.metas ?? []).map(mapMeta).filter((item): item is ContentSummary => Boolean(item));
  // When browsing by year, genre filter (if any) must be applied client-side.
  if (params.year && params.genre) {
    items = items.filter((item) => item.genres.includes(params.genre!));
  }
  return items;
}

export async function getCinemetaMovieDetail(inputId: string): Promise<ContentDetail | null> {
  const imdbId = parseCinemetaId(inputId);
  if (!imdbId) return null;

  let meta: CinemetaMeta | null = null;
  try {
    const data = await cinemetaFetch<MetaResponse>(`/meta/movie/${encodeURIComponent(imdbId)}.json`);
    meta = data.meta ?? null;
  } catch {
    // Cinemeta unreachable: a public-domain title can still open from embedded metadata.
  }

  const summary = meta ? mapMeta(meta) : publicDomainSummary(imdbId);
  if (!summary) return null;

  const publicPlayback = publicDomainPlayback(imdbId);
  const embedPlayback = [
    {
      id: `vidsrc-${imdbId}`,
      provider: 'VidSrc',
      label: 'VidSrc',
      kind: 'embed' as const,
      url: `https://vidsrc.cc/v2/embed/movie/${imdbId}`,
      quality: 'Auto',
      official: false,
    },
    {
      id: `vidsrc-to-${imdbId}`,
      provider: 'VidSrc',
      label: 'VidSrc (alt)',
      kind: 'embed' as const,
      url: `https://vidsrc.to/embed/movie/${imdbId}`,
      quality: 'Auto',
      official: false,
    },
  ];
  const playback = [...publicPlayback, ...embedPlayback];
  const trailerUrl = meta ? trailerOf(meta) : null;
  const trailer = trailerUrl ? {
    id: `trailer-${imdbId}`,
    provider: 'YouTube',
    label: 'Official trailer',
    kind: 'youtube' as const,
    url: trailerUrl,
    official: true,
  } : null;
  const officialLinks = meta ? officialLinksOf(meta, imdbId) : [{ provider: 'IMDb', url: `https://www.imdb.com/title/${imdbId}/`, kind: 'info' as const }];

  // Related: same first genre, else top catalog. Keep it light.
  let related: ContentSummary[] = [];
  const firstGenre = summary.genres[0];
  try {
    const rel = await browseCinemetaMovies(firstGenre ? { genre: firstGenre } : {});
    related = rel.filter((item) => item.id !== summary.id).slice(0, 8);
  } catch {
    related = [];
  }

  return {
    ...summary,
    altTitles: [],
    playable: Boolean(playback.length),
    officialLinks,
    trailer,
    related,
    recommendations: related,
    episodeList: [],
    playback,
    studios: [],
    nextAiring: null,
    season: null,
    seasonYear: null,
    totalEpisodes: null,
    sourceMaterial: null,
    availableEpisodeCount: null,
    license: null,
    creator: meta?.director?.[0] ?? null,
    attribution: null,
  };
}
