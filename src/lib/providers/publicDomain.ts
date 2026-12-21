import type { PlaybackSource } from '../types';

export interface PublicDomainStream {
  url: string;
  title: string;
  id: string;
}

export interface PublicDomainMetaEntry {
  id: string;
  imdbId: string;
  name: string;
  description: string;
  genres: string[];
  releaseInfo: string;
  runtime: string;
  poster: string;
  logo: string;
  background: string;
}

const META_ENTRIES: PublicDomainMetaEntry[] = [{"id": "tt1254207", "imdbId": "tt1254207", "name": "Big Buck Bunny", "description": "'Big' Buck wakes up in his rabbit hole, only to be pestered by three critters, Gimera, Frank and Rinky. When Gimera kills a butterfly, Buck decides on a payback Predator-style", "genres": ["Animation", "Short", "Comedy"], "releaseInfo": "2008", "runtime": "10 min", "poster": "https://live.metahub.space/poster/small/tt1254207/img", "logo": "https://live.metahub.space/logo/medium/tt1254207/img", "background": "https://live.metahub.space/background/medium/tt1254207/img"}];

const STREAMS: PublicDomainStream[] = [{"url": "http://distribution.bbb3d.renderfarming.net/video/mp4/bbb_sunflower_1080p_30fps_normal.mp4", "title": "mp4", "id": "tt1254207"}];

export function getPublicDomainMeta(imdbId: string): PublicDomainMetaEntry | null {
  return META_ENTRIES.find((entry) => entry.imdbId === imdbId) ?? null;
}

export function getPublicDomainStreams(imdbId: string): PublicDomainStream[] {
  return STREAMS.filter((stream) => stream.id === imdbId);
}

export function listPublicDomainImdbIds(): string[] {
  return [...new Set(STREAMS.map((stream) => stream.id))];
}

export function findPublicDomainMetaByTitle(title: string): PublicDomainMetaEntry | null {
  const needle = title.trim().toLowerCase();
  if (!needle) return null;
  return META_ENTRIES.find((entry) => entry.name.trim().toLowerCase() === needle) ?? null;
}

/** Playback for a film found by title, e.g. a Free Movie DB result. */
export function publicDomainPlaybackForTitle(title: string): PlaybackSource[] {
  const meta = findPublicDomainMetaByTitle(title);
  return meta ? publicDomainPlayback(meta.imdbId) : [];
}

/**
 * The Stremio catalog lists plain http URLs. Upgrading to https keeps playback
 * working when AKARI itself is served over https (mixed content is blocked).
 * Every host in the catalog answers on https today; if one ever does not, the
 * player surfaces the failure instead of silently switching sources.
 */
export function secureStreamUrl(url: string): string {
  return url.replace(/^http:\/\//i, 'https://');
}

export function publicDomainPlayback(imdbId: string): PlaybackSource[] {
  return getPublicDomainStreams(imdbId).map((stream) => {
    const url = secureStreamUrl(stream.url);
    return {
      id: `stremio-${stream.id}`,
      provider: 'Stremio public domain',
      label: stream.title || 'Public domain film',
      kind: url.endsWith('.m3u8') ? 'hls' : 'mp4',
      url,
      quality: stream.title || undefined,
      license: 'Public domain',
      attribution: 'Public domain film streamed via the Stremio public-domain catalog.',
      official: true,
    };
  });
}
