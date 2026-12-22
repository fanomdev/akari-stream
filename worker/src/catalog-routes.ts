import {
  CATALOG_SORTS,
  getAnime,
  getHomeData,
  getMovieDetail,
  searchCatalog,
  suggestCatalog,
} from '../../src/lib/catalog';
import { ANIME_FORMATS } from '../../src/lib/providers/anilist';
import { isValidMovieId } from '../../src/lib/utils';
import type { ContentKind } from '../../src/lib/types';
import { isValidAnimeId } from '../../src/lib/utils';
import { jsonResponse, errorResponse } from './http';

/**
 * A cacheable catalog response that has not been computed yet. The Worker checks
 * the edge cache with `cacheKey` before invoking `load`, so cache hits do not
 * call any upstream provider.
 */
export interface CatalogPlan {
  cacheKey: string;
  cacheTtlSeconds: number;
  load: () => Promise<Response>;
}

export type CatalogResolution = { response: Response } | { plan: CatalogPlan };

function parseKind(value: string | null): ContentKind | null {
  return value === 'anime' || value === 'movie' ? value : null;
}

function clampInt(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function canonicalUrl(
  requestUrl: URL,
  pathname: string,
  values: Record<string, string | number | undefined | null>,
  defaults: Record<string, string | number> = {},
): string {
  const key = new URL(pathname, requestUrl.origin);
  // Bump when catalog payload shape/limits change to avoid stale edge cache.
  key.searchParams.set('_v', '7');
  for (const name of Object.keys(values).sort()) {
    const value = values[name];
    if (value === undefined || value === null || value === '') continue;
    if (defaults[name] === value) continue;
    key.searchParams.set(name, String(value));
  }
  return key.toString();
}

function plan(
  requestUrl: URL,
  pathname: string,
  ttl: number,
  values: Record<string, string | number | undefined>,
  load: () => Promise<unknown>,
  defaults?: Record<string, string | number>,
): CatalogResolution {
  return {
    plan: {
      cacheKey: canonicalUrl(requestUrl, pathname, values, defaults),
      cacheTtlSeconds: ttl,
      load: async () => jsonResponse(await load()),
    },
  };
}

export async function resolveCatalogRoute(requestUrl: URL, pathname: string): Promise<CatalogResolution | null> {
  if (pathname === '/v1/home') {
    return plan(requestUrl, pathname, 300, {}, () => getHomeData());
  }

  if (pathname === '/v1/search') {
    const params = requestUrl.searchParams;
    const query = (params.get('q') ?? '').trim().slice(0, 100);
    const kindParam = params.get('kind');
    const kind: ContentKind | 'all' = kindParam === 'all' ? 'all' : parseKind(kindParam) ?? 'all';
    const genre = (params.get('genre') ?? '').trim().slice(0, 40);
    const rawYear = params.get('year');
    const parsedYear = rawYear && rawYear.trim() !== '' ? Number(rawYear) : undefined;
    const year = parsedYear && Number.isInteger(parsedYear) && parsedYear >= 1900 && parsedYear <= new Date().getFullYear() + 3 ? parsedYear : undefined;
    const page = clampInt(params.get('page'), 1, 1, 100);
    const perPage = clampInt(params.get('perPage'), 24, 1, 30);
    const rawSort = params.get('sort') ?? '';
    const sort = (CATALOG_SORTS as readonly string[]).includes(rawSort) ? rawSort : undefined;
    const rawFormat = params.get('format') ?? '';
    const format = (ANIME_FORMATS as readonly string[]).includes(rawFormat) ? rawFormat : undefined;

    return plan(
      requestUrl,
      pathname,
      60,
      { q: query.toLowerCase(), kind, genre: genre.toLowerCase(), year, page, perPage, sort, format },
      () => searchCatalog({ query, kind, genre, year, page, perPage, sort, format }),
      { kind: 'all', page: 1, perPage: 24 },
    );
  }

  if (pathname === '/v1/suggest') {
    const query = (requestUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
    if (query.length < 2) {
      return { response: jsonResponse({ items: [] }) };
    }
    return plan(requestUrl, pathname, 60, { q: query.toLowerCase() }, async () => ({ items: await suggestCatalog(query) }));
  }

  if (pathname === '/v1/detail') {
    const kind = parseKind(requestUrl.searchParams.get('kind'));
    const id = (requestUrl.searchParams.get('id') ?? '').trim().slice(0, 160);
    if (!kind || !id) {
      return { response: errorResponse(400, 'Provide a valid kind (anime or movie) and id.') };
    }

    let loadDetail: () => Promise<Awaited<ReturnType<typeof getAnime>>>;
    if (kind === 'anime') {
      if (!isValidAnimeId(id)) return { response: errorResponse(400, 'Anime id must be numeric or a kitsu-<id> slug.') };
      loadDetail = () => getAnime(id);
    } else if (isValidMovieId(id)) {
      loadDetail = () => getMovieDetail(id);
    } else {
      return { response: errorResponse(400, 'Movie id is not recognised.') };
    }

    return {
      plan: {
        cacheKey: canonicalUrl(requestUrl, pathname, { kind, id }),
        cacheTtlSeconds: 1800,
        load: async () => {
          const detail = await loadDetail();
          // A missing title returns 404, which the edge cache never stores.
          return detail ? jsonResponse(detail) : errorResponse(404, 'Title not found.');
        },
      },
    };
  }

  return null;
}
