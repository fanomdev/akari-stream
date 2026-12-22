import type {
  ContentDetail,
  ContentKind,
  ContentSummary,
  Episode,
  HomeData,
  SearchResult,
  SuggestionItem,
} from './types';
import {
  ANIME_GENRES,
  ANIME_FORMATS,
  browseAnime,
  getAnimeDetail,
  getHomeAnime,
  searchAnime,
  type AnimeBrowseParams,
  type AnimeBrowseResult,
  type AnimeFormat,
  type HomeAnimeData,
  type AnimeSort,
} from './providers/anilist';
import {
  browseKitsuAnime,
  enrichWithKitsuStreamingLinks,
  findAnilistIdByKitsuId,
  findKitsuIdByAnilistId,
  getKitsuAnimeDetail,
  getKitsuHome,
  kitsuIdFromSlug,
  searchKitsuAnime,
  type KitsuHomeData,
} from './providers/kitsu';
import { getOpenFilmDetail, getOpenFilmHome, listOpenFilms, getOpenFilmSeed } from './providers/archive';
import { browseCinemetaMovies, getCinemetaMovieDetail, searchCinemetaMovies } from './providers/cinemeta';

function dedupeById(items: ContentSummary[]): ContentSummary[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface MovieHomeResult {
  trending: ContentSummary[];
  popular: ContentSummary[];
  recent: ContentSummary[];
  label: string;
  warning?: string;
}

async function getMovieHome(): Promise<MovieHomeResult> {
  try {
    const [popular, featured, recentYear] = await Promise.all([
      browseCinemetaMovies(),
      browseCinemetaMovies({ genre: 'Action' }).catch(() => [] as ContentSummary[]),
      browseCinemetaMovies({ year: new Date().getFullYear() }).catch(() => [] as ContentSummary[]),
    ]);
    const hasCinemeta = popular.length > 0 || featured.length > 0 || recentYear.length > 0;
    const open = await getOpenFilmHome().catch(() => ({ trending: [] as ContentSummary[], popular: [] as ContentSummary[], recent: [] as ContentSummary[] }));
    const trending = dedupeById([...popular.slice(0, 12), ...open.trending]);
    const pop = dedupeById([...featured.slice(0, 12), ...popular.slice(12, 24), ...open.popular]);
    const recent = dedupeById([...recentYear.slice(0, 12), ...open.recent]);
    if (trending.length || pop.length || recent.length) {
      return { trending, popular: pop, recent, label: hasCinemeta ? 'Cinemeta' : 'Internet Archive open films' };
    }
  } catch {
    // fall back to open films
  }
  const home = await getOpenFilmHome();
  return { ...home, label: 'Internet Archive open films' };
}

function buildHero(anime: ContentSummary[], movies: ContentSummary[]): ContentSummary[] {
  const animeHeroes = anime.filter((item) => item.backdrop).slice(0, 4);
  const movieHeroes = movies.filter((item) => item.backdrop).slice(0, 2);
  const order = [animeHeroes[0], movieHeroes[0], animeHeroes[1], animeHeroes[2], movieHeroes[1], animeHeroes[3]];
  return dedupeById(order.filter((item): item is ContentSummary => Boolean(item))).slice(0, 6);
}

interface AnimeHomeResult extends HomeAnimeData {
  label: string;
}

/** AniList is the primary anime source; Kitsu keeps search alive if AniList fails. */
async function browseAnimeCatalog(params: AnimeBrowseParams): Promise<AnimeBrowseResult> {
  try {
    const result = await browseAnime(params);
    if (result.items.length || params.page !== 1) return result;
  } catch {
    // fall through to Kitsu
  }
  return browseKitsuAnime(params);
}

/** AniList is the primary anime metadata source; Kitsu is the outage fallback. */
async function getAnimeHome(perPage: number): Promise<AnimeHomeResult> {
  try {
    return { ...(await getHomeAnime(perPage)), label: 'AniList' };
  } catch {
    return { ...(await getKitsuHome(perPage)), label: 'Kitsu' };
  }
}

export async function getHomeData(): Promise<HomeData> {
  const warnings: string[] = [];
  const [animeResult, movieResult] = await Promise.allSettled([
    getAnimeHome(14),
    getMovieHome(),
  ]);

  const emptyAnime: AnimeHomeResult = {
    trending: [], popular: [], updated: [], latestEpisodes: [], animeFilms: [], label: 'Unavailable',
  };
  const anime = animeResult.status === 'fulfilled' ? animeResult.value : emptyAnime;
  if (animeResult.status === 'rejected') {
    warnings.push('AniList and Kitsu could not be reached. Anime sections will return shortly.');
  } else if (anime.label === 'Kitsu') {
    warnings.push('AniList was unavailable, so anime sections are showing Kitsu.');
  }

  const movies: MovieHomeResult =
    movieResult.status === 'fulfilled'
      ? movieResult.value
      : { trending: [], popular: [], recent: [], label: 'Unavailable', warning: 'Movie catalog is temporarily unavailable.' };
  if (movieResult.status === 'rejected' || movies.warning) {
    warnings.push(movies.warning ?? 'Movie catalog is temporarily unavailable.');
  }
  if (!anime.trending.length && !movies.trending.length) {
    throw new Error('All catalog providers are unavailable.');
  }

  const trendingIds = new Set(anime.trending.map((item) => item.id));
  const recommended = dedupeById([
    ...anime.popular.filter((item) => !trendingIds.has(item.id)),
    ...anime.animeFilms.filter((item) => !trendingIds.has(item.id)),
    ...anime.updated,
  ]).slice(0, 14);

  return {
    hero: buildHero(anime.trending, movies.trending),
    trendingAnime: anime.trending.slice(0, 14),
    popularAnime: anime.popular.slice(0, 14),
    updatedAnime: anime.updated.slice(0, 14),
    latestEpisodes: anime.latestEpisodes.slice(0, 12),
    trendingMovies: movies.trending.slice(0, 12),
    popularMovies: movies.popular.slice(0, 12),
    recentMovies: movies.recent.slice(0, 12),
    recommended,
    animeProviderLabel: anime.label,
    movieProviderLabel: movies.label,
    warnings,
    generatedAt: new Date().toISOString(),
  };
}

export async function getMovieBrowse(): Promise<{
  items: ContentSummary[];
  label: string;
  warning?: string;
}> {
  const home = await getMovieHome();
  return { items: dedupeById([...home.trending, ...home.popular, ...home.recent]), label: home.label, warning: home.warning };
}

function embedMovieSources(imdbId: string): import('./types').PlaybackSource[] {
  return [
    { id: `bingeapi-${imdbId}`, provider: 'BingeAPI', label: 'BingeAPI', kind: 'embed', url: `https://bingeapi.st/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `cinitv-${imdbId}`, provider: 'CiniTV', label: 'CiniTV', kind: 'embed', url: `https://api.cinitv.com/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `embedwave-${imdbId}`, provider: 'EmbedWave', label: 'EmbedWave', kind: 'embed', url: `https://embedwave.cc/embed/movie/${imdbId}`, quality: 'Auto', official: false },
  ];
}

async function mergeMovieStreams(detail: ContentDetail | null): Promise<ContentDetail | null> {
  if (!detail) return null;
  const imdbMatch = detail.id.match(/(tt\d+)/i);
  const imdbId = imdbMatch ? imdbMatch[1].toLowerCase() : null;
  if (!imdbId) return detail;

  const embeds = embedMovieSources(imdbId);
  const existing = new Set(detail.playback.map((p) => p.url));
  const merged = [...embeds, ...detail.playback.filter((p) => !embeds.some((e) => e.url === p.url) && !existing.has(p.url))];
  return {
    ...detail,
    playable: true,
    playback: merged,
    providerLabel: detail.providerLabel || 'CiniTV / EmbedWave / BingeAPI',
  };
}

export async function getMovieDetail(id: string): Promise<ContentDetail | null> {
  if (id.startsWith('cm-') || id.startsWith('fmdb-') || id.startsWith('tt')) {
    return mergeMovieStreams(await getCinemetaMovieDetail(id));
  }
  return mergeMovieStreams(await getOpenFilmDetail(id));
}

async function enrichWithAniListEpisodes(detail: ContentDetail | null, kitsuId: string): Promise<ContentDetail | null> {
  if (!detail) return null;
  try {
    const anilistId = await findAnilistIdByKitsuId(kitsuId);
    if (!anilistId) return detail;
    const anilistDetail = await getAnimeDetail(anilistId);
    if (!anilistDetail) return detail;

    const anilistTotal = Math.min(Math.max(anilistDetail.totalEpisodes ?? 0, anilistDetail.availableEpisodeCount ?? 0), 5000);
    const kitsuTotal = Math.max(detail.totalEpisodes ?? 0, detail.availableEpisodeCount ?? 0, detail.episodeList.length);
    // AniList is the episode-count source of truth; Kitsu's larger count is
    // only used when AniList reports none.
    const totalEpisodes = anilistTotal > 0 ? anilistTotal : kitsuTotal || null;
    const availableEpisodeCount = totalEpisodes;

    // Prefer the richer episode list (Kitsu titles/thumbnails) and cap the
    // list length to the AniList count.
    const byNumber = new Map<number, (typeof detail.episodeList)[number]>();
    for (const ep of detail.episodeList) byNumber.set(ep.number, ep);
    for (const ep of anilistDetail.episodeList) {
      if (!byNumber.has(ep.number)) byNumber.set(ep.number, ep);
    }
    const maxKnown = totalEpisodes ?? 0;
    const episodeList = maxKnown > 0
      ? Array.from({ length: Math.min(maxKnown, 5000) }, (_, index) => {
          const number = index + 1;
          return byNumber.get(number) ?? { number, title: `Episode ${number}` };
        })
      : detail.episodeList;

    return {
      ...detail,
      episodeList,
      anilistEpisodeCount: anilistTotal > 0 ? anilistTotal : null,
      totalEpisodes: totalEpisodes ?? detail.totalEpisodes ?? null,
      availableEpisodeCount: availableEpisodeCount ?? detail.availableEpisodeCount ?? null,
      nextAiring: detail.nextAiring ?? anilistDetail.nextAiring ?? null,
    };
  } catch {
    return detail;
  }
}

/**
 * Keep AniList metadata as the source of truth (including the episode count)
 * while borrowing Kitsu's episode titles and thumbnails for the episode guide.
 * The episode list is capped to AniList's episode count so the guide and the
 * player switcher both stop at the AniList total.
 */
async function enrichWithKitsuTotal(detail: ContentDetail, kitsuId: string): Promise<ContentDetail> {
  const anilistRaw = Math.max(detail.totalEpisodes ?? 0, detail.availableEpisodeCount ?? 0);
  const anilistCount = anilistRaw > 0 ? Math.min(anilistRaw, 5000) : 0;
  const withCount: ContentDetail = {
    ...detail,
    anilistEpisodeCount: anilistCount > 0 ? anilistCount : detail.anilistEpisodeCount ?? null,
  };
  try {
    const kitsuDetail = await getKitsuAnimeDetail(kitsuId);
    if (!kitsuDetail) return withCount;
    // AniList decides the length; only when it reports no episode count at all
    // do we fall back to Kitsu's own count.
    const target = anilistCount > 0
      ? anilistCount
      : Math.min(Math.max(kitsuDetail.totalEpisodes ?? 0, kitsuDetail.episodeList.length, 0), 5000);
    if (target <= 0) return withCount;

    const byNumber = new Map<number, Episode>();
    for (const ep of detail.episodeList) {
      if (ep.number >= 1 && ep.number <= target) byNumber.set(ep.number, ep);
    }
    // Kitsu supplies the guide's titles and posters; AniList's official link
    // and provider stay on the record where it has one.
    for (const ep of kitsuDetail.episodeList) {
      if (ep.number < 1 || ep.number > target) continue;
      const existing = byNumber.get(ep.number);
      if (!existing) {
        byNumber.set(ep.number, ep);
        continue;
      }
      const kitsuHasTitle = Boolean(ep.title) && !/^Episode \d+$/.test(ep.title);
      byNumber.set(ep.number, {
        ...existing,
        title: kitsuHasTitle ? ep.title : existing.title,
        thumbnail: ep.thumbnail ?? existing.thumbnail ?? null,
        airDate: ep.airDate ?? existing.airDate ?? null,
      });
    }
    const episodeList = Array.from({ length: target }, (_, index) => {
      const number = index + 1;
      return byNumber.get(number) ?? { number, title: `Episode ${number}` };
    });
    return {
      ...withCount,
      episodeList,
      totalEpisodes: anilistCount > 0 ? anilistCount : Math.max(detail.totalEpisodes ?? 0, target) || null,
      availableEpisodeCount: anilistCount > 0
        ? Math.max(detail.availableEpisodeCount ?? 0, anilistCount)
        : Math.max(detail.availableEpisodeCount ?? 0, target),
    };
  } catch {
    return withCount;
  }
}

/**
 * The detail payload only needs the enriched episode window; pages derive the
 * full guide length from `anilistEpisodeCount`/`totalEpisodes`. Serialising
 * 1,000+ synthetic episode records (200 KB+) into every Worker response and RSC
 * payload pushed the Pages Worker over its resource limits.
 */
const DETAIL_EPISODE_PAYLOAD_LIMIT = 60;

function trimDetailEpisodes(detail: ContentDetail): ContentDetail {
  if (detail.episodeList.length <= DETAIL_EPISODE_PAYLOAD_LIMIT) return detail;
  return { ...detail, episodeList: detail.episodeList.slice(0, DETAIL_EPISODE_PAYLOAD_LIMIT) };
}

export async function getAnime(id: string): Promise<ContentDetail | null> {
  const kitsuId = kitsuIdFromSlug(id);
  if (kitsuId) {
    // Legacy `kitsu-*` URLs stay valid: resolve to the AniList id and return
    // AniList metadata, borrowing Kitsu's total episode count. Kitsu metadata
    // is only used when AniList cannot resolve the title.
    try {
      const anilistId = await findAnilistIdByKitsuId(kitsuId);
      if (anilistId) {
        const anilistDetail = await getAnimeDetail(anilistId);
        if (anilistDetail) {
          const enriched = await enrichWithKitsuTotal(anilistDetail, kitsuId);
          return trimDetailEpisodes(await enrichWithKitsuStreamingLinks(enriched, kitsuId));
        }
      }
    } catch {
      // fall through to Kitsu
    }
    const fallback = await getKitsuAnimeDetail(kitsuId);
    const enrichedFallback = await enrichWithAniListEpisodes(fallback, kitsuId);
    return enrichedFallback ? trimDetailEpisodes(enrichedFallback) : null;
  }

  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const detail = await getAnimeDetail(numericId);
  if (!detail) return null;
  const anilistCount = Math.min(Math.max(detail.totalEpisodes ?? 0, detail.availableEpisodeCount ?? 0), 5000);
  const withCount: ContentDetail = {
    ...detail,
    anilistEpisodeCount: anilistCount > 0 ? anilistCount : null,
  };
  // Kitsu episode titles/thumbnails keep the guide illustrated even for legacy
  // numeric (AniList id) URLs; AniList still decides the episode count.
  let merged = withCount;
  let resolvedKitsuId: string | null = null;
  try {
    resolvedKitsuId = await findKitsuIdByAnilistId(numericId);
    if (resolvedKitsuId) merged = await enrichWithKitsuTotal(withCount, resolvedKitsuId);
  } catch {
    // Kitsu enrichment is best-effort.
  }
  // Add Kitsu's official streaming links alongside AniList's (best-effort).
  const linked = resolvedKitsuId
    ? await enrichWithKitsuStreamingLinks(merged, resolvedKitsuId)
    : await enrichWithKitsuStreamingLinks(merged);
  return trimDetailEpisodes(linked);
}

export const CATALOG_SORTS = ['TRENDING_DESC', 'POPULARITY_DESC', 'SCORE_DESC', 'START_DATE_DESC', 'UPDATED_AT_DESC'] as const;

export interface SearchParams {
  query?: string;
  kind?: ContentKind | 'all';
  genre?: string;
  year?: number;
  page?: number;
  perPage?: number;
  sort?: string;
  format?: string;
}

function parseSort(value?: string): AnimeSort | undefined {
  return (CATALOG_SORTS as readonly string[]).includes(value ?? '') ? (value as AnimeSort) : undefined;
}

function parseFormat(value?: string): AnimeFormat | undefined {
  return (ANIME_FORMATS as readonly string[]).includes(value ?? '') ? (value as AnimeFormat) : undefined;
}

function filterOpenFilms(items: ContentSummary[], params: { query?: string; genre?: string; year?: number }): ContentSummary[] {
  const query = params.query?.trim().toLowerCase();
  return items.filter((item) => {
    if (params.genre && !item.genres.includes(params.genre)) return false;
    if (params.year && item.year !== params.year) return false;
    if (!query) return true;
    return [item.title, item.nativeTitle ?? '', ...(item.altTitles ?? []), item.synopsis ?? '', ...item.genres]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

/** The same film can arrive from FM-DB and from the open catalog; keep the first. */
function dedupeByTitle(items: ContentSummary[]): ContentSummary[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.title.trim().toLowerCase()}|${item.year ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function searchMovies(params: SearchParams): Promise<{ items: ContentSummary[]; total: number; genres: string[]; years: number[] }> {
  const page = Math.max(1, params.page ?? 1);
  const perPage = Math.min(30, Math.max(1, params.perPage ?? 24));

  // Open catalog is always searched so a playable title is never hidden.
  const openMatches = filterOpenFilms(await listOpenFilms(), params);
  let remoteMatches: ContentSummary[] = [];
  try {
    if (params.query?.trim()) {
      const found = await searchCinemetaMovies(params.query, 24);
      remoteMatches = found.filter((item) => {
        if (params.year && item.year !== params.year) return false;
        if (params.genre && !item.genres.includes(params.genre)) return false;
        return true;
      });
    } else {
      // Browse mode: use Cinemeta catalog filters (genre/year/popular).
      const browsed = await browseCinemetaMovies({
        genre: params.genre && !params.year ? params.genre : undefined,
        year: params.year,
      });
      remoteMatches = browsed.filter((item) => {
        if (params.year && item.year !== params.year) return false;
        if (params.genre && !item.genres.includes(params.genre)) return false;
        return true;
      });
    }
  } catch {
    // Cinemeta is optional; the open film catalog still answers.
  }

  const all = dedupeByTitle([...openMatches, ...remoteMatches]);
  return {
    items: all.slice((page - 1) * perPage, page * perPage),
    total: all.length,
    genres: Array.from(new Set(all.flatMap((item) => item.genres))).sort(),
    years: Array.from(new Set(all.map((item) => item.year).filter((year): year is number => Boolean(year)))).sort((a, b) => b - a),
  };
}

export async function searchCatalog(params: SearchParams): Promise<SearchResult> {
  const started = Date.now();
  const query = (params.query ?? '').trim().slice(0, 100);
  const kind = params.kind ?? 'all';
  const page = Math.max(1, Math.min(100, Math.floor(params.page ?? 1)));
  const perPage = Math.min(30, Math.max(1, Math.floor(params.perPage ?? 24)));
  const year = params.year && params.year >= 1900 && params.year <= new Date().getFullYear() + 3 ? params.year : undefined;
  const genre = params.genre?.trim().slice(0, 40) || undefined;
  const sort = parseSort(params.sort) ?? (query ? 'POPULARITY_DESC' : 'TRENDING_DESC');
  const format = parseFormat(params.format);

  const [animeResult, movieResult] = await Promise.allSettled([
    kind === 'movie'
      ? Promise.resolve(null)
      : browseAnimeCatalog({ search: query, genre, year, page, perPage, sort, format }),
    kind === 'anime'
      ? Promise.resolve(null)
      : searchMovies({ query, genre, year, page, perPage }),
  ]);

  // Fail loudly when every provider that could answer this query failed. Showing an
  // empty "no results" page during an outage would mislead viewers into thinking
  // the title is not in the catalog.
  const animeFailed = animeResult.status === 'rejected';
  const movieFailed = movieResult.status === 'rejected';
  if (
    (kind === 'all' && animeFailed && movieFailed) ||
    (kind === 'anime' && animeFailed) ||
    (kind === 'movie' && movieFailed)
  ) {
    throw new Error('Search is temporarily unavailable.');
  }

  const animeItems = animeResult.status === 'fulfilled' && animeResult.value ? animeResult.value.items : [];
  const movies = movieResult.status === 'fulfilled' && movieResult.value ? movieResult.value : { items: [], total: 0, genres: [], years: [] };

  let items: ContentSummary[];
  if (kind === 'anime') {
    items = animeItems;
  } else if (kind === 'movie') {
    items = movies.items;
  } else {
    // Interleave a balanced first page so neither format is buried.
    const mixed: ContentSummary[] = [];
    const animePage = animeItems.slice(0, page === 1 ? 16 : perPage);
    const moviePage = movies.items.slice(0, page === 1 ? 8 : perPage);
    const max = Math.max(animePage.length, moviePage.length);
    for (let i = 0; i < max; i += 1) {
      if (moviePage[i] && i % 3 === 1) mixed.push(moviePage[i]);
      if (animePage[i]) mixed.push(animePage[i]);
    }
    for (const movie of moviePage) {
      if (!mixed.includes(movie)) mixed.push(movie);
    }
    items = mixed;
  }

  const animeTotal = animeResult.status === 'fulfilled' && animeResult.value ? animeResult.value.total : 0;
  const animeHasNext = animeResult.status === 'fulfilled' && animeResult.value ? animeResult.value.hasNextPage : false;
  const movieTotal = movies.total;
  const movieHasNext = movieTotal > page * perPage;
  const total = kind === 'anime' ? animeTotal : kind === 'movie' ? movieTotal : animeTotal + movieTotal;
  const hasNextPage = kind === 'anime' ? animeHasNext : kind === 'movie' ? movieHasNext : animeHasNext || movieHasNext;

  const genres = Array.from(
    new Set([
      ...(kind !== 'movie' ? ANIME_GENRES : []),
      ...movies.genres,
      ...items.flatMap((item) => item.genres),
    ]),
  ).sort();
  const years = Array.from(
    new Set([
      ...items.map((item) => item.year).filter((value): value is number => Boolean(value)),
      ...movies.years,
    ]),
  ).sort((a, b) => b - a);

  return {
    items,
    total,
    page,
    hasNextPage,
    genres,
    years,
    query,
    tookMs: Date.now() - started,
    movieProvider: 'Cinemeta + Internet Archive',
  };
}

export async function suggestCatalog(query: string): Promise<SuggestionItem[]> {
  const cleaned = query.trim().slice(0, 80);
  if (cleaned.length < 2) return [];

  const [animeResult, movieResult, openResult] = await Promise.allSettled([
    (async () => {
      try {
        const items = await searchAnime(cleaned, 6);
        if (items.length) return items;
      } catch {
        // fall through to Kitsu
      }
      return searchKitsuAnime(cleaned, 6);
    })(),
    searchCinemetaMovies(cleaned, 4),
    listOpenFilms().then((items) => filterOpenFilms(items, { query: cleaned }).slice(0, 4)),
  ]);

  const anime = animeResult.status === 'fulfilled' ? animeResult.value : [];
  const remote = movieResult.status === 'fulfilled' ? movieResult.value : [];
  const open = openResult.status === 'fulfilled' ? openResult.value : [];
  const movies = dedupeByTitle([...remote, ...open]);
  return [...anime, ...movies].slice(0, 8).map((item) => ({
    id: item.id,
    kind: item.kind,
    title: item.title,
    year: item.year ?? null,
    poster: item.poster ?? null,
    format: item.format ?? null,
  }));
}

export function animeIdFromSlug(value: string): number | null {
  const cleaned = value.replace(/^anilist-/, '');
  const id = Number(cleaned);
  if (!Number.isInteger(id) || id <= 0) return null;
  return id;
}

export function movieSlugFromSeed(value: string): string | null {
  return getOpenFilmSeed(value)?.slug ?? null;
}

export { getOpenFilmSeed };
