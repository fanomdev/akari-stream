import type { NextConfig } from 'next';

// Hashed JS/CSS/font chunks are the bulk of Vercel Fast Data Transfer on every
// cold page view. Production builds are uploaded to the akari-kuhi Cloudflare
// Worker as static assets, so browsers fetch them from Cloudflare (unmetered)
// and Vercel only serves HTML/RSC/API responses. Local dev keeps same-origin
// asset URLs. Override with NEXT_ASSET_PREFIX if the Worker origin changes.
const STATIC_ASSET_PREFIX =
  process.env.NEXT_ASSET_PREFIX?.trim().replace(/\/+$/, '') ||
  (process.env.VERCEL_ENV === 'production' ? 'https://akari-kuhi.fanomdev.workers.dev' : '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(STATIC_ASSET_PREFIX ? { assetPrefix: STATIC_ASSET_PREFIX } : {}),
  // Expose only a boolean to the browser — never the Supabase URL or key.
  // The client talks to same-origin /sb/* which src/middleware.ts proxies.
  env: {
    SUPABASE_ENABLED:
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ? '1' : '',
  },
  images: {
    // Serve posters/backdrops/thumbnails straight from their public CDNs
    // (AniList, Kitsu, TVDB, etc.). Vercel's /_next/image optimizer was the
    // top route by request count and every optimized image is billed as
    // Vercel Fast Data Transfer; bypassing it moves that traffic off Vercel.
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 's4.anilist.co', pathname: '/file/anilistcdn/**' },
      { protocol: 'https', hostname: 'media.kitsu.app', pathname: '/**' },
      { protocol: 'https', hostname: 'media.kitsu.io', pathname: '/**' },
      { protocol: 'https', hostname: 'img1.ak.crunchyroll.com' },
      { protocol: 'https', hostname: 'images.justwatch.com', pathname: '/**' },
      { protocol: 'https', hostname: 'live.metahub.space', pathname: '/**' },
      { protocol: 'https', hostname: 'images.metahub.space', pathname: '/**' },
      { protocol: 'https', hostname: 'episodes.metahub.space', pathname: '/**' },
      { protocol: 'https', hostname: 'archive.org', pathname: '/services/img/**' },
      { protocol: 'https', hostname: 'archive.org', pathname: '/download/**' },
      { protocol: 'https', hostname: 'i.ytimg.com', pathname: '/vi/**' },
      // Episode screenshots returned by Kuhi's episode metadata (TVDB art,
      // sometimes wrapped by Kuhi's image proxy).
      { protocol: 'https', hostname: 'serveproxy.com', pathname: '/**' },
      { protocol: 'https', hostname: 'artworks.thetvdb.com', pathname: '/**' },
    ],
  },
  async rewrites() {
    // Local development only: forward these proxy paths to a local Kuhi.
    // In production Kuhi is remote (`akari-kuhi` Cloudflare worker) and the
    // browser fetches video directly from Cloudflare, so no video bytes pass
    // through Vercel at all.
    const base = (process.env.KUHI_API_URL?.trim() || 'http://127.0.0.1:9797').replace(/\/+$/, '');
    let local = true;
    try {
      const host = new URL(base).hostname;
      local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
      local = false;
    }
    if (!local) return [];
    return [
      { source: '/kuhi/proxy_m3u8', destination: `${base}/proxy_m3u8` },
      { source: '/kuhi/proxy_segment', destination: `${base}/proxy_segment` },
      { source: '/proxy_m3u8', destination: `${base}/proxy_m3u8` },
      { source: '/proxy_segment', destination: `${base}/proxy_segment` },
    ];
  },
  async headers() {
    return [
      {
        source: '/og-image-v2.jpg',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
