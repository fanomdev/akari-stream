export type ContentKind = 'anime' | 'movie';

export type ContentSource = 'anilist' | 'kitsu' | 'cinemeta' | 'archive';

export interface ContentSummary {
  id: string;
  kind: ContentKind;
  source: ContentSource;
  title: string;
  nativeTitle?: string | null;
  altTitles?: string[];
  synopsis?: string;
  poster?: string | null;
  backdrop?: string | null;
  year?: number | null;
  releaseDate?: string | null;
  status?: string | null;
  score?: number | null;
  genres: string[];
  format?: string | null;
  episodes?: number | null;
  duration?: number | null;
  playable?: boolean;
  providerLabel?: string;
  ageRating?: string | null;
}

export interface Episode {
  number: number;
  title: string;
  thumbnail?: string | null;
  airDate?: string | null;
  officialUrl?: string | null;
  provider?: string | null;
}

export interface OfficialLink {
  provider: string;
  url: string;
  language?: string | null;
  kind: 'streaming' | 'info';
}

export interface SubtitleTrack {
  src: string;
  lang: string;
  label: string;
  default?: boolean;
}

export interface PlaybackSource {
  id: string;
  provider: string;
  label: string;
  kind: 'youtube' | 'hls' | 'mp4' | 'embed';
  url: string;
  quality?: string;
  subtitles?: SubtitleTrack[];
  license?: string | null;
  licenseUrl?: string | null;
  attribution?: string | null;
  official: boolean;
}

export interface RelatedItem extends ContentSummary {
  relation?: string;
}

export interface ContentDetail extends ContentSummary {
  /** MyAnimeList id from AniList, when available (used by MAL-based embeds). */
  malId?: number | null;
  altTitles: string[];
  trailer?: PlaybackSource | null;
  officialLinks: OfficialLink[];
  related: RelatedItem[];
  recommendations: ContentSummary[];
  episodeList: Episode[];
  playback: PlaybackSource[];
  studios?: string[];
  nextAiring?: { episode: number; airingAt: number } | null;
  season?: string | null;
  seasonYear?: number | null;
  totalEpisodes?: number | null;
  /** Episode count reported by AniList (source of truth for the player/guide length). */
  anilistEpisodeCount?: number | null;
  sourceMaterial?: string | null;
  availableEpisodeCount?: number | null;
  license?: string | null;
  creator?: string | null;
  attribution?: string | null;
}

export interface AiringEpisode {
  episode: number;
  airingAt: number;
  media: ContentSummary;
}

export interface HomeData {
  hero: ContentSummary[];
  trendingAnime: ContentSummary[];
  popularAnime: ContentSummary[];
  updatedAnime: ContentSummary[];
  latestEpisodes: AiringEpisode[];
  trendingMovies: ContentSummary[];
  popularMovies: ContentSummary[];
  recentMovies: ContentSummary[];
  recommended: ContentSummary[];
  animeProviderLabel?: string;
  movieProviderLabel: string;
  warnings?: string[];
  generatedAt: string;
}

export interface SearchResult {
  items: ContentSummary[];
  total: number;
  page: number;
  hasNextPage: boolean;
  genres: string[];
  years: number[];
  query: string;
  tookMs: number;
  movieProvider: string;
}

export interface SuggestionItem {
  id: string;
  kind: ContentKind;
  title: string;
  year?: number | null;
  poster?: string | null;
  format?: string | null;
}

export interface WatchlistEntry {
  key: string;
  id: string;
  kind: ContentKind;
  title: string;
  poster?: string | null;
  year?: number | null;
  score?: number | null;
  format?: string | null;
  genres?: string[];
  addedAt: string;
}

export interface HistoryEntry {
  key: string;
  id: string;
  kind: ContentKind;
  title: string;
  poster?: string | null;
  episode?: number;
  sourceId?: string;
  sourceLabel?: string;
  position: number;
  duration: number;
  completed: boolean;
  updatedAt: string;
}

export interface ProgressEntry {
  position: number;
  duration: number;
  updatedAt: string;
  completed: boolean;
}
