import { cache } from 'react';
import { getAnimeServer, getMovieDetailServer } from './catalog-server';

/** Request-level memoisation so generateMetadata and the page share one backend call. */
export const getAnimeCached = cache(getAnimeServer);
export const getMovieCached = cache(getMovieDetailServer);
