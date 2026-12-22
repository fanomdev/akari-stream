import { CatalogError, configureAnilistRelay } from '../../src/lib/providers/anilist';
import { isValidMovieId } from '../../src/lib/utils';
import { resolveCatalogRoute, type CatalogPlan } from './catalog-routes';
import type { Env } from './env';
import {
  checkRateLimit,
  errorResponse,
  finalizeResponse,
  isOriginAllowed,
  jsonResponse,
  preflightResponse,
  rateLimitHeaders,
} from './http';
import { handleSubtitles } from './subtitles';

const API_VERSION = '1.0.0';
const ALLOWED_METHODS = 'GET, OPTIONS';

function infoPayload(): unknown {
  return {
    service: 'akari-api',
    version: API_VERSION,
    description: 'Read-only edge catalog for AKARI. User libraries live in Supabase with row-level security.',
    endpoints: {
      health: '/v1/health',
      home: '/v1/home',
      search: '/v1/search?q=&kind=all|anime|movie&genre=&year=&page=1&perPage=24&sort=&format=',
      suggest: '/v1/suggest?q=',
      detail: '/v1/detail?kind=anime|movie&id=',
      movieStreams: '/v1/movie/streams?id=<IMDB id or AKARI movie id>',
      subtitles: '/v1/subtitles?src=<Internet Archive SRT or VTT URL>',
    },
    policy: [
      'Anime metadata comes from AniList, with Kitsu kept only as an outage fallback.',
      'Movie streams play from direct CiniTV, EmbedWave and BingeAPI embeds.',
      'Anime streams play from Kuhi, MegaPlay, VidPlus and AniZone embeds.',
      'Subtitles are fetched only from allow-listed archive.org download URLs.',
    ],
  };
}

function healthResponse(env: Env): Response {
  return jsonResponse({
    status: 'ok',
    service: 'akari-api',
    version: API_VERSION,
    timestamp: new Date().toISOString(),
    features: {
      movieMetadata: 'Cinemeta',
      edgeCache: env.EDGE_CACHE !== 'false',
      rateLimiter: env.RATE_LIMITER ? 'binding' : 'isolate-fallback',
      subtitleCache: env.SUBTITLE_CACHE ? 'r2' : 'disabled',
    },
  });
}

function cacheError(label: string, error: unknown): void {
  console.error(label, error instanceof Error ? error.message : String(error));
}

/**
 * Serves cacheable catalog responses through Cloudflare's Cache API. The cache
 * is consulted BEFORE the catalog loaders run, so a HIT never calls AniList,
 * Free Movie DB or Internet Archive. Cached copies are origin-neutral: CORS headers are applied
 * afterwards by finalizeResponse.
 */
async function withEdgeCache(env: Env, ctx: ExecutionContext, catalogPlan: CatalogPlan): Promise<Response> {
  let cache: Cache | null = null;
  if (env.EDGE_CACHE !== 'false') {
    try {
      cache = caches.default ?? null;
    } catch {
      cache = null;
    }
  }

  const loadWithoutStoring = async (marker: 'DISABLED' | 'BYPASS'): Promise<Response> => {
    const fresh = await catalogPlan.load();
    if (fresh.status !== 200) return fresh;
    const headers = new Headers(fresh.headers);
    headers.set('X-Akari-Cache', marker);
    return new Response(fresh.body, { status: fresh.status, statusText: fresh.statusText, headers });
  };

  if (!cache) return loadWithoutStoring('DISABLED');

  const key = new Request(catalogPlan.cacheKey, { method: 'GET' });
  try {
    const hit = await cache.match(key);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set('X-Akari-Cache', 'HIT');
      return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
    }
  } catch (error) {
    cacheError('edge_cache_match_error', error);
    return loadWithoutStoring('BYPASS');
  }

  const fresh = await catalogPlan.load();
  if (fresh.status !== 200) return fresh;

  const headers = new Headers(fresh.headers);
  headers.delete('Set-Cookie');
  headers.set('Cache-Control', `public, max-age=0, s-maxage=${catalogPlan.cacheTtlSeconds}`);
  headers.set('X-Akari-Cache', 'MISS');
  const cacheable = new Response(fresh.body, { status: fresh.status, statusText: fresh.statusText, headers });
  ctx.waitUntil(cache.put(key, cacheable.clone()).catch((error) => cacheError('edge_cache_put_error', error)));
  return cacheable;
}

function statusForError(error: unknown): number {
  if (error instanceof CatalogError) {
    if (error.status === 429) return 429;
    if (error.status === 503) return 503;
  }
  return 502;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    configureAnilistRelay(
      env.ANILIST_RELAY_URL,
      env.KUHI_RELAY ? (input, init) => env.KUHI_RELAY!.fetch(input, init) : null,
    );
    const requestId = crypto.randomUUID();
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return finalizeResponse(request, env, preflightResponse(request, env), requestId);
    }

    if (!isOriginAllowed(request, env)) {
      return finalizeResponse(request, env, errorResponse(403, 'Origin is not allowed.', { Vary: 'Origin' }), requestId);
    }

    if (request.method !== 'GET') {
      return finalizeResponse(request, env, errorResponse(405, 'Method not allowed.', { Allow: ALLOWED_METHODS }), requestId);
    }

    const isApiPath = pathname === '/v1' || pathname.startsWith('/v1/');
    let limitHeaders: Record<string, string> = {};
    if (isApiPath) {
      const rate = await checkRateLimit(request, env);
      limitHeaders = rateLimitHeaders(rate);
      if (!rate.allowed) {
        return finalizeResponse(
          request,
          env,
          errorResponse(429, 'Too many requests. Slow down for a moment and try again.', limitHeaders),
          requestId,
        );
      }
    }

    try {
      let response: Response;

      if (pathname === '/' || pathname === '/v1') {
        response = jsonResponse(infoPayload(), { cacheControl: 'public, max-age=300' });
      } else if (pathname === '/v1/health') {
        response = healthResponse(env);
      } else if (pathname === '/v1/subtitles') {
        response = await handleSubtitles(url, env, ctx);
      } else if (pathname === '/v1/movie/streams') {
        const id = (url.searchParams.get('id') ?? '').trim().slice(0, 160);
        if (!isValidMovieId(id)) {
          response = errorResponse(400, 'Provide a valid movie id (IMDB tt id or AKARI movie id).');
        } else {
          const imdbMatch = id.match(/(tt\d+)/i);
          const imdbId = imdbMatch ? imdbMatch[1].toLowerCase() : null;
          const streams = imdbId
            ? [
                { id: `bingeapi-${imdbId}`, provider: 'BingeAPI', label: 'BingeAPI', kind: 'embed' as const, url: `https://bingeapi.st/embed/movie/${imdbId}`, quality: 'Auto', official: false },
                { id: `cinitv-${imdbId}`, provider: 'CiniTV', label: 'CiniTV', kind: 'embed' as const, url: `https://api.cinitv.com/embed/movie/${imdbId}`, quality: 'Auto', official: false },
                { id: `embedwave-${imdbId}`, provider: 'EmbedWave', label: 'EmbedWave', kind: 'embed' as const, url: `https://embedwave.cc/embed/movie/${imdbId}`, quality: 'Auto', official: false },
              ]
            : [];
          response = jsonResponse(
            { id, streams, provider: 'CiniTV / EmbedWave / BingeAPI', count: streams.length },
            { cacheControl: 'public, max-age=300, s-maxage=300' },
          );
        }
      } else {
        const route = await resolveCatalogRoute(url, pathname);
        if (!route) {
          response = errorResponse(404, 'Endpoint not found.');
        } else if ('response' in route) {
          response = route.response;
        } else {
          response = await withEdgeCache(env, ctx, route.plan);
        }
      }

      return finalizeResponse(request, env, response, requestId, limitHeaders);
    } catch (error) {
      const status = statusForError(error);
      console.error(
        JSON.stringify({
          event: 'request_failed',
          requestId,
          path: pathname,
          status,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      const message =
        status === 429
          ? 'The anime catalog is rate limiting requests. Try again shortly.'
          : status === 503
            ? 'A catalog provider is temporarily unavailable. Try again shortly.'
            : 'The catalog is temporarily unavailable.';
      return finalizeResponse(request, env, errorResponse(status, message, limitHeaders), requestId);
    }
  },
} satisfies ExportedHandler<Env>;
