import type { PlaybackSource } from '../types';

export interface TorrentioStream {
  name?: string;
  title?: string;
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  behaviorHints?: {
    bingeGroup?: string;
    filename?: string;
    videoSize?: number;
  };
  sources?: string[];
}

interface TorrentioResponse {
  streams?: TorrentioStream[];
}

const DEFAULT_TORRENTIO_BASE = 'https://torrentio.strem.fun';

/**
 * Resolve the Torrentio addon base URL.
 * - Server: TORRENTIO_URL (or NEXT_PUBLIC_TORRENTIO_URL) can point to a
 *   configured addon, e.g. https://torrentio.strem.fun/providers=...|realdebrid=...
 * - Client bundle: NEXT_PUBLIC_TORRENTIO_URL.
 * The value may be a bare origin or a full configured addon path; we strip a
 * trailing "/manifest.json" or "/stream/..." if someone pastes a full URL.
 */
export function resolveTorrentioBase(): string {
  const env = (typeof process !== 'undefined' && process?.env) ? process.env : undefined;
  const raw =
    (env?.TORRENTIO_URL || env?.NEXT_PUBLIC_TORRENTIO_URL || DEFAULT_TORRENTIO_BASE);

  let value = raw.trim().replace(/\/+$/, '');
  // If a full manifest/stream URL was pasted, keep only the addon root.
  value = value.replace(/\/manifest\.json$/i, '').replace(/\/stream\/.*$/i, '');
  if (!/^https?:\/\//i.test(value)) return DEFAULT_TORRENTIO_BASE;
  return value;
}

function isHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeImdbId(id: string): string | null {
  const raw = id.trim().replace(/^cm-/, '').replace(/^tt-?/i, (m) => (m.toLowerCase().startsWith('tt') ? 'tt' : 'tt'));
  // Accept "123" or "tt123"
  const digits = raw.match(/^tt(\d+)$/i) ? raw.match(/^tt(\d+)$/i)![1] : raw.match(/^(\d+)$/) ? raw.match(/^(\d+)$/)![1] : null;
  if (!digits) {
    // maybe already tt...
    const m = id.trim().match(/^(tt\d+)$/i);
    return m ? m[1].toLowerCase() : null;
  }
  return `tt${digits}`;
}

function streamLabel(stream: TorrentioStream, index: number): string {
  const name = (stream.name || '').replace(/^Torrentio\n?/i, '').trim();
  const title = (stream.title || '').split('\n')[0]?.trim() || '';
  const label = [name, title].filter(Boolean).join(' · ');
  return label || `Torrentio stream ${index + 1}`;
}

function qualityFromStream(stream: TorrentioStream): string | undefined {
  const hay = `${stream.name || ''} ${stream.title || ''}`;
  const match = hay.match(/\b(2160p|1080p|720p|480p|4k)\b/i);
  return match ? match[1].toUpperCase().replace('4K', '2160p') : undefined;
}

function buildMagnet(infoHash: string, name?: string): string {
  const encoded = encodeURIComponent(name || infoHash);
  return `magnet:?xt=urn:btih:${infoHash}&dn=${encoded}`;
}

function webtorEmbedUrl(magnet: string): string {
  return `https://webtor.io/embed?magnet=${encodeURIComponent(magnet)}`;
}

/**
 * Fetch movie streams from a Stremio-compatible Torrentio addon.
 * Returns browser-playable sources (direct URLs or Webtor embeds for magnets).
 */
export async function getTorrentioMovieStreams(
  movieId: string,
  options?: { limit?: number; baseUrl?: string },
): Promise<PlaybackSource[]> {
  const imdbId = normalizeImdbId(movieId);
  if (!imdbId) return [];

  const rawBase = options?.baseUrl?.trim().replace(/\/+$/, '') || resolveTorrentioBase();
  const base = /^https?:\/\//i.test(rawBase) ? rawBase : resolveTorrentioBase();
  const url = `${base}/stream/movie/${encodeURIComponent(imdbId)}.json`;
  const limit = Math.max(1, Math.min(options?.limit ?? 12, 25));

  let payload: TorrentioResponse;
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return [];
    payload = (await response.json()) as TorrentioResponse;
  } catch {
    return [];
  }

  const streams = Array.isArray(payload.streams) ? payload.streams : [];
  const sources: PlaybackSource[] = [];
  const seen = new Set<string>();

  for (const stream of streams) {
    if (sources.length >= limit) break;

    // 1) Direct/debrid URL -> playable directly (or as embed if not a media file).
    if (isHttpUrl(stream.url)) {
      const key = stream.url;
      if (seen.has(key)) continue;
      seen.add(key);
      const lower = stream.url.toLowerCase();
      // Debrid-configured Torrentio URLs are direct HTTPS streams; prefer native playback.
      const kind: PlaybackSource['kind'] =
        lower.includes('.m3u8') ? 'hls'
        : lower.includes('webtor.io') ? 'embed'
        : 'mp4';
      sources.push({
        id: `torrentio-url-${sources.length}`,
        provider: 'Torrentio',
        label: streamLabel(stream, sources.length),
        kind,
        url: stream.url,
        quality: qualityFromStream(stream),
        official: false,
      });
      continue;
    }

    // 2) Infohash -> magnet. Playable in-browser via Webtor embed; also keep magnet.
    if (stream.infoHash) {
      const infoHash = stream.infoHash.trim();
      if (!/^[a-fA-F0-9]{40}$/.test(infoHash)) continue;
      if (seen.has(infoHash.toLowerCase())) continue;
      seen.add(infoHash.toLowerCase());
      const magnet = buildMagnet(infoHash, stream.behaviorHints?.filename || stream.title);
      sources.push({
        id: `torrentio-${infoHash.toLowerCase()}`,
        provider: 'Torrentio',
        label: streamLabel(stream, sources.length),
        kind: 'embed',
        url: webtorEmbedUrl(magnet),
        quality: qualityFromStream(stream),
        official: false,
        attribution: `Torrentio / Stremio · infohash ${infoHash.toLowerCase().slice(0, 8)}…`,
      });
    }
  }

  return sources;
}

export function isValidImdbId(id: string): boolean {
  return /^tt\d+$/.test(id.trim());
}
