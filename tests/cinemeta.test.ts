import { describe, expect, it } from 'vitest';
import { parseCinemetaId } from '../src/lib/providers/cinemeta';
import {
  getPublicDomainMeta,
  listPublicDomainImdbIds,
  publicDomainPlayback,
  publicDomainPlaybackForTitle,
  secureStreamUrl,
} from '../src/lib/providers/publicDomain';

describe('parseCinemetaId', () => {
  it('extracts an IMDb id from cm- and fmdb- prefixed ids', () => {
    expect(parseCinemetaId('cm-tt1375666')).toBe('tt1375666');
    expect(parseCinemetaId('fmdb-tt1254207')).toBe('tt1254207');
    expect(parseCinemetaId('tt0133093')).toBe('tt0133093');
  });

  it('rejects invalid ids', () => {
    expect(parseCinemetaId('cm-abc')).toBeNull();
    expect(parseCinemetaId('ia-sintel')).toBeNull();
    expect(parseCinemetaId('')).toBeNull();
  });
});

describe('public domain catalog (Stremio)', () => {
  it('exposes the Stremio entries by IMDb id and by exact title', () => {
    expect(listPublicDomainImdbIds()).toContain('tt1254207');
    expect(getPublicDomainMeta('tt1254207')?.name).toBe('Big Buck Bunny');
    expect(getPublicDomainMeta('tt0000000')).toBeNull();
    expect(publicDomainPlaybackForTitle('Big Buck Bunny')).toHaveLength(1);
    expect(publicDomainPlaybackForTitle('big buck bunny')).toHaveLength(1);
    expect(publicDomainPlaybackForTitle('Uncle Buck')).toEqual([]);
  });

  it('upgrades catalog http URLs to https for playback', () => {
    expect(secureStreamUrl('http://example.test/film.mp4')).toBe('https://example.test/film.mp4');
    expect(secureStreamUrl('https://example.test/film.mp4')).toBe('https://example.test/film.mp4');
    const [source] = publicDomainPlayback('tt1254207');
    expect(source.url.startsWith('https://')).toBe(true);
    expect(source.kind).toBe('mp4');
    expect(source.official).toBe(true);
  });
});
