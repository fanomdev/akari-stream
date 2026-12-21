import { describe, expect, it } from 'vitest';
import { DEFAULT_PREVIEW_IMAGE, previewImages, SITE_URL } from '@/lib/metadata';

describe('social preview metadata', () => {
  it('defaults the public origin to the production domain', () => {
    expect(SITE_URL).toBe('https://akari.devs.surf');
  });

  it('serves a 1200x630 JPEG at an absolute preview URL', () => {
    expect(DEFAULT_PREVIEW_IMAGE).toMatchObject({
      url: 'https://akari.devs.surf/og-image-v2.jpg',
      secureUrl: 'https://akari.devs.surf/og-image-v2.jpg',
      width: 1200,
      height: 630,
      type: 'image/jpeg',
    });
    expect(DEFAULT_PREVIEW_IMAGE.alt).toBeTruthy();
  });

  it('uses page artwork when present and keeps the site image as fallback', () => {
    expect(previewImages('https://media.example/backdrop.jpg', 'Show — AKARI')).toEqual([
      {
        url: 'https://media.example/backdrop.jpg',
        secureUrl: 'https://media.example/backdrop.jpg',
        alt: 'Show — AKARI',
      },
    ]);
    for (const missing of [undefined, null, '', 'data:image/png;base64,abc']) {
      expect(previewImages(missing, 'Show — AKARI')).toEqual([{ ...DEFAULT_PREVIEW_IMAGE, alt: 'Show — AKARI' }]);
    }
  });
});
