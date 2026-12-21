import { WorkerBackendError, fetchWorkerJson, workerBackendEnabled } from './backend';
import { getAnime, getHomeData, getMovieDetail, searchCatalog, type SearchParams } from './catalog';
import type { ContentDetail, HomeData, SearchResult } from './types';

/**
 * Catalog entry points for Server Components. They use the Cloudflare Worker
 * whenever AKARI_API_URL is configured and otherwise run the shared catalog
 * implementation in-process.
 */

export async function getHomeDataServer(): Promise<HomeData> {
  if (!workerBackendEnabled()) return getHomeData();
  return fetchWorkerJson<HomeData>('/v1/home', undefined, { revalidate: 300 });
}

export async function searchCatalogServer(params: SearchParams): Promise<SearchResult> {
  if (!workerBackendEnabled()) return searchCatalog(params);
  return fetchWorkerJson<SearchResult>(
    '/v1/search',
    {
      q: params.query,
      kind: params.kind ?? 'all',
      genre: params.genre,
      year: params.year,
      page: params.page ?? 1,
      perPage: params.perPage ?? 24,
      sort: params.sort,
      format: params.format,
    },
    { revalidate: 60 },
  );
}

export async function getAnimeServer(id: string): Promise<ContentDetail | null> {
  if (!workerBackendEnabled()) return getAnime(id);
  try {
    return await fetchWorkerJson<ContentDetail>('/v1/detail', { kind: 'anime', id }, { revalidate: 300 });
  } catch (error) {
    if (error instanceof WorkerBackendError && error.status === 404) return null;
    throw error;
  }
}

export async function getMovieDetailServer(id: string): Promise<ContentDetail | null> {
  if (!workerBackendEnabled()) return getMovieDetail(id);
  try {
    return await fetchWorkerJson<ContentDetail>('/v1/detail', { kind: 'movie', id }, { revalidate: 300 });
  } catch (error) {
    if (error instanceof WorkerBackendError && error.status === 404) return null;
    throw error;
  }
}
