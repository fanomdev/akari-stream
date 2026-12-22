import type {
  AiringEpisode,
  ContentDetail,
  ContentSummary,
  Episode,
  OfficialLink,
  PlaybackSource,
  RelatedItem,
} from '../types';
import { isHttpUrl, stripHtml, uniq } from '../utils';
import { CatalogError } from './anilist';

/**
 * Kitsu (https://kitsu.io) JSON:API provider.
 *
 * Kitsu is used as AKARI's primary anime catalogue: titles, artwork, genres,
 * scores, episode guides, related series and official streaming links. Kitsu is
 * metadata only — it does not host video. Streaming links point to the provider's
 * own service page (Crunchyroll, Netflix, …), exactly like AniList's links.
 * No API key is required.
 */

const KITSU_ENDPOINT = 'https://kitsu.io/api/edge';
const KITSU_TIMEOUT_MS = 8_000;
const KITSU_HEADERS = {
  Accept: 'application/vnd.api+json',
  'User-Agent': 'AKARI/1.0 (anime discovery client)',
};
/**
 * Server-side episode enrichment only needs the first page of the guide; the
 * client loads later ranges on demand. Paging through every episode of a
 * 1,000+ episode show took ~60 requests and blew the Worker limits.
 */
const KITSU_EPISODE_ENRICH_CAP = 60;

/** Short-lived per-isolate memo so repeated detail requests skip Kitsu round-trips. */
const KITSU_MEMO_TTL_MS = 5 * 60 * 1000;
const kitsuMemo = new Map<string, { expires: number; value: unknown }>();

async function memoizeKitsu<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = kitsuMemo.get(key);
  if (hit && hit.expires > now) return hit.value as T;
  const value = await load();
  if (kitsuMemo.size >= 500) kitsuMemo.clear();
  kitsuMemo.set(key, { expires: now + KITSU_MEMO_TTL_MS, value });
  return value;
}

/** Test helper: drop all in-isolate memo entries. */
export function clearKitsuMemo(): void {
  kitsuMemo.clear();
}

interface JsonApiRef {
  type: string;
  id: string;
}

interface JsonApiResource {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: JsonApiRef | JsonApiRef[] | null } | null>;
}

interface JsonApiDocument {
  data?: JsonApiResource | JsonApiResource[] | null;
  included?: JsonApiResource[];
  meta?: { count?: number };
  links?: { next?: string; first?: string; last?: string };
  errors?: Array<{ title?: string; detail?: string }>;
}

const LANGUAGE_NAMES: Record<string, string> = {
  ar: 'Arabic',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  'es-419': 'Spanish (Latin America)',
  'es-mx': 'Spanish (Mexico)',
  fr: 'French',
  hi: 'Hindi',
  id: 'Indonesian',
  it: 'Italian',
  ja: 'Japanese',
  ko: 'Korean',
  ms: 'Malay',
  nl: 'Dutch',
  pl: 'Polish',
  'pt-br': 'Portuguese (Brazil)',
  pt: 'Portuguese',
  ru: 'Russian',
  sv: 'Swedish',
  th: 'Thai',
  tr: 'Turkish',
  vi: 'Vietnamese',
  zh: 'Chinese',
};

function languageName(code: string): string {
  return LANGUAGE_NAMES[code.toLowerCase()] ?? code.toUpperCase();
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numeric(value: unknown): number | null {
  // Kitsu serialises several numeric JSON:API attributes (e.g. averageRating)
  // as strings, so accept both forms.
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function refs(value: JsonApiRef | JsonApiRef[] | null | undefined): JsonApiRef[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function firstRef(value: JsonApiRef | JsonApiRef[] | null | undefined): JsonApiRef | null {
  return refs(value)[0] ?? null;
}

function asResources(value: JsonApiDocument['data']): JsonApiResource[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function includedIndex(document: JsonApiDocument): Map<string, JsonApiResource> {
  const index = new Map<string, JsonApiResource>();
  for (const resource of document.included ?? []) index.set(`${resource.type}:${resource.id}`, resource);
  return index;
}

function linkedResources(
  resource: JsonApiResource,
  relationship: string,
  index: Map<string, JsonApiResource>,
  type?: string,
): JsonApiResource[] {
  const result: JsonApiResource[] = [];
  for (const ref of refs(resource.relationships?.[relationship]?.data)) {
    const item = index.get(`${ref.type}:${ref.id}`);
    if (!item || (type && item.type !== type)) continue;
    result.push(item);
  }
  return result;
}

/** "Subtitles: English · Audio: Japanese" from Kitsu's subs / dubs code lists. */
function describeTracks(attributes: Record<string, unknown> | undefined): string | null {
  const parts: string[] = [];
  const subs = stringList(attributes?.subs);
  const audio = stringList(attributes?.dubs);
  if (subs.length) parts.push(`Subtitles: ${subs.map(languageName).join(', ')}`);
  if (audio.length) parts.push(`Audio: ${audio.map(languageName).join(', ')}`);
  return parts.length ? parts.join(' · ') : null;
}

/** Normalise a streamer URL for linking and de-duplication (https, no hash, no trailing slash). */
export function normalizeStreamingUrl(value: string): string | null {
  if (!isHttpUrl(value)) return null;
  try {
    const url = new URL(value.trim());
    url.protocol = 'https:';
    url.hash = '';
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
      url.pathname = url.pathname.replace(/\/+$/, '');
    }
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function providerFromHost(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    const label = host.split('.')[0] || 'Streaming';
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return 'Streaming';
  }
}

async function kitsuRequest(path: string): Promise<JsonApiDocument> {
  let response: Response;
  try {
    response = await fetch(`${KITSU_ENDPOINT}${path}`, {
      headers: KITSU_HEADERS,
      signal: AbortSignal.timeout(KITSU_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    throw new CatalogError('Kitsu could not be reached. Try again in a moment.', 503);
  }
  if (!response.ok) {
    const status = response.status === 404 ? 404 : response.status === 429 ? 429 : 502;
    throw new CatalogError(`Kitsu returned ${response.status}.`, status);
  }
  try {
    return (await response.json()) as JsonApiDocument;
  } catch {
    throw new CatalogError('Kitsu returned an unreadable response.', 502);
  }
}

/** Best-effort variant used by the streaming-link helpers: failures become "no data". */
async function kitsuGet(path: string): Promise<JsonApiDocument | null> {
  try {
    return await kitsuRequest(path);
  } catch {
    return null;
  }
}

/**
 * Resolve an AniList anime id to its Kitsu anime id through Kitsu's external
 * mappings (`anilist/anime`). Exact match — no title guessing involved.
 */
export async function findKitsuIdByAnilistId(anilistId: number | string): Promise<string | null> {
  const id = String(anilistId).trim();
  if (!/^\d+$/.test(id)) return null;

  return memoizeKitsu(`anilist->kitsu:${id}`, async () => {
    const query = new URLSearchParams({
      'filter[externalSite]': 'anilist/anime',
      'filter[externalId]': id,
      include: 'item',
      'page[limit]': '5',
    });
    const document = await kitsuGet(`/mappings?${query.toString()}`);
    for (const mapping of asResources(document?.data)) {
      const item = firstRef(mapping.relationships?.item?.data);
      if (item?.type === 'anime' && /^\d+$/.test(item.id)) return item.id;
    }
    return null;
  });
}

/** Official streaming links for a Kitsu anime id, with streamer names resolved. */
export async function getKitsuStreamingLinks(kitsuId: string): Promise<OfficialLink[]> {
  if (!/^\d+$/.test(kitsuId)) return [];
  return memoizeKitsu(`streaming:${kitsuId}`, () => fetchKitsuStreamingLinks(kitsuId));
}

async function fetchKitsuStreamingLinks(kitsuId: string): Promise<OfficialLink[]> {
  const query = new URLSearchParams({ include: 'streamer', 'page[limit]': '20' });
  const document = await kitsuGet(`/anime/${kitsuId}/streaming-links?${query.toString()}`);
  const rows = asResources(document?.data);

  const streamerNames = new Map<string, string>();
  for (const resource of document?.included ?? []) {
    if (resource.type !== 'streamers') continue;
    const name = text(resource.attributes?.siteName);
    if (name) streamerNames.set(resource.id, name);
  }

  const links: OfficialLink[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const rawUrl = text(row.attributes?.url);
    if (!rawUrl) continue;
    const url = normalizeStreamingUrl(rawUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const streamer = firstRef(row.relationships?.streamer?.data);
    const provider = (streamer?.id ? streamerNames.get(streamer.id) : undefined) || providerFromHost(url);
    links.push({
      provider,
      url,
      language: describeTracks(row.attributes),
      kind: 'streaming',
    });
  }
  return links;
}

/** AniList anime id → Kitsu streaming links. Returns [] when anything is missing. */
export async function getKitsuStreamingLinksForAnilist(
  anilistId: number | string,
  knownKitsuId?: string | null,
): Promise<OfficialLink[]> {
  const kitsuId = knownKitsuId && /^\d+$/.test(knownKitsuId)
    ? knownKitsuId
    : await findKitsuIdByAnilistId(anilistId);
  if (!kitsuId) return [];
  return getKitsuStreamingLinks(kitsuId);
}

/** Resolve a Kitsu anime id to its AniList anime id through Kitsu mappings. */
export async function findAnilistIdByKitsuId(kitsuId: string | number): Promise<number | null> {
  const id = String(kitsuId).trim().replace(/^kitsu-/i, '');
  if (!/^\d+$/.test(id)) return null;
  return memoizeKitsu(`kitsu->anilist:${id}`, async () => {
    const query = new URLSearchParams({
      'filter[externalSite]': 'anilist/anime',
      include: 'item',
      'page[limit]': '20',
    });
    const document = await kitsuGet(`/anime/${id}/mappings?${query.toString()}`);
    for (const mapping of asResources(document?.data)) {
      const externalId = text(mapping.attributes?.externalId);
      if (externalId && /^\d+$/.test(externalId)) return Number(externalId);
    }
    // Fallback: some mappings shapes differ; scan included/data defensively.
    for (const mapping of asResources(document?.data)) {
      const site = String(mapping.attributes?.externalSite ?? '').toLowerCase();
      const externalId = text(mapping.attributes?.externalId);
      if (site.includes('anilist') && externalId && /^\d+$/.test(externalId)) return Number(externalId);
    }
    return null;
  });
}

function providerKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function linkKeys(link: OfficialLink): string[] {
  const keys = [`provider:${providerKey(link.provider)}`];
  const normalized = normalizeStreamingUrl(link.url);
  if (normalized) keys.push(`url:${normalized.toLowerCase()}`);
  return keys;
}

/**
 * Append Kitsu streaming links to an existing list. A link is skipped when
 * AniList already records the same service (any region/language variant) or the
 * same page URL, so the "Where to watch" list never shows duplicates.
 */
export function mergeOfficialLinks(existing: OfficialLink[], extra: OfficialLink[]): OfficialLink[] {
  // Existing links are kept exactly as provided (AniList can legitimately list
  // the same service twice, e.g. a YouTube channel and a playlist).
  const merged = [...existing];
  const seen = new Set(existing.flatMap(linkKeys));
  for (const link of extra) {
    const keys = linkKeys(link);
    if (keys.some((key) => seen.has(key))) continue;
    for (const key of keys) seen.add(key);
    merged.push(link);
  }
  return merged;
}

/**
 * Enrich an anime detail with Kitsu's official streaming links. Best-effort:
 * any Kitsu failure returns the detail untouched, and nothing is ever added
 * when the title has no exact AniList → Kitsu mapping.
 */
export async function enrichWithKitsuStreamingLinks(
  detail: ContentDetail,
  knownKitsuId?: string | null,
): Promise<ContentDetail> {
  if (detail.source !== 'anilist' || !/^\d+$/.test(detail.id)) return detail;
  let extra: OfficialLink[];
  try {
    extra = await getKitsuStreamingLinksForAnilist(detail.id, knownKitsuId);
  } catch {
    return detail;
  }
  if (!extra.length) return detail;
  const officialLinks = mergeOfficialLinks(detail.officialLinks, extra);
  return officialLinks.length === detail.officialLinks.length ? detail : { ...detail, officialLinks };
}

// ─────────────────────────────────────────────────────────────────────────────
// Kitsu as a primary anime catalogue
// ─────────────────────────────────────────────────────────────────────────────

/** Catalogue links use `kitsu-<id>`; a bare number stays an AniList id for old links. */
export function kitsuIdFromSlug(value: string): string | null {
  const match = /^kitsu-(\d{1,12})$/i.exec(value.trim());
  return match ? match[1] : null;
}

export function kitsuIdToSlug(id: string | number): string {
  return `kitsu-${String(id).replace(/^kitsu-/i, '')}`;
}

function normalizeKitsuId(value: string): string | null {
  const cleaned = value.trim().replace(/^kitsu-/i, '');
  return /^\d{1,12}$/.test(cleaned) ? cleaned : null;
}

const KITSU_SORTS: Record<string, string> = {
  TRENDING_DESC: 'popularityRank',
  POPULARITY_DESC: 'popularityRank',
  SCORE_DESC: 'ratingRank',
  START_DATE_DESC: '-startDate',
  UPDATED_AT_DESC: '-updatedAt',
};

/** Map AKARI's AniList-style sort names onto Kitsu's `sort` values. */
export function kitsuSort(value?: string): string {
  return KITSU_SORTS[value ?? ''] ?? 'popularityRank';
}

const KITSU_SUBTYPES: Record<string, string> = {
  TV: 'tv',
  TV_SHORT: 'tv',
  MOVIE: 'movie',
  OVA: 'ova',
  ONA: 'ona',
  SPECIAL: 'special',
  MUSIC: 'music',
};

function categorySlug(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function humanizeStatus(status?: string | null): string | null {
  if (!status) return null;
  const map: Record<string, string> = {
    current: 'Airing',
    finished: 'Finished',
    upcoming: 'Upcoming',
    tba: 'Upcoming',
    unreleased: 'Upcoming',
  };
  return map[status] ?? text(status)?.replace(/^./, (c) => c.toUpperCase()) ?? null;
}

function humanizeFormat(subtype?: string | null): string | null {
  if (!subtype) return null;
  const map: Record<string, string> = {
    tv: 'TV series',
    movie: 'Anime film',
    special: 'Special',
    ova: 'OVA',
    ona: 'ONA',
    music: 'Music video',
  };
  return map[subtype] ?? text(subtype) ?? null;
}

function kitsuImage(value: unknown, size: string): string | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = (value as Record<string, unknown>)[size];
  return typeof candidate === 'string' && isHttpUrl(candidate) ? candidate : null;
}

function kitsuYear(value: unknown): number | null {
  const year = Number(String(value ?? '').slice(0, 4));
  return Number.isInteger(year) && year >= 1900 && year <= new Date().getFullYear() + 3 ? year : null;
}

function kitsuSeason(startDate: unknown): { season: string | null; seasonYear: number | null } {
  const raw = text(startDate);
  if (!raw) return { season: null, seasonYear: null };
  const month = Number(raw.slice(5, 7));
  const season = month >= 1 && month <= 3 ? 'Winter' : month <= 6 ? 'Spring' : month <= 9 ? 'Summer' : month <= 12 ? 'Fall' : null;
  return { season, seasonYear: kitsuYear(raw) };
}

interface KitsuTitles {
  title: string;
  nativeTitle: string | null;
  altTitles: string[];
}

function kitsuTitles(attributes: Record<string, unknown>): KitsuTitles {
  const raw = attributes.titles;
  const titles: Record<string, unknown> = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const value = text(titles[key]);
      if (value) return value;
    }
    return null;
  };
  const canonical = text(attributes.canonicalTitle);
  const title = pick('en', 'en_us', 'ja_jp', 'en_jp') ?? canonical ?? 'Untitled';
  const nativeTitle = pick('ja_jp', 'en_jp');
  const altTitles = uniq(
    [pick('en', 'en_us', 'ja_jp', 'en_jp'), canonical].filter((value): value is string => Boolean(value) && value !== title && value !== nativeTitle),
  );
  return { title, nativeTitle: nativeTitle && nativeTitle !== title ? nativeTitle : null, altTitles };
}

function genresFor(resource: JsonApiResource, index: Map<string, JsonApiResource>): string[] {
  return uniq(
    linkedResources(resource, 'categories', index, 'categories')
      .map((category) => text(category.attributes?.title))
      .filter((value): value is string => Boolean(value)),
  );
}

function mapKitsuSummary(resource: JsonApiResource, index: Map<string, JsonApiResource> = new Map()): ContentSummary {
  const attributes = resource.attributes ?? {};
  const { title, nativeTitle, altTitles } = kitsuTitles(attributes);
  const poster = kitsuImage(attributes.posterImage, 'large') ?? kitsuImage(attributes.posterImage, 'medium');
  return {
    id: kitsuIdToSlug(resource.id),
    kind: 'anime',
    source: 'kitsu',
    title,
    nativeTitle,
    altTitles,
    synopsis: stripHtml(text(attributes.synopsis) ?? ''),
    poster,
    backdrop: kitsuImage(attributes.coverImage, 'large') ?? poster,
    year: kitsuYear(attributes.startDate),
    releaseDate: text(attributes.startDate),
    status: humanizeStatus(text(attributes.status)),
    score: numeric(attributes.averageRating),
    genres: genresFor(resource, index),
    format: humanizeFormat(text(attributes.subtype)),
    episodes: numeric(attributes.episodeCount),
    duration: numeric(attributes.episodeLength),
    playable: false,
    providerLabel: 'Kitsu',
    ageRating: attributes.nsfw === true || text(attributes.ageRating) === 'R' ? '18+' : null,
  };
}

function airingFrom(resource: JsonApiResource, summary: ContentSummary): AiringEpisode | null {
  const nextRelease = text(resource.attributes?.nextRelease);
  if (!nextRelease) return null;
  const timestamp = Date.parse(nextRelease);
  if (!Number.isFinite(timestamp)) return null;
  return {
    episode: (summary.episodes ?? 0) + 1,
    airingAt: Math.floor(timestamp / 1000),
    media: summary,
  };
}

async function fetchAnimeSet(query: URLSearchParams): Promise<{ resources: JsonApiResource[]; index: Map<string, JsonApiResource> }> {
  const document = await kitsuRequest(`/anime?${query.toString()}`);
  return { resources: asResources(document.data), index: includedIndex(document) };
}

export interface KitsuBrowseParams {
  page?: number;
  perPage?: number;
  search?: string;
  genre?: string;
  year?: number;
  format?: string;
  sort?: string;
}

export interface KitsuBrowseResult {
  items: ContentSummary[];
  total: number;
  page: number;
  lastPage: number;
  hasNextPage: boolean;
}

export async function browseKitsuAnime(params: KitsuBrowseParams = {}): Promise<KitsuBrowseResult> {
  const page = Math.max(1, Math.min(100, Math.floor(params.page ?? 1)));
  const perPage = Math.min(30, Math.max(1, Math.floor(params.perPage ?? 24)));
  const offset = (page - 1) * perPage;
  // Kitsu refuses page[limit] above 20, so split larger pages into chunks.
  const chunkLimit = (start: number) => Math.min(20, perPage - start);
  const queryFor = (start: number): URLSearchParams => {
    const query = new URLSearchParams({
      'page[limit]': String(chunkLimit(start)),
      'page[offset]': String(offset + start),
      sort: kitsuSort(params.sort),
      include: 'categories',
    });
    if (params.search?.trim()) query.set('filter[text]', params.search.trim().slice(0, 100));
    if (params.genre?.trim()) query.set('filter[categories]', categorySlug(params.genre));
    if (params.year) query.set('filter[year]', String(params.year));
    const subtype = KITSU_SUBTYPES[params.format ?? ''];
    if (subtype) query.set('filter[subtype]', subtype);
    return query;
  };

  const chunks = await Promise.all(
    Array.from({ length: Math.ceil(perPage / 20) }, (_, index) => kitsuRequest(`/anime?${queryFor(index * 20).toString()}`)),
  );
  const resources: JsonApiResource[] = [];
  const index = new Map<string, JsonApiResource>();
  let total = 0;
  for (const chunk of chunks) {
    resources.push(...asResources(chunk.data));
    for (const [key, value] of includedIndex(chunk)) index.set(key, value);
    total = Math.max(total, chunk.meta?.count ?? 0);
  }
  const items = resources
    .filter((resource) => (resource.attributes?.nsfw ?? false) !== true && resource.attributes?.subtype !== 'music')
    .map((resource) => mapKitsuSummary(resource, index));
  if (!total) total = items.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  return { items, total, page, lastPage, hasNextPage: page < lastPage };
}

export interface KitsuHomeData {
  trending: ContentSummary[];
  popular: ContentSummary[];
  updated: ContentSummary[];
  latestEpisodes: AiringEpisode[];
  animeFilms: ContentSummary[];
}

function homeQuery(perPage: number, sort: string, extra: Record<string, string> = {}): URLSearchParams {
  const query = new URLSearchParams({ 'page[limit]': String(perPage), sort, include: 'categories' });
  for (const [key, value] of Object.entries(extra)) query.set(key, value);
  return query;
}

export async function getKitsuHome(perPage = 14): Promise<KitsuHomeData> {
  const [trending, popular, updated, films] = await Promise.all([
    fetchAnimeSet(homeQuery(perPage, 'popularityRank')),
    fetchAnimeSet(homeQuery(perPage, 'ratingRank')),
    fetchAnimeSet(homeQuery(perPage, '-updatedAt')),
    fetchAnimeSet(homeQuery(12, 'popularityRank', { 'filter[subtype]': 'movie' })),
  ]);

  const map = (set: { resources: JsonApiResource[]; index: Map<string, JsonApiResource> }) =>
    set.resources
      .filter((resource) => (resource.attributes?.nsfw ?? false) !== true && resource.attributes?.subtype !== 'music')
      .map((resource) => mapKitsuSummary(resource, set.index));

  const trendingItems = map(trending);
  const popularItems = map(popular);
  const allUpdated = map(updated);
  const updatedItems = allUpdated.filter((item) => item.status === 'Airing').slice(0, perPage);
  const latestEpisodes: AiringEpisode[] = [];
  const seen = new Set<string>();
  for (const resource of updated.resources) {
    const summary = allUpdated.find((item) => item.id === kitsuIdToSlug(resource.id));
    if (!summary || summary.status !== 'Airing' || seen.has(summary.id)) continue;
    const airing = airingFrom(resource, summary);
    if (!airing) continue;
    seen.add(summary.id);
    latestEpisodes.push(airing);
  }

  return {
    trending: trendingItems,
    popular: popularItems,
    updated: updatedItems.length ? updatedItems : allUpdated.slice(0, perPage),
    latestEpisodes: latestEpisodes.slice(0, 12),
    animeFilms: map(films),
  };
}

export async function searchKitsuAnime(query: string, limit = 8): Promise<ContentSummary[]> {
  if (!query.trim()) return [];
  const result = await browseKitsuAnime({ search: query, perPage: limit, sort: 'POPULARITY_DESC' });
  return result.items;
}

const RELATION_LABELS: Record<string, string> = {
  sequel: 'Sequel',
  prequel: 'Prequel',
  summary: 'Summary',
  side_story: 'Side story',
  spinoff: 'Spin-off',
  alternative_version: 'Alternative',
  adaptation: 'Adaptation',
  character: 'Shared characters',
  other: 'Related',
  parent_story: 'Parent story',
};

function mapKitsuEpisodes(resources: JsonApiResource[]): Episode[] {
  const episodes: Episode[] = [];
  for (const resource of resources) {
    const attributes = resource.attributes ?? {};
    const number = numeric(attributes.number);
    if (!number || number <= 0) continue;
    const titles = attributes.titles;
    const titleMap = titles && typeof titles === 'object' ? (titles as Record<string, unknown>) : {};
    const title = text(titleMap.en) ?? text(attributes.canonicalTitle) ?? `Episode ${number}`;
    const thumbnail = kitsuImage(attributes.thumbnail, 'original');
    episodes.push({
      number,
      title,
      airDate: text(attributes.airdate),
      thumbnail,
      officialUrl: null,
      provider: null,
    });
  }
  return episodes.sort((a, b) => a.number - b.number).slice(0, 5000);
}

/**
 * Kitsu caps episode pages at 20. Only the first `cap` episodes (default 60 =
 * 3 pages) are fetched for server-side enrichment: guide titles/thumbnails for
 * the first page come from here, and the client lazily loads later ranges.
 */
async function fetchKitsuEpisodes(id: string, cap = KITSU_EPISODE_ENRICH_CAP): Promise<JsonApiResource[]> {
  const pageUrl = (offset: number) =>
    `/anime/${id}/episodes?${new URLSearchParams({ 'page[limit]': '20', 'page[offset]': String(offset), sort: 'number' }).toString()}`;
  const fetchPage = (offset: number) =>
    memoizeKitsu(`episodes:${id}:${offset}`, () => kitsuRequest(pageUrl(offset)));

  const first = await fetchPage(0);
  const resources = asResources(first.data);
  if (resources.length === 0 || resources.length < 20) return resources;

  const reportedTotal = typeof first.meta?.count === 'number' ? first.meta.count : null;
  const hardCap = Math.max(20, Math.min(cap, 5000));
  const pageCount = typeof reportedTotal === 'number'
    ? Math.min(Math.ceil(hardCap / 20), Math.ceil(Math.min(reportedTotal, hardCap) / 20))
    : Math.ceil(hardCap / 20);

  const offsets: number[] = [];
  for (let offset = 20; offsets.length < pageCount - 1; offset += 20) offsets.push(offset);

  // Episodes pages are independent: fetch them in parallel, in small batches.
  for (let i = 0; i < offsets.length; i += 6) {
    const batch = offsets.slice(i, i + 6);
    const results = await Promise.allSettled(batch.map((offset) => fetchPage(offset)));
    for (const result of results) {
      if (result.status !== 'fulfilled') continue;
      resources.push(...asResources(result.value.data));
    }
  }

  // Deduplicate by episode resource id / number just in case of overlaps.
  const seen = new Set<string>();
  const unique: JsonApiResource[] = [];
  for (const resource of resources) {
    const key = String(resource.id ?? `${numeric(resource.attributes?.number) ?? ''}`);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(resource);
  }
  return unique;
}

/** Fetch a full Kitsu anime detail, including episodes and official watch links. */
export async function getKitsuAnimeDetail(value: string): Promise<ContentDetail | null> {
  const id = normalizeKitsuId(value);
  if (!id) return null;

  let document: JsonApiDocument;
  try {
    document = await kitsuRequest(
      `/anime/${id}?${new URLSearchParams({ include: 'categories,streamingLinks,mediaRelationships.destination' }).toString()}`,
    );
  } catch (error) {
    if (error instanceof CatalogError && error.status === 404) return null;
    throw error;
  }

  const resource = asResources(document.data)[0];
  if (!resource || resource.attributes?.nsfw === true) return null;
  const index = includedIndex(document);
  const summary = mapKitsuSummary(resource, index);
  const attributes = resource.attributes ?? {};

  const [streamLinksResult, episodesResult] = await Promise.allSettled([
    getKitsuStreamingLinks(id),
    fetchKitsuEpisodes(id),
  ]);

  const officialLinks: OfficialLink[] = streamLinksResult.status === 'fulfilled' ? [...streamLinksResult.value] : [];
  const slug = text(attributes.slug);
  if (slug) {
    officialLinks.push({ provider: 'Kitsu', url: `https://kitsu.io/anime/${encodeURIComponent(slug)}`, kind: 'info' });
  }

  const trailerId = text(attributes.youtubeVideoId);
  const trailer: PlaybackSource | null = trailerId && /^[A-Za-z0-9_-]{11}$/.test(trailerId)
    ? {
        id: `youtube-${trailerId}`,
        provider: 'YouTube',
        label: 'Official trailer',
        kind: 'youtube',
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(trailerId)}`,
        quality: 'Trailer',
        official: true,
        attribution: 'Official trailer via YouTube',
      }
    : null;

  const related: RelatedItem[] = [];
  const seenRelated = new Set<string>([summary.id]);
  for (const relationship of linkedResources(resource, 'mediaRelationships', index, 'mediaRelationships')) {
    const target = firstRef(relationship.relationships?.destination?.data);
    if (!target || target.type !== 'anime' || seenRelated.has(target.id)) continue;
    const destination = index.get(`anime:${target.id}`);
    if (!destination || destination.attributes?.nsfw === true) continue;
    seenRelated.add(target.id);
    related.push({
      ...mapKitsuSummary(destination, index),
      relation: RELATION_LABELS[text(relationship.attributes?.role) ?? ''] ?? 'Related',
    });
  }
  const relationPriority: Record<string, number> = {
    Prequel: 0,
    Sequel: 1,
    'Parent story': 2,
    'Side story': 3,
    'Spin-off': 4,
    Alternative: 5,
    Summary: 6,
  };
  related.sort((a, b) => {
    const pa = relationPriority[a.relation ?? ''] ?? 9;
    const pb = relationPriority[b.relation ?? ''] ?? 9;
    if (pa !== pb) return pa - pb;
    return (a.year ?? 9999) - (b.year ?? 9999);
  });

  const episodes = episodesResult.status === 'fulfilled' ? mapKitsuEpisodes(episodesResult.value) : [];
  const { season, seasonYear } = kitsuSeason(text(attributes.startDate));
  const totalEpisodes = numeric(attributes.episodeCount);
  const availableEpisodeCount = totalEpisodes ?? episodes.length;

  return {
    ...summary,
    altTitles: summary.altTitles ?? [],
    trailer,
    officialLinks,
    related,
    recommendations: [],
    episodeList: episodes,
    playback: trailer ? [trailer] : [],
    studios: [],
    nextAiring: airingFrom(resource, summary),
    season,
    seasonYear,
    totalEpisodes,
    sourceMaterial: null,
    availableEpisodeCount,
    license: null,
    creator: null,
    attribution: 'Metadata and episode guide by Kitsu',
  };
}
