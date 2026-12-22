import type {
  AiringEpisode,
  ContentDetail,
  ContentSummary,
  Episode,
  OfficialLink,
  PlaybackSource,
  RelatedItem,
} from '../types';
import { stripHtml, uniq } from '../utils';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

/**
 * Cloudflare Workers/Pages egress is blocked by AniList, so those runtimes
 * point their AniList requests at a relay endpoint (the Kuhi Worker's
 * `/anilist` route, which forwards to https://graphql.anilist.co from its own
 * IP). Next.js and local runs call AniList directly unless a relay is set via
 * `configureAnilistRelay(...)` or the ANILIST_RELAY_URL env var.
 */
type AnilistFetch = (input: string, init?: RequestInit) => Promise<Response>;

let anilistRelayOverride: string | null = null;
let anilistRelayFetch: AnilistFetch | null = null;

export function configureAnilistRelay(relayUrl?: string | null, relayFetch?: AnilistFetch | null): void {
  const trimmed = relayUrl?.trim();
  anilistRelayOverride = trimmed && /^https?:\/\//i.test(trimmed) ? trimmed : null;
  // A Cloudflare service binding routes through the relay Worker without
  // leaving the account (workers.dev blocks same-zone Worker-to-Worker fetches).
  anilistRelayFetch = relayFetch ?? null;
}

function anilistEndpoint(): string {
  if (anilistRelayOverride) return anilistRelayOverride;
  // Read at request time: on Cloudflare Pages the runtime env is populated
  // after module evaluation, so a top-level read would miss the var.
  const envRelay = typeof process !== 'undefined' ? process.env?.ANILIST_RELAY_URL?.trim() : undefined;
  if (envRelay && /^https?:\/\//i.test(envRelay)) return envRelay;
  return ANILIST_ENDPOINT;
}

export const ANIME_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Mecha',
  'Music',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
  'Supernatural',
  'Thriller',
];

export const ANIME_FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'] as const;

export type AnimeFormat = (typeof ANIME_FORMATS)[number];
export type AnimeSort = 'TRENDING_DESC' | 'POPULARITY_DESC' | 'SCORE_DESC' | 'START_DATE_DESC' | 'UPDATED_AT_DESC';

const SUMMARY_FRAGMENT = `
  fragment mediaSummary on Media {
    id
    title { romaji english native }
    synonyms
    description(asHtml: false)
    coverImage { extraLarge large color }
    bannerImage
    startDate { year month day }
    status
    format
    episodes
    duration
    averageScore
    meanScore
    genres
    isAdult
    nextAiringEpisode { episode airingAt }
  }
`;

const HOME_QUERY = `
  ${SUMMARY_FRAGMENT}
  query Home($perPage: Int, $now: Int) {
    trending: Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { ...mediaSummary }
    }
    popular: Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ...mediaSummary }
    }
    updated: Page(page: 1, perPage: $perPage) {
      media(type: ANIME, sort: UPDATED_AT_DESC, status: RELEASING, isAdult: false) { ...mediaSummary }
    }
    airing: Page(page: 1, perPage: $perPage) {
      airingSchedules(sort: TIME_DESC, airingAt_lesser: $now) {
        episode
        airingAt
        media { ...mediaSummary }
      }
    }
    animeFilms: Page(page: 1, perPage: 12) {
      media(type: ANIME, format: MOVIE, sort: POPULARITY_DESC, isAdult: false) { ...mediaSummary }
    }
  }
`;

const BROWSE_QUERY = `
  ${SUMMARY_FRAGMENT}
  query Browse(
    $page: Int
    $perPage: Int
    $search: String
    $genre: String
    $year: Int
    $format: MediaFormat
    $sort: [MediaSort]
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { total currentPage lastPage hasNextPage perPage }
      media(
        type: ANIME
        search: $search
        genre: $genre
        seasonYear: $year
        format: $format
        sort: $sort
        isAdult: false
      ) { ...mediaSummary }
    }
  }
`;

const DETAIL_QUERY = `
  ${SUMMARY_FRAGMENT}
  query Detail($id: Int) {
    Media(id: $id, type: ANIME) {
      ...mediaSummary
      idMal
      endDate { year month day }
      season
      seasonYear
      source(version: 3)
      countryOfOrigin
      popularity
      favourites
      tags { name rank isMediaSpoiler }
      trailer { id site thumbnail }
      externalLinks { id url site type language }
      streamingEpisodes { title thumbnail url site }
      relations {
        edges {
          relationType(version: 2)
          node {
            id
            type
            format
            isAdult
            title { romaji english native }
            coverImage { extraLarge large }
            bannerImage
            startDate { year month day }
            averageScore
            genres
          }
        }
      }
      recommendations(perPage: 12, sort: RATING_DESC) {
        nodes {
          mediaRecommendation {
            id
            type
            format
            isAdult
            title { romaji english native }
            coverImage { extraLarge large }
            bannerImage
            startDate { year month day }
            averageScore
            genres
            episodes
          }
        }
      }
      studios(isMain: true) { nodes { name } }
    }
  }
`;

interface AniListTitle {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
}

interface AniListMedia {
  id: number;
  idMal?: number | null;
  title: AniListTitle;
  synonyms?: string[];
  description?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null; color?: string | null } | null;
  bannerImage?: string | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  endDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  status?: string | null;
  format?: string | null;
  episodes?: number | null;
  duration?: number | null;
  averageScore?: number | null;
  meanScore?: number | null;
  genres?: string[];
  isAdult?: boolean;
  nextAiringEpisode?: { episode: number; airingAt: number } | null;
  season?: string | null;
  seasonYear?: number | null;
  source?: string | null;
  popularity?: number | null;
  favourites?: number | null;
  tags?: Array<{ name: string; rank: number; isMediaSpoiler: boolean }>;
  trailer?: { id?: string | null; site?: string | null; thumbnail?: string | null } | null;
  externalLinks?: Array<{ id: number; url: string; site: string; type: string; language?: string | null }>;
  streamingEpisodes?: Array<{ title?: string | null; thumbnail?: string | null; url?: string | null; site?: string | null }>;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node: {
        id: number;
        type?: string | null;
        format?: string | null;
        isAdult?: boolean;
        title: AniListTitle;
        coverImage?: { extraLarge?: string | null; large?: string | null } | null;
        bannerImage?: string | null;
        startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
        averageScore?: number | null;
        genres?: string[];
        episodes?: number | null;
      };
    }>;
  };
  recommendations?: {
    nodes?: Array<{
      mediaRecommendation?: {
        id: number;
        type?: string | null;
        format?: string | null;
        isAdult?: boolean;
        title: AniListTitle;
        coverImage?: { extraLarge?: string | null; large?: string | null } | null;
        bannerImage?: string | null;
        startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
        averageScore?: number | null;
        genres?: string[];
        episodes?: number | null;
      } | null;
    }>;
  };
  studios?: { nodes?: Array<{ name: string }> };
}

export class CatalogError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'CatalogError';
    this.status = status;
  }
}

type EdgeCache = { match(request: Request): Promise<Response | undefined>; put(request: Request, response: Response): Promise<void> };

/** Cloudflare Workers expose the Cache API at `caches.default`; Node/Next do not. */
function edgeCache(): EdgeCache | null {
  const store = (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches;
  return store?.default ?? null;
}

async function anilistCacheKey(body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `https://akari-cache.internal/anilist/${hex}`;
}

async function anilistRequest<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const body = JSON.stringify({ query, variables });
  const cache = edgeCache();
  const cacheKey = cache ? new Request(await anilistCacheKey(body)) : null;
  // Long edge-cache window: every miss relays through the Kuhi Worker to
  // AniList. AniList metadata is slow-moving.
  const cacheTtl = 1800;

  if (cache && cacheKey) {
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit?.ok) {
      const cached = (await hit.json().catch(() => null)) as { data?: T } | null;
      if (cached?.data) return cached.data;
    }
  }

  let response: Response;
  try {
    response = await (anilistRelayFetch ?? fetch)(anilistEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'AKARI/1.0 (anime discovery client)',
      },
      body,
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
  } catch {
    throw new CatalogError('AniList could not be reached. Try again in a moment.', 503);
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    console.error('anilist_error', response.status, bodyText.slice(0, 300));
    // Preserve 404 so callers can distinguish a missing title from an outage,
    // and 429 so the API layer can pass the rate limit through to clients.
    const status = response.status === 404 ? 404 : response.status === 429 ? 429 : 502;
    throw new CatalogError(`AniList returned ${response.status}.`, status);
  }

  const payload = (await response.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (payload.errors?.length || !payload.data) {
    throw new CatalogError(payload.errors?.[0]?.message || 'AniList returned an empty response.', 502);
  }

  if (cache && cacheKey) {
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${cacheTtl}` });
    const storable = new Response(JSON.stringify({ data: payload.data }), { status: 200, headers });
    await cache.put(cacheKey, storable).catch(() => undefined);
  }
  return payload.data;
}

function formatDateParts(parts?: { year?: number | null; month?: number | null; day?: number | null } | null): string | null {
  if (!parts?.year) return null;
  const month = String(parts.month ?? 1).padStart(2, '0');
  const day = String(parts.day ?? 1).padStart(2, '0');
  return `${parts.year}-${month}-${day}`;
}

function displayTitle(title: AniListTitle): string {
  return title.english || title.romaji || title.native || 'Untitled';
}

export function humanizeStatus(status?: string | null): string | null {
  if (!status) return null;
  const map: Record<string, string> = {
    FINISHED: 'Finished',
    RELEASING: 'Airing',
    NOT_YET_RELEASED: 'Upcoming',
    CANCELLED: 'Cancelled',
    HIATUS: 'On hiatus',
  };
  return map[status] ?? status.toLowerCase().replace(/_/g, ' ');
}

function humanizeFormat(format?: string | null): string | null {
  if (!format) return null;
  const map: Record<string, string> = {
    TV: 'TV series',
    TV_SHORT: 'TV short',
    MOVIE: 'Anime film',
    OVA: 'OVA',
    ONA: 'ONA',
    SPECIAL: 'Special',
    MUSIC: 'Music video',
  };
  return map[format] ?? format;
}

function mapSummary(media: AniListMedia): ContentSummary {
  const title = media.title.english || media.title.romaji || media.title.native || 'Untitled';
  const altTitles = uniq(
    [media.title.romaji, media.title.english, media.title.native, ...(media.synonyms ?? [])].filter(
      (value): value is string => Boolean(value) && value !== title,
    ),
  );
  const formatLabel = humanizeFormat(media.format);
  const availableEpisodes =
    media.episodes ?? (media.nextAiringEpisode ? Math.max(0, media.nextAiringEpisode.episode - 1) : null);

  return {
    id: String(media.id),
    kind: 'anime',
    source: 'anilist',
    title,
    nativeTitle: media.title.native ?? null,
    altTitles,
    synopsis: stripHtml(media.description),
    poster: media.coverImage?.extraLarge || media.coverImage?.large || null,
    backdrop: media.bannerImage || media.coverImage?.extraLarge || media.coverImage?.large || null,
    year: media.startDate?.year ?? media.seasonYear ?? null,
    releaseDate: formatDateParts(media.startDate),
    status: humanizeStatus(media.status),
    score: media.averageScore ?? media.meanScore ?? null,
    genres: media.genres ?? [],
    format: formatLabel,
    episodes: availableEpisodes,
    duration: media.duration ?? null,
    playable: false,
    providerLabel: 'AniList',
    ageRating: media.isAdult ? '18+' : null,
  };
}

function humanizeRelation(relation?: string | null): string {
  if (!relation) return 'Related';
  const map: Record<string, string> = {
    SEQUEL: 'Sequel',
    PREQUEL: 'Prequel',
    PARENT: 'Parent story',
    SIDE_STORY: 'Side story',
    SPIN_OFF: 'Spin-off',
    ALTERNATIVE: 'Alternative',
    SUMMARY: 'Summary',
    CHARACTER: 'Shared characters',
    OTHER: 'Related',
    SOURCE: 'Source',
    COMPILATION: 'Compilation',
    CONTAINS: 'Contains',
  };
  return map[relation] ?? relation.toLowerCase().replace(/_/g, ' ');
}

function mapRelationNode(node: NonNullable<NonNullable<NonNullable<AniListMedia['relations']>['edges']>[number]['node']>): ContentSummary {
  const title = displayTitle(node.title);
  return {
    id: String(node.id),
    kind: 'anime',
    source: 'anilist',
    title,
    nativeTitle: node.title.native ?? null,
    poster: node.coverImage?.extraLarge || node.coverImage?.large || null,
    backdrop: node.bannerImage || node.coverImage?.extraLarge || node.coverImage?.large || null,
    year: node.startDate?.year ?? null,
    releaseDate: formatDateParts(node.startDate),
    score: node.averageScore ?? null,
    genres: node.genres ?? [],
    format: humanizeFormat(node.format),
    episodes: node.episodes ?? null,
    playable: false,
    providerLabel: 'AniList',
  };
}

function extractTrailer(media: AniListMedia): PlaybackSource | null {
  const trailer = media.trailer;
  if (!trailer?.id || trailer.site?.toLowerCase() !== 'youtube') return null;
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.id)}`;
  return {
    id: `youtube-${trailer.id}`,
    provider: 'YouTube',
    label: 'Official trailer',
    kind: 'youtube',
    url,
    quality: 'Trailer',
    official: true,
    attribution: 'Official trailer via YouTube',
  };
}

function extractOfficialLinks(media: AniListMedia): OfficialLink[] {
  const links = (media.externalLinks ?? [])
    .filter((link) => link.type === 'STREAMING' || (link.type === 'INFO' && link.site === 'Official Site'))
    .map((link) => ({
      provider: link.site,
      url: link.url,
      language: link.language ?? null,
      kind: link.type === 'STREAMING' ? ('streaming' as const) : ('info' as const),
    }));
  const seen = new Set<string>();
  return links.filter((link) => {
    const key = `${link.provider}:${link.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildEpisodeList(media: AniListMedia, availableCount: number): Episode[] {
  if (media.format === 'MOVIE' || availableCount <= 0) return [];

  const byNumber = new Map<number, { title: string; thumbnail?: string | null; url?: string | null; provider?: string | null }>();
  for (const entry of media.streamingEpisodes ?? []) {
    const match = entry.title?.match(/Episode\s+(\d+)\s*[-–—:]\s*(.+)$/i);
    if (match) {
      const number = Number(match[1]);
      if (!byNumber.has(number)) {
        byNumber.set(number, {
          title: match[2].trim(),
          thumbnail: entry.thumbnail ?? null,
          url: entry.url ?? null,
          provider: entry.site ?? null,
        });
      }
    }
  }

  const episodes: Episode[] = [];
  // Keep the generated list bounded while still covering long-running shows.
  const cap = Math.min(availableCount, 5000);
  for (let number = 1; number <= cap; number += 1) {
    const known = byNumber.get(number);
    episodes.push({
      number,
      title: known?.title ?? `Episode ${number}`,
      thumbnail: known?.thumbnail ?? null,
      officialUrl: known?.url ?? null,
      provider: known?.provider ?? null,
    });
  }
  return episodes;
}

export interface HomeAnimeData {
  trending: ContentSummary[];
  popular: ContentSummary[];
  updated: ContentSummary[];
  latestEpisodes: AiringEpisode[];
  animeFilms: ContentSummary[];
}

export async function getHomeAnime(perPage = 12): Promise<HomeAnimeData> {
  const data = await anilistRequest<{
    trending: { media: AniListMedia[] };
    popular: { media: AniListMedia[] };
    updated: { media: AniListMedia[] };
    airing: { airingSchedules: Array<{ episode: number; airingAt: number; media: AniListMedia }> };
    animeFilms: { media: AniListMedia[] };
  }>(HOME_QUERY, { perPage, now: Math.floor(Date.now() / 1000) });

  const allowed = (item: AniListMedia) => !item.isAdult && item.format !== 'MUSIC';
  const seen = new Set<number>();
  const trending = data.trending.media.filter(allowed).filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  const popular = data.popular.media.filter(allowed);
  const updated = data.updated.media.filter(allowed);
  const latestEpisodes = data.airing.airingSchedules
    .filter((entry) => entry.media && !entry.media.isAdult && entry.media.format !== 'MUSIC')
    .map((entry) => ({
      episode: entry.episode,
      airingAt: entry.airingAt,
      media: mapSummary(entry.media),
    }));

  return {
    trending: trending.map(mapSummary),
    popular: popular.map(mapSummary),
    updated: updated.map(mapSummary),
    latestEpisodes,
    animeFilms: data.animeFilms.media.filter(allowed).map(mapSummary),
  };
}

export interface AnimeBrowseParams {
  page?: number;
  perPage?: number;
  search?: string;
  genre?: string;
  year?: number;
  format?: AnimeFormat;
  sort?: AnimeSort;
}

export interface AnimeBrowseResult {
  items: ContentSummary[];
  total: number;
  page: number;
  lastPage: number;
  hasNextPage: boolean;
}

export async function browseAnime(params: AnimeBrowseParams = {}): Promise<AnimeBrowseResult> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const perPage = Math.min(30, Math.max(1, Math.floor(params.perPage ?? 24)));
  const search = params.search?.trim();
  const sort = params.sort ?? (search ? 'POPULARITY_DESC' : 'TRENDING_DESC');
  // AniList treats an explicit `null` for search/genre/year/format as a filter that
  // matches nothing, so absent filters must be omitted from the variables entirely.
  const variables: Record<string, unknown> = {
    page,
    perPage,
    sort: [sort],
  };
  if (search) variables.search = search;
  if (params.genre) variables.genre = params.genre;
  if (params.year) variables.year = params.year;
  if (params.format) variables.format = params.format;

  const data = await anilistRequest<{
    Page: {
      pageInfo: { total: number; currentPage: number; lastPage: number; hasNextPage: boolean };
      media: AniListMedia[];
    };
  }>(BROWSE_QUERY, variables);

  const items = data.Page.media.filter((item) => !item.isAdult && item.format !== 'MUSIC').map(mapSummary);
  return {
    items,
    total: data.Page.pageInfo.total,
    page,
    lastPage: data.Page.pageInfo.lastPage,
    hasNextPage: data.Page.pageInfo.hasNextPage,
  };
}

export async function getAnimeDetail(id: number): Promise<ContentDetail | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  let data: { Media: AniListMedia | null };
  try {
    data = await anilistRequest<{ Media: AniListMedia | null }>(DETAIL_QUERY, { id });
  } catch (error) {
    if (error instanceof CatalogError && error.status === 404) return null;
    throw error;
  }
  const media = data.Media;
  if (!media || media.isAdult) return null;

  const summary = mapSummary(media);
  const trailer = extractTrailer(media);
  const officialLinks = extractOfficialLinks(media);

  const relations = (media.relations?.edges ?? [])
    .filter((edge) => edge.node.type === 'ANIME' && !edge.node.isAdult && edge.node.format !== 'MUSIC')
    .map((edge) => ({ ...mapRelationNode(edge.node), relation: humanizeRelation(edge.relationType) }));

  const relationPriority: Record<string, number> = {
    Prequel: 0,
    Sequel: 1,
    'Parent story': 2,
    'Side story': 3,
    'Spin-off': 4,
    Alternative: 5,
    Summary: 6,
  };
  relations.sort((a, b) => {
    const pa = relationPriority[a.relation ?? ''] ?? 9;
    const pb = relationPriority[b.relation ?? ''] ?? 9;
    if (pa !== pb) return pa - pb;
    return (a.year ?? 9999) - (b.year ?? 9999);
  });

  const seenRecommendations = new Set<number>([media.id]);
  const recommendations: ContentSummary[] = [];
  for (const node of media.recommendations?.nodes ?? []) {
    const rec = node.mediaRecommendation;
    if (!rec || rec.type !== 'ANIME' || rec.isAdult || rec.format === 'MUSIC' || seenRecommendations.has(rec.id)) continue;
    seenRecommendations.add(rec.id);
    recommendations.push(mapRelationNode(rec));
  }

  // Long-running shows often have `media.episodes: null` while nextAiringEpisode
  // still reports the upcoming episode number, so derive the aired count from it.
  const airedFromSchedule = media.nextAiringEpisode ? Math.max(0, media.nextAiringEpisode.episode - 1) : 0;
  const totalEpisodes = media.episodes ?? (airedFromSchedule > 0 ? airedFromSchedule : null);
  const availableEpisodeCount = media.format === 'MOVIE' ? 1 : media.episodes ?? airedFromSchedule;
  const episodeList = buildEpisodeList(media, availableEpisodeCount);

  const detail: ContentDetail = {
    ...summary,
    malId: media.idMal ?? null,
    altTitles: summary.altTitles ?? [],
    trailer,
    officialLinks,
    related: relations as RelatedItem[],
    recommendations,
    episodeList,
    playback: trailer ? [trailer] : [],
    studios: (media.studios?.nodes ?? []).map((studio) => studio.name),
    nextAiring: media.nextAiringEpisode ?? null,
    season: media.season ? media.season.charAt(0) + media.season.slice(1).toLowerCase() : null,
    seasonYear: media.seasonYear ?? null,
    totalEpisodes,
    sourceMaterial: media.source ? media.source.charAt(0) + media.source.slice(1).toLowerCase().replace(/_/g, ' ') : null,
    availableEpisodeCount,
    endDate: undefined,
  } as ContentDetail & { endDate?: unknown };
  delete (detail as ContentDetail & { endDate?: unknown }).endDate;

  return detail;
}

export async function searchAnime(query: string, limit = 8): Promise<ContentSummary[]> {
  if (!query.trim()) return [];
  const result = await browseAnime({ search: query, perPage: limit, sort: 'POPULARITY_DESC' });
  return result.items;
}
