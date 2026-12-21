import { OPEN_FILM_SEEDS, type OpenFilmSeed } from '../../content/open-films';
import type { ContentDetail, ContentSummary, PlaybackSource, SubtitleTrack } from '../types';
import { stripHtml, uniq } from '../utils';

const ARCHIVE_METADATA = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD = 'https://archive.org/download';
const ARCHIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const ARCHIVE_MISS_TTL_MS = 30 * 1000;

interface ArchiveFile {
  name: string;
  size?: string;
  length?: string;
  format?: string;
  width?: string | number;
  height?: string | number;
}

interface ArchiveItem {
  metadata?: {
    title?: string;
    description?: string | string[];
    year?: string;
    licenseurl?: string;
    creator?: string | string[];
    runtime?: string;
  };
  files?: ArchiveFile[];
  is_dark?: boolean;
}

function encodeArchivePath(path: string): string {
  return path
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

export function archiveFileUrl(archiveId: string, file: string): string {
  return `${ARCHIVE_DOWNLOAD}/${encodeURIComponent(archiveId)}/${encodeArchivePath(file)}`;
}

interface ArchiveCacheEntry {
  expiresAt: number;
  promise: Promise<ArchiveItem | null>;
}

// Runtime-agnostic, short-lived item cache. It dedupes concurrent lookups in both
// the Next.js server and the Cloudflare Worker isolate, and doubles as a fallback
// when Archive.org is slow to respond.
const archiveItemCache = new Map<string, ArchiveCacheEntry>();

async function loadArchiveItem(archiveId: string): Promise<ArchiveItem | null> {
  try {
    const response = await fetch(`${ARCHIVE_METADATA}/${encodeURIComponent(archiveId)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI/1.0 (open film catalog)' },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return null;
    const item = (await response.json()) as ArchiveItem;
    if (item.is_dark) return null;
    return item;
  } catch {
    return null;
  }
}

function fetchArchiveItem(archiveId: string): Promise<ArchiveItem | null> {
  const now = Date.now();
  const existing = archiveItemCache.get(archiveId);
  if (existing && existing.expiresAt > now) return existing.promise;

  const entry: ArchiveCacheEntry = {
    expiresAt: now + ARCHIVE_MISS_TTL_MS,
    promise: Promise.resolve(null),
  };
  entry.promise = loadArchiveItem(archiveId).then((item) => {
    entry.expiresAt = Date.now() + (item ? ARCHIVE_CACHE_TTL_MS : ARCHIVE_MISS_TTL_MS);
    return item;
  });
  archiveItemCache.set(archiveId, entry);

  if (archiveItemCache.size > 120) {
    for (const key of archiveItemCache.keys()) {
      if (archiveItemCache.size <= 80) break;
      archiveItemCache.delete(key);
    }
  }
  return entry.promise;
}

function secondsFromLength(value?: string): number | null {
  if (!value) return null;
  if (value.includes(':')) {
    const parts = value.split(':').map(Number);
    if (parts.some((part) => Number.isNaN(part))) return null;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function metadataText(value?: string | string[]): string | null {
  if (!value) return null;
  return Array.isArray(value) ? value.join(' ') : value;
}

function buildKind(seed: OpenFilmSeed): 'movie' {
  return 'movie';
}

function buildBackdrop(seed: OpenFilmSeed): string {
  if (seed.backdropFile) return archiveFileUrl(seed.archiveId, seed.backdropFile);
  if (seed.posterFile) return archiveFileUrl(seed.archiveId, seed.posterFile);
  return `https://archive.org/services/img/${encodeURIComponent(seed.archiveId)}`;
}

function buildPoster(seed: OpenFilmSeed): string {
  if (seed.posterFile) return archiveFileUrl(seed.archiveId, seed.posterFile);
  return `https://archive.org/services/img/${encodeURIComponent(seed.archiveId)}`;
}

function buildSummary(seed: OpenFilmSeed): ContentSummary {
  return {
    id: `ia-${seed.archiveId}`,
    kind: buildKind(seed),
    source: 'archive',
    title: seed.title,
    nativeTitle: null,
    altTitles: [],
    synopsis: seed.summary,
    poster: buildPoster(seed),
    backdrop: buildBackdrop(seed),
    year: seed.year,
    releaseDate: null,
    status: 'Available now',
    score: null,
    genres: seed.genres,
    format: seed.format,
    episodes: null,
    duration: seed.runtimeMinutes,
    playable: true,
    providerLabel: 'Internet Archive',
    ageRating: null,
  };
}

function buildSubtitleTracks(seed: OpenFilmSeed): SubtitleTrack[] {
  return (seed.subtitleFiles ?? []).map((subtitle, index) => ({
    src: `/api/subtitles?src=${encodeURIComponent(archiveFileUrl(seed.archiveId, subtitle.file))}`,
    lang: subtitle.lang,
    label: subtitle.label,
    default: index === 0,
  }));
}

const QUALITY_TIERS = [2160, 1440, 1080, 720, 480, 360, 240] as const;

/**
 * Archive.org filenames are unreliable ("1080p" files that are really 564×240), so whenever the
 * item metadata reports pixel height we round DOWN to the nearest standard tier. Understating is
 * safe; the seed label is only used when metadata has no dimensions.
 */
export function qualityLabelFromHeight(height: number): string | null {
  if (!Number.isFinite(height) || height <= 0) return null;
  const tier = QUALITY_TIERS.find((value) => height >= value);
  return tier ? `${tier}p` : `${Math.round(height)}p`;
}

function buildPlaybackSources(seed: OpenFilmSeed, item: ArchiveItem | null): PlaybackSource[] {
  const filesByName = new Map((item?.files ?? []).map((file) => [file.name, file]));
  const hasFileList = Boolean(item?.files?.length);
  const subtitles = buildSubtitleTracks(seed);
  const candidates = hasFileList ? seed.videoFiles.filter((video) => filesByName.has(video.file)) : seed.videoFiles;
  const chosen = candidates.length > 0 ? candidates : seed.videoFiles;

  return chosen.map((video, index) => {
    const measured = qualityLabelFromHeight(Number(filesByName.get(video.file)?.height));
    const quality = measured ?? video.quality;
    return {
      id: `ia-${seed.archiveId}-${index}`,
      provider: 'Internet Archive',
      label: video.note ? `${quality} · ${video.note}` : quality,
      kind: 'mp4',
      url: archiveFileUrl(seed.archiveId, video.file),
      quality,
      subtitles,
      license: seed.license,
      licenseUrl: seed.licenseUrl,
      attribution: `${seed.title} © ${seed.creator}, licensed under ${seed.license}. Streamed from the Internet Archive.`,
      official: true,
    };
  });
}

function runtimeFromItem(seed: OpenFilmSeed, item: ArchiveItem | null): number {
  const file = item?.files?.find((candidate) => candidate.name === seed.videoFiles[0]?.file);
  const seconds = secondsFromLength(file?.length ?? item?.metadata?.runtime);
  return seconds ? Math.max(1, Math.round(seconds / 60)) : seed.runtimeMinutes;
}

export async function listOpenFilms(): Promise<ContentSummary[]> {
  const items = await Promise.all(
    OPEN_FILM_SEEDS.map(async (seed) => {
      const item = await fetchArchiveItem(seed.archiveId);
      if (item === null) return buildSummary(seed);
      const summary = buildSummary(seed);
      summary.duration = runtimeFromItem(seed, item);
      summary.synopsis = seed.summary || stripHtml(metadataText(item.metadata?.description)) || summary.synopsis;
      return summary;
    }),
  );
  return items;
}

export async function getOpenFilmHome(): Promise<{
  trending: ContentSummary[];
  popular: ContentSummary[];
  recent: ContentSummary[];
}> {
  const all = await listOpenFilms();
  const byId = new Map(all.map((item) => [item.id, item]));
  const seedById = new Map(OPEN_FILM_SEEDS.map((seed) => [`ia-${seed.archiveId}`, seed]));
  const pick = (collection: keyof OpenFilmSeed['collections']) =>
    [...OPEN_FILM_SEEDS]
      .sort((a, b) => a.collections[collection] - b.collections[collection])
      .map((seed) => byId.get(`ia-${seed.archiveId}`))
      .filter((item): item is ContentSummary => Boolean(item));

  // Keep the helper above honest: seedById confirms every expected item exists.
  if (seedById.size !== all.length) {
    return { trending: all, popular: [...all].reverse(), recent: all };
  }
  return { trending: pick('trending'), popular: pick('popular'), recent: pick('recent') };
}

function detailFromSeed(seed: OpenFilmSeed, item: ArchiveItem | null, siblings: ContentSummary[]): ContentDetail {
  const summary = buildSummary(seed);
  summary.duration = runtimeFromItem(seed, item);
  const playback = buildPlaybackSources(seed, item);
  const altTitles = uniq([seed.title, `${seed.title} (${seed.year})`]);
  const metadataDescription = stripHtml(metadataText(item?.metadata?.description));

  return {
    ...summary,
    altTitles,
    synopsis: seed.summary || metadataDescription,
    trailer: null,
    officialLinks: [
      { provider: 'Creative Commons license', url: seed.licenseUrl, kind: 'info' },
      { provider: 'Internet Archive item', url: `https://archive.org/details/${seed.archiveId}`, kind: 'info' },
    ],
    related: siblings
      .filter((sibling) => sibling.id !== summary.id && sibling.genres.some((genre) => summary.genres.includes(genre)))
      .slice(0, 8)
      .map((sibling) => ({ ...sibling, relation: 'More like this' })),
    recommendations: siblings.filter((sibling) => sibling.id !== summary.id).slice(0, 8),
    episodeList: [],
    playback,
    studios: [seed.creator],
    nextAiring: null,
    season: null,
    seasonYear: null,
    totalEpisodes: null,
    sourceMaterial: null,
    availableEpisodeCount: null,
    license: seed.license,
    creator: seed.creator,
    attribution: `${seed.title} © ${seed.creator}. Licensed under ${seed.license}. Source: Internet Archive.`,
  };
}

export async function getOpenFilmDetail(idOrSlug: string): Promise<ContentDetail | null> {
  const normalized = idOrSlug.startsWith('ia-') ? idOrSlug.slice(3) : idOrSlug;
  const seed =
    OPEN_FILM_SEEDS.find((candidate) => candidate.archiveId === normalized) ??
    OPEN_FILM_SEEDS.find((candidate) => candidate.slug === normalized);
  if (!seed) return null;

  const [item, all] = await Promise.all([fetchArchiveItem(seed.archiveId), listOpenFilms()]);
  const siblings = all.filter((sibling) => sibling.id !== `ia-${seed.archiveId}`);
  return detailFromSeed(seed, item, siblings);
}

export function getOpenFilmSeed(idOrSlug: string): OpenFilmSeed | null {
  const normalized = idOrSlug.startsWith('ia-') ? idOrSlug.slice(3) : idOrSlug;
  return (
    OPEN_FILM_SEEDS.find((candidate) => candidate.archiveId === normalized) ??
    OPEN_FILM_SEEDS.find((candidate) => candidate.slug === normalized) ??
    null
  );
}
