import type { ContentKind, ContentSummary } from './types';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function contentKey(kind: ContentKind, id: string): string {
  return `${kind}:${id}`;
}

export function progressKey(item: { kind: ContentKind; id: string }, episode = 1, sourceId = 'default'): string {
  return `${item.kind}:${encodeURIComponent(item.id)}:e${episode}:${encodeURIComponent(sourceId)}`;
}

export function parseProgressKey(key: string): { kind: ContentKind; id: string; episode: number; sourceId: string } | null {
  const parts = key.split(':');
  if (parts.length !== 4) return null;
  const [kind, rawId, rawEpisode, rawSource] = parts;
  if (kind !== 'anime' && kind !== 'movie') return null;
  if (!/^e\d+$/.test(rawEpisode)) return null;
  const episode = Number(rawEpisode.slice(1));
  if (!Number.isInteger(episode) || episode < 0) return null;
  try {
    const id = decodeURIComponent(rawId);
    const sourceId = decodeURIComponent(rawSource) || 'default';
    if (!id) return null;
    return { kind, id, episode, sourceId };
  } catch {
    return null;
  }
}

export function formatRuntime(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
}

export function relativeTime(timestampSeconds: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - timestampSeconds);
  const days = Math.floor(diff / 86400);
  if (days >= 1) return `${days}d ago`;
  const hours = Math.floor(diff / 3600);
  if (hours >= 1) return `${hours}h ago`;
  const mins = Math.floor(diff / 60);
  return mins < 1 ? 'just now' : `${mins}m ago`;
}

export function stripHtml(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&hellip;/g, '…')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function truncate(text: string, length: number): string {
  if (text.length <= length) return text;
  return `${text.slice(0, length - 1).trimEnd()}…`;
}

export function scoreLabel(score?: number | null): string | null {
  if (score == null || score <= 0) return null;
  if (score > 10) return (score / 10).toFixed(1);
  return score.toFixed(1);
}

export function titleFor(item: Pick<ContentSummary, 'title' | 'nativeTitle'>): string {
  return item.title || item.nativeTitle || 'Untitled';
}

export function safeNextPath(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(trimmed)) return fallback;
  return trimmed;
}

export function isHttpUrl(value?: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function youtubeVideoId(input: string): string | null {
  try {
    const url = new URL(input);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      const parts = url.pathname.split('/').filter(Boolean);
      candidate = parts.length === 1 ? parts[0] : null;
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (url.pathname === '/watch') candidate = url.searchParams.get('v');
      else {
        const parts = url.pathname.split('/').filter(Boolean);
        if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') candidate = parts[1] ?? null;
      }
    }
    return candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

/** Anime ids are either a Kitsu slug (`kitsu-7442`) or a legacy AniList number. */
export function isValidAnimeId(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^(kitsu-)?\d{1,12}$/.test(value);
}

/** Movie ids: Internet Archive items (`ia-…`) or Cinemeta/IMDb entries (`cm-tt…`). */
export function isValidMovieId(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^(ia|cm|fmdb)-[A-Za-z0-9._-]{1,140}$/.test(value);
}

export function parseKind(value: string | null | undefined): ContentKind | null {
  return value === 'anime' || value === 'movie' ? value : null;
}

export function pageHref(base: string, params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '' && value !== 1 && value !== '1') search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${base}?${qs}` : base;
}

export function uniq<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

export function sortByScore(items: ContentSummary[]): ContentSummary[] {
  return [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}
