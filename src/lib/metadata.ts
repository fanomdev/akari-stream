export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://akari.devs.surf').replace(/\/+$/, '');

export const SITE_NAME = 'AKARI';
export const SITE_TITLE = 'AKARI — Anime and open cinema, after dark';
export const SITE_DESCRIPTION = 'A late-night cinema for anime discovery and open-license films.';

/**
 * Shared 1200x630 baseline JPEG used by every route when a page has no artwork.
 * Both URLs are absolute on purpose: some link-preview scrapers ignore relative
 * values even when a metadataBase is present.
 */
export const DEFAULT_PREVIEW_IMAGE = {
  url: `${SITE_URL}/og-image-v2.jpg`,
  secureUrl: `${SITE_URL}/og-image-v2.jpg`,
  width: 1200,
  height: 630,
  type: 'image/jpeg',
  alt: 'A moonlit pagoda, Mount Fuji and cherry blossoms — AKARI',
};

export type PreviewImage = {
  url: string;
  secureUrl?: string;
  width?: number;
  height?: number;
  type?: string;
  alt: string;
};

/**
 * Detail and watch pages may have their own backdrop; when they do not, they
 * still keep the site preview image so the link card never loses its picture.
 */
export function previewImages(url?: string | null, alt?: string): PreviewImage[] {
  if (url && !url.startsWith('data:')) {
    const absolute = /^https?:\/\//i.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
    return [{ url: absolute, secureUrl: absolute, alt: alt || DEFAULT_PREVIEW_IMAGE.alt }];
  }
  return [{ ...DEFAULT_PREVIEW_IMAGE, alt: alt || DEFAULT_PREVIEW_IMAGE.alt }];
}
