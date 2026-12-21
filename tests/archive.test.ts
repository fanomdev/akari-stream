import { describe, expect, it } from 'vitest';
import { archiveFileUrl, qualityLabelFromHeight } from '../src/lib/providers/archive';

describe('Archive.org quality labels', () => {
  it('rounds measured heights down to a standard tier so a source is never overstated', () => {
    expect(qualityLabelFromHeight(240)).toBe('240p');
    expect(qualityLabelFromHeight(360)).toBe('360p');
    expect(qualityLabelFromHeight(536)).toBe('480p');
    expect(qualityLabelFromHeight(720)).toBe('720p');
    expect(qualityLabelFromHeight(804)).toBe('720p');
    expect(qualityLabelFromHeight(872)).toBe('720p');
    expect(qualityLabelFromHeight(1080)).toBe('1080p');
    expect(qualityLabelFromHeight(1608)).toBe('1440p');
    expect(qualityLabelFromHeight(2160)).toBe('2160p');
  });

  it('keeps small or non-numeric heights honest', () => {
    expect(qualityLabelFromHeight(144)).toBe('144p');
    expect(qualityLabelFromHeight(0)).toBeNull();
    expect(qualityLabelFromHeight(-10)).toBeNull();
    expect(qualityLabelFromHeight(Number.NaN)).toBeNull();
    expect(qualityLabelFromHeight(Number(undefined))).toBeNull();
  });
});

describe('archiveFileUrl', () => {
  it('encodes each path segment but keeps folder separators', () => {
    expect(archiveFileUrl('BigBuckBunny_124', 'Content/big_buck_bunny_720p_surround.mp4')).toBe(
      'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4',
    );
    expect(archiveFileUrl('CosmosLaundromatFirstCycle', 'Cosmos Laundromat - First Cycle (1080p).mp4')).toBe(
      'https://archive.org/download/CosmosLaundromatFirstCycle/Cosmos%20Laundromat%20-%20First%20Cycle%20(1080p).mp4',
    );
  });
});
