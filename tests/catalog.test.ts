import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentDetail, ContentSummary } from '../src/lib/types';

const mocks = vi.hoisted(() => ({
  ANIME_GENRES: ['Action', 'Drama', 'Sci-Fi'],
  ANIME_FORMATS: ['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'],
  browseAnime: vi.fn(),
  getAnimeDetail: vi.fn(),
  enrichWithKitsuStreamingLinks: vi.fn(),
  browseKitsuAnime: vi.fn(),
  getKitsuHome: vi.fn(),
  getKitsuAnimeDetail: vi.fn(),
  searchKitsuAnime: vi.fn(),
  kitsuIdFromSlug: vi.fn(),
  getHomeAnime: vi.fn(),
  searchAnime: vi.fn(),
  getOpenFilmDetail: vi.fn(),
  getOpenFilmHome: vi.fn(),
  listOpenFilms: vi.fn(),
  getOpenFilmSeed: vi.fn(),
  getCinemetaMovieDetail: vi.fn(),
  searchCinemetaMovies: vi.fn(),
  browseCinemetaMovies: vi.fn(),
}));

vi.mock('../src/lib/providers/anilist', () => ({
  ANIME_GENRES: mocks.ANIME_GENRES,
  ANIME_FORMATS: mocks.ANIME_FORMATS,
  browseAnime: mocks.browseAnime,
  getAnimeDetail: mocks.getAnimeDetail,
  getHomeAnime: mocks.getHomeAnime,
  searchAnime: mocks.searchAnime,
}));

vi.mock('../src/lib/providers/kitsu', () => ({
  enrichWithKitsuStreamingLinks: mocks.enrichWithKitsuStreamingLinks,
  browseKitsuAnime: mocks.browseKitsuAnime,
  getKitsuHome: mocks.getKitsuHome,
  getKitsuAnimeDetail: mocks.getKitsuAnimeDetail,
  searchKitsuAnime: mocks.searchKitsuAnime,
  kitsuIdFromSlug: mocks.kitsuIdFromSlug,
}));

vi.mock('../src/lib/providers/archive', () => ({
  getOpenFilmDetail: mocks.getOpenFilmDetail,
  getOpenFilmHome: mocks.getOpenFilmHome,
  listOpenFilms: mocks.listOpenFilms,
  getOpenFilmSeed: mocks.getOpenFilmSeed,
}));

vi.mock('../src/lib/providers/cinemeta', () => ({
  getCinemetaMovieDetail: mocks.getCinemetaMovieDetail,
  searchCinemetaMovies: mocks.searchCinemetaMovies,
  browseCinemetaMovies: mocks.browseCinemetaMovies,
}));

import {
  animeIdFromSlug,
  getAnime,
  getHomeData,
  getMovieBrowse,
  getMovieDetail,
  searchCatalog,
  suggestCatalog,
} from '../src/lib/catalog';

function anime(id: string, overrides: Partial<ContentSummary> = {}): ContentSummary {
  return {
    id,
    kind: 'anime',
    source: 'anilist',
    title: `Anime ${id}`,
    synopsis: `Synopsis for anime ${id}`,
    poster: `https://example.test/anime-${id}.jpg`,
    backdrop: `https://example.test/anime-${id}-wide.jpg`,
    year: 2024,
    score: 80,
    genres: ['Action'],
    format: 'TV',
    ...overrides,
  };
}

function movie(id: string, overrides: Partial<ContentSummary> = {}): ContentSummary {
  return {
    id,
    kind: 'movie',
    source: 'archive',
    title: `Movie ${id}`,
    synopsis: `Synopsis for movie ${id}`,
    poster: `https://example.test/movie-${id}.jpg`,
    backdrop: `https://example.test/movie-${id}-wide.jpg`,
    year: 2010,
    score: null,
    genres: ['Fantasy'],
    format: 'Feature Film',
    playable: true,
    ...overrides,
  };
}

const emptyHomeAnime = { trending: [], popular: [], updated: [], latestEpisodes: [], animeFilms: [] };
const emptyMovieHome = { trending: [], popular: [], recent: [] };

function resetDefaults() {
  mocks.browseAnime.mockResolvedValue({ items: [anime('1'), anime('2')], total: 2, page: 1, lastPage: 1, hasNextPage: false });
  mocks.getAnimeDetail.mockImplementation(async (id: number) =>
    id > 0 ? ({ ...anime(String(id)), altTitles: [], officialLinks: [], related: [], recommendations: [], episodeList: [], playback: [] } as ContentDetail) : null,
  );
  mocks.enrichWithKitsuStreamingLinks.mockImplementation(async (detail: ContentDetail) => detail);
  // Kitsu is primary; delegate to the AniList fixtures so the existing
  // catalogue assertions still describe the same data.
  mocks.browseKitsuAnime.mockImplementation(async (params: Parameters<typeof mocks.browseAnime>[0]) => mocks.browseAnime(params));
  mocks.getKitsuHome.mockImplementation(async () => mocks.getHomeAnime());
  mocks.searchKitsuAnime.mockImplementation(async (query: string, limit: number) => mocks.searchAnime(query, limit));
  mocks.getKitsuAnimeDetail.mockResolvedValue(null);
  mocks.kitsuIdFromSlug.mockReturnValue(null);
  mocks.getHomeAnime.mockResolvedValue({
    trending: [anime('1'), anime('2'), anime('3'), anime('4'), anime('5')],
    popular: [anime('1'), anime('6'), anime('7')],
    updated: [anime('8'), anime('6')],
    latestEpisodes: [{ episode: 5, airingAt: 1, media: anime('9') }],
    animeFilms: [anime('10', { format: 'MOVIE' }), anime('7')],
  });
  mocks.searchAnime.mockResolvedValue([]);
  mocks.getOpenFilmDetail.mockResolvedValue(null);
  mocks.getOpenFilmHome.mockResolvedValue({
    trending: [movie('ia-a'), movie('ia-b')],
    popular: [movie('ia-b'), movie('ia-c')],
    recent: [movie('ia-d')],
  });
  mocks.listOpenFilms.mockResolvedValue([
    movie('ia-a', { title: 'Sintel', genres: ['Fantasy', 'Animation'], year: 2010 }),
    movie('ia-b', { title: 'Big Buck Bunny', genres: ['Comedy', 'Animation'], year: 2008 }),
    movie('ia-c', { title: 'Cosmos Laundromat', genres: ['Fantasy', 'Drama'], year: 2015 }),
    movie('ia-d', { title: 'Tears of Steel', genres: ['Sci-Fi'], year: 2012 }),
  ]);
  mocks.getOpenFilmSeed.mockReturnValue(null);
  mocks.getCinemetaMovieDetail.mockResolvedValue(null);
  mocks.searchCinemetaMovies.mockResolvedValue([]);
  mocks.browseCinemetaMovies.mockResolvedValue([]);
}

beforeEach(() => {
  vi.resetAllMocks();
  resetDefaults();
});

describe('searchCatalog', () => {
  it('searches anime only for kind=anime and forwards validated filters', async () => {
    const result = await searchCatalog({
      query: '  frieren  ',
      kind: 'anime',
      genre: 'Fantasy',
      year: 2024,
      page: 2,
      perPage: 12,
      sort: 'SCORE_DESC',
      format: 'TV',
    });

    expect(mocks.browseAnime).toHaveBeenCalledWith({
      search: 'frieren',
      genre: 'Fantasy',
      year: 2024,
      page: 2,
      perPage: 12,
      sort: 'SCORE_DESC',
      format: 'TV',
    });
    expect(mocks.listOpenFilms).not.toHaveBeenCalled();
    expect(mocks.searchCinemetaMovies).not.toHaveBeenCalled();
    expect(result.items.map((item) => item.id)).toEqual(['1', '2']);
    expect(result.total).toBe(2);
    expect(result.genres).toEqual(['Action', 'Drama', 'Sci-Fi']);
    expect(result.movieProvider).toBe('Cinemeta + Internet Archive + Torrentio (Stremio)');
  });

  it('falls back to the default sort and drops out-of-range years and unknown sort/format values', async () => {
    await searchCatalog({ kind: 'anime', year: 1800, sort: 'DROP TABLE', format: 'HENTAI' });
    expect(mocks.browseAnime).toHaveBeenCalledWith(
      expect.objectContaining({ year: undefined, sort: 'TRENDING_DESC', format: undefined, page: 1, perPage: 24 }),
    );

    await searchCatalog({ query: 'naruto', kind: 'anime' });
    expect(mocks.browseAnime).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'POPULARITY_DESC', search: 'naruto' }));
  });

  it('filters and paginates the open film catalog for kind=movie', async () => {
    const fantasy = await searchCatalog({ kind: 'movie', genre: 'Fantasy' });
    expect(fantasy.items.map((item) => item.title)).toEqual(['Sintel', 'Cosmos Laundromat']);
    expect(fantasy.total).toBe(2);
    expect(fantasy.movieProvider).toBe('Cinemeta + Internet Archive + Torrentio (Stremio)');

    const byYear = await searchCatalog({ kind: 'movie', year: 2008 });
    expect(byYear.items.map((item) => item.title)).toEqual(['Big Buck Bunny']);

    const byQuery = await searchCatalog({ kind: 'movie', query: 'sintel' });
    expect(byQuery.items.map((item) => item.title)).toEqual(['Sintel']);

    const paged = await searchCatalog({ kind: 'movie', page: 2, perPage: 3 });
    expect(paged.items.map((item) => item.title)).toEqual(['Tears of Steel']);
    expect(paged.total).toBe(4);
    expect(paged.hasNextPage).toBe(false);

    const firstPage = await searchCatalog({ kind: 'movie', page: 1, perPage: 3 });
    expect(firstPage.hasNextPage).toBe(true);
    expect(mocks.browseAnime).not.toHaveBeenCalled();
  });

  it('merges Cinemeta results with open films and applies local genre/year filters', async () => {
    mocks.searchCinemetaMovies.mockResolvedValue([
      movie('cm-tt1', { source: 'cinemeta', title: 'Dune', genres: ['Sci-Fi'], year: 2021 }),
      movie('cm-tt2', { source: 'cinemeta', title: 'Dune Part Two', genres: ['Sci-Fi'], year: 2024 }),
      movie('cm-tt3', { source: 'cinemeta', title: 'Other', genres: ['Comedy'], year: 2024 }),
    ]);

    const result = await searchCatalog({ kind: 'movie', query: 'dune', genre: 'Sci-Fi', year: 2024 });
    expect(mocks.searchCinemetaMovies).toHaveBeenCalledWith('dune', 24);
    expect(result.items.map((item) => item.title)).toEqual(['Dune Part Two']);
    expect(result.total).toBe(1);
    expect(result.years).toEqual([2024]);
    expect(result.movieProvider).toBe('Cinemeta + Internet Archive + Torrentio (Stremio)');
  });

  it('keeps open films searchable when a Cinemeta query fails', async () => {
    mocks.searchCinemetaMovies.mockRejectedValue(new Error('FM-DB down'));

    const result = await searchCatalog({ kind: 'movie', query: 'big buck' });
    expect(result.items.map((item) => item.title)).toEqual(['Big Buck Bunny']);
    expect(result.total).toBe(1);
  });

  it('drops a Cinemeta duplicate of an open film', async () => {
    mocks.searchCinemetaMovies.mockResolvedValue([movie('cm-tt5', { source: 'cinemeta', title: 'sintel' })]);

    const result = await searchCatalog({ kind: 'movie', query: 'sintel' });
    expect(result.items.map((item) => item.title)).toEqual(['Sintel']);
    expect(result.total).toBe(1);
  });

  it('interleaves anime and movies for kind=all without duplicates', async () => {
    const result = await searchCatalog({ kind: 'all', page: 1, perPage: 24 });
    expect(mocks.browseAnime).toHaveBeenCalled();
    expect(mocks.listOpenFilms).toHaveBeenCalled();
    // Page 1 of "all" is balanced: up to 16 anime and 8 movies, never repeated.
    expect(result.items.filter((item) => item.kind === 'anime')).toHaveLength(2);
    expect(result.items.filter((item) => item.kind === 'movie')).toHaveLength(4);
    expect(new Set(result.items.map((item) => `${item.kind}:${item.id}`)).size).toBe(6);
    expect(result.items[0].kind).toBe('anime');
    expect(result.items[1].kind).toBe('movie');
    expect(result.total).toBe(6);
  });

  it('keeps serving movies when AniList fails, and throws only when every provider fails', async () => {
    mocks.browseAnime.mockRejectedValue(new Error('AniList down'));
    const partial = await searchCatalog({ kind: 'all' });
    expect(partial.items.every((item) => item.kind === 'movie')).toBe(true);
    expect(partial.items.length).toBeGreaterThan(0);

    mocks.listOpenFilms.mockRejectedValue(new Error('Archive down'));
    await expect(searchCatalog({ kind: 'all' })).rejects.toThrow('Search is temporarily unavailable.');
    await expect(searchCatalog({ kind: 'movie' })).rejects.toThrow('Search is temporarily unavailable.');
  });

  it('throws instead of returning an empty result when the only requested provider fails', async () => {
    mocks.browseAnime.mockRejectedValue(new Error('AniList down'));
    await expect(searchCatalog({ kind: 'anime' })).rejects.toThrow('Search is temporarily unavailable.');

    // A failing provider for a kind that was NOT requested must not break the search.
    mocks.browseAnime.mockRejectedValue(new Error('AniList down'));
    const movies = await searchCatalog({ kind: 'movie' });
    expect(movies.items.length).toBeGreaterThan(0);

    mocks.browseAnime.mockResolvedValue({ items: [anime('1'), anime('2')], total: 2, page: 1, lastPage: 1, hasNextPage: false });
    mocks.listOpenFilms.mockRejectedValue(new Error('Archive down'));
    const animeOnly = await searchCatalog({ kind: 'anime' });
    expect(animeOnly.total).toBe(2);
  });
});

describe('getHomeData', () => {
  it('builds hero, rails and recommendations from both providers', async () => {
    const home = await getHomeData();

    expect(home.hero.map((item) => `${item.kind}:${item.id}`)).toEqual([
      'anime:1',
      'movie:ia-a',
      'anime:2',
      'anime:3',
      'movie:ia-b',
      'anime:4',
    ]);
    expect(home.trendingAnime).toHaveLength(5);
    expect(home.latestEpisodes).toHaveLength(1);
    expect(home.trendingMovies.map((item) => item.id)).toEqual(['ia-a', 'ia-b']);
    // Trending anime ids (1,2,3) are excluded from recommendations before popular/films/updated are added.
    expect(home.recommended.map((item) => item.id)).toEqual(['6', '7', '10', '8']);
    expect(home.movieProviderLabel).toBe('Internet Archive open films');
    expect(home.warnings).toEqual([]);
    expect(Number.isNaN(Date.parse(home.generatedAt))).toBe(false);
  });

  it('degrades gracefully when one provider fails', async () => {
    mocks.getHomeAnime.mockRejectedValue(new Error('AniList down'));
    const home = await getHomeData();
    expect(home.trendingAnime).toEqual([]);
    expect(home.trendingMovies.length).toBeGreaterThan(0);
    expect(home.hero.every((item) => item.kind === 'movie')).toBe(true);
    expect(home.warnings?.join(' ')).toMatch(/AniList could not be reached/);

    mocks.getHomeAnime.mockResolvedValue({ trending: [anime('1')], popular: [], updated: [], latestEpisodes: [], animeFilms: [] });
    mocks.getOpenFilmHome.mockRejectedValue(new Error('Archive down'));
    const movieDown = await getHomeData();
    expect(movieDown.trendingAnime.length).toBeGreaterThan(0);
    expect(movieDown.trendingMovies).toEqual([]);
    expect(movieDown.warnings?.join(' ')).toMatch(/Movie catalog is temporarily unavailable/);
  });

  it('throws when every provider fails or returns nothing', async () => {
    mocks.getHomeAnime.mockRejectedValue(new Error('AniList down'));
    mocks.getOpenFilmHome.mockRejectedValue(new Error('Archive down'));
    await expect(getHomeData()).rejects.toThrow('All catalog providers are unavailable.');

    mocks.getHomeAnime.mockResolvedValue(emptyHomeAnime);
    mocks.getOpenFilmHome.mockResolvedValue(emptyMovieHome);
    await expect(getHomeData()).rejects.toThrow('All catalog providers are unavailable.');
  });
});

describe('detail and browse helpers', () => {
  it('routes movie detail ids by provider', async () => {
    await getMovieDetail('cm-tt603');
    expect(mocks.getCinemetaMovieDetail).toHaveBeenCalledWith('cm-tt603');

    await getMovieDetail('ia-sintel');
    expect(mocks.getOpenFilmDetail).toHaveBeenCalledWith('ia-sintel');
  });

  it('converts anime ids to numbers', async () => {
    const detail = await getAnime('21');
    expect(mocks.getAnimeDetail).toHaveBeenCalledWith(21);
    expect(mocks.enrichWithKitsuStreamingLinks).toHaveBeenCalledWith(detail);
    expect(animeIdFromSlug('anilist-21')).toBe(21);
    expect(animeIdFromSlug('0')).toBeNull();
    expect(animeIdFromSlug('abc')).toBeNull();
  });

  it('dedupes movies across home rails for browsing', async () => {
    const browse = await getMovieBrowse();
    expect(browse.items.map((item) => item.id)).toEqual(['ia-a', 'ia-b', 'ia-c', 'ia-d']);
    expect(browse.label).toBe('Internet Archive open films');
  });
});

describe('suggestCatalog', () => {
  it('returns nothing for queries shorter than two characters', async () => {
    expect(await suggestCatalog('a')).toEqual([]);
    expect(await suggestCatalog('  ')).toEqual([]);
    expect(mocks.searchAnime).not.toHaveBeenCalled();
    expect(mocks.listOpenFilms).not.toHaveBeenCalled();
  });

  it('combines anime and open-film matches, trimmed and capped at 8', async () => {
    mocks.searchAnime.mockResolvedValue(Array.from({ length: 6 }, (_, index) => anime(`s${index}`, { year: 2020, format: 'TV' })));
    const suggestions = await suggestCatalog('  sintel  ');
    expect(mocks.searchAnime).toHaveBeenCalledWith('sintel', 6);
    // Six anime matches plus the one open film matching "sintel".
    expect(suggestions).toHaveLength(7);
    expect(suggestions[0]).toEqual({ id: 's0', kind: 'anime', title: 'Anime s0', year: 2020, poster: 'https://example.test/anime-s0.jpg', format: 'TV' });
    expect(suggestions[6]).toMatchObject({ title: 'Sintel', kind: 'movie' });
  });

  it('caps merged suggestions at eight', async () => {
    mocks.searchAnime.mockResolvedValue(Array.from({ length: 6 }, (_, index) => anime(`s${index}`)));
    mocks.listOpenFilms.mockResolvedValue(
      Array.from({ length: 5 }, (_, index) => movie(`ia-s${index}`, { title: `Sintel ${index}` })),
    );
    const suggestions = await suggestCatalog('sintel');
    expect(suggestions).toHaveLength(8);
    expect(suggestions.filter((item) => item.kind === 'movie')).toHaveLength(2);
  });

  it('uses Cinemeta suggestions and tolerates one provider failing', async () => {
    mocks.searchCinemetaMovies.mockResolvedValue([movie('cm-tt9', { source: 'cinemeta', title: 'Dune' })]);
    mocks.searchAnime.mockRejectedValue(new Error('AniList down'));
    const suggestions = await suggestCatalog('dune');
    expect(suggestions.map((item) => item.title)).toEqual(['Dune']);
  });
});
