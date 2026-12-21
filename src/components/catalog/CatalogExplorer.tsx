'use client';

import { LoaderCircle, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { MovieCard } from '@/components/content/MovieCard';
import { PosterCard } from '@/components/content/PosterCard';
import { EmptyState, InlineNotice } from '@/components/content/States';
import type { ContentKind, SearchResult } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface ExplorerFilters {
  q: string;
  kind: ContentKind | 'all';
  genre: string;
  year: string;
  sort: string;
  format: string;
}

interface CatalogExplorerProps {
  mode: 'anime' | 'movie' | 'search';
  basePath: string;
  initial: SearchResult;
  filters: ExplorerFilters;
  quickLinks?: Array<{ label: string; genre: string }>;
}

const KIND_OPTIONS: Array<{ value: ContentKind | 'all'; label: string }> = [
  { value: 'all', label: 'Everything' },
  { value: 'anime', label: 'Anime' },
  { value: 'movie', label: 'Films' },
];

const SORT_OPTIONS = [
  { value: 'TRENDING_DESC', label: 'Trending now' },
  { value: 'POPULARITY_DESC', label: 'Most popular' },
  { value: 'SCORE_DESC', label: 'Highest rated' },
  { value: 'START_DATE_DESC', label: 'Newest releases' },
  { value: 'UPDATED_AT_DESC', label: 'Recently updated' },
];

const FORMAT_OPTIONS = [
  { value: 'TV', label: 'TV series' },
  { value: 'MOVIE', label: 'Anime films' },
  { value: 'OVA', label: 'OVA' },
  { value: 'ONA', label: 'ONA' },
  { value: 'SPECIAL', label: 'Specials' },
];

function buildUrl(basePath: string, filters: ExplorerFilters, kindLocked: boolean): string {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q) params.set('q', q);
  if (!kindLocked && filters.kind !== 'all') params.set('kind', filters.kind);
  if (filters.genre) params.set('genre', filters.genre);
  if (filters.year) params.set('year', filters.year);
  if (filters.sort && filters.sort !== 'TRENDING_DESC') params.set('sort', filters.sort);
  if (filters.format) params.set('format', filters.format);
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function mergeUnique(previous: SearchResult['items'], next: SearchResult['items']): SearchResult['items'] {
  const seen = new Set(previous.map((item) => `${item.kind}:${item.id}`));
  const merged = [...previous];
  for (const item of next) {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

export function CatalogExplorer({ mode, basePath, initial, filters, quickLinks }: CatalogExplorerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [items, setItems] = useState(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(initial.page);
  const [hasNext, setHasNext] = useState(initial.hasNextPage);
  const [queryInput, setQueryInput] = useState(filters.q);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const kindLocked = mode !== 'search';
  const filterKey = `${filters.q}|${filters.kind}|${filters.genre}|${filters.year}|${filters.sort}|${filters.format}`;

  // A new server response arrives whenever the URL filters change.
  useEffect(() => {
    setItems(initial.items);
    setTotal(initial.total);
    setPage(initial.page);
    setHasNext(initial.hasNextPage);
    setLoadError(null);
    setLoadMoreError(null);
  }, [initial, filterKey]);

  useEffect(() => {
    setQueryInput(filters.q);
  }, [filters.q]);

  const navigate = (next: ExplorerFilters) => {
    setLoadError(null);
    startTransition(() => {
      router.replace(buildUrl(basePath, next, kindLocked), { scroll: false });
    });
  };

  // Debounced query → URL. Avoids a navigation when the text already matches.
  useEffect(() => {
    const cleaned = queryInput.trim();
    if (cleaned === filters.q) return;
    if (mode !== 'search' && !cleaned) return;
    const timer = window.setTimeout(() => {
      navigate({ ...filters, q: cleaned });
    }, mode === 'search' ? 380 : 420);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput]);

  const applyFilter = (patch: Partial<ExplorerFilters>) => {
    navigate({ ...filters, ...patch });
  };

  function clearFilters() {
    setQueryInput('');
    navigate({
      q: '',
      kind: kindLocked ? filters.kind : 'all',
      genre: '',
      year: '',
      sort: 'TRENDING_DESC',
      format: '',
    });
  }

  const activeFilterCount = useMemo(
    () => [filters.genre, filters.year, filters.sort !== 'TRENDING_DESC' ? filters.sort : '', filters.format].filter(Boolean).length,
    [filters],
  );

  async function loadMore() {
    if (loadingMore || !hasNext) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    const params = new URLSearchParams();
    const q = filters.q.trim();
    if (q) params.set('q', q);
    if (mode === 'search') params.set('kind', filters.kind);
    else params.set('kind', mode);
    if (filters.genre) params.set('genre', filters.genre);
    if (filters.year) params.set('year', filters.year);
    if (filters.sort) params.set('sort', filters.sort);
    if (filters.format) params.set('format', filters.format);
    params.set('page', String(page + 1));
    params.set('perPage', '24');

    try {
      const response = await fetch(`/api/search?${params.toString()}`, { headers: { Accept: 'application/json' } });
      const payload = (await response.json()) as SearchResult & { error?: string };
      if (!response.ok) throw new Error(payload.error || 'More titles could not be loaded.');
      setItems((previous) => mergeUnique(previous, payload.items ?? []));
      setPage(payload.page ?? page + 1);
      setHasNext(Boolean(payload.hasNextPage));
      setTotal(payload.total ?? total);
    } catch (error) {
      setLoadMoreError((error as Error).message || 'More titles could not be loaded.');
    } finally {
      setLoadingMore(false);
    }
  }

  const showEmpty = !isPending && items.length === 0 && !loadError;

  return (
    <div>
      <div className="panel relative z-10 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search titles</span>
            <Search size={18} strokeWidth={1.5} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-bone-400" aria-hidden />
            <input
              type="search"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder={mode === 'search' ? 'Search anime, series and films…' : mode === 'anime' ? 'Search anime by title…' : 'Search films by title…'}
              className="field pl-11 pr-10"
              autoComplete="off"
              spellCheck={false}
              aria-label="Search titles"
            />
            {queryInput ? (
              <button
                type="button"
                onClick={() => setQueryInput('')}
                aria-label="Clear search text"
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-bone-400 transition-colors hover:bg-bone-50/[0.06] hover:text-bone-100"
              >
                <X size={16} strokeWidth={1.5} aria-hidden />
              </button>
            ) : null}
          </label>

          {mode === 'search' ? (
            <div className="flex items-center gap-1 rounded-xl border border-bone-50/10 bg-ink-950/60 p-1" role="group" aria-label="Content type">
              {KIND_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filters.kind === option.value}
                  onClick={() => applyFilter({ kind: option.value })}
                  className={cn(
                    'h-10 flex-1 rounded-lg px-3.5 text-sm font-medium transition-colors lg:flex-none',
                    filters.kind === option.value ? 'bg-bone-50 text-ink-950' : 'text-bone-300 hover:bg-bone-50/[0.06] hover:text-bone-50',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-3 flex flex-col gap-3 border-t border-bone-50/[0.07] pt-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <SlidersHorizontal size={15} strokeWidth={1.5} className="hidden shrink-0 text-bone-400 sm:block" aria-hidden />

            <label className="min-w-[132px] flex-1 sm:flex-none">
              <span className="sr-only">Genre</span>
              <select
                className="field !min-h-[40px] !w-full !py-0 !text-[13px] sm:!w-[150px]"
                value={filters.genre}
                onChange={(event) => applyFilter({ genre: event.target.value })}
              >
                <option value="">All genres</option>
                {initial.genres.map((genre, genreIndex) => (
                  <option key={`${genreIndex}-${genre}`} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-[112px] flex-1 sm:flex-none">
              <span className="sr-only">Year</span>
              <select
                className="field !min-h-[40px] !w-full !py-0 !text-[13px] sm:!w-[128px]"
                value={filters.year}
                onChange={(event) => applyFilter({ year: event.target.value })}
              >
                <option value="">Any year</option>
                {initial.years.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </select>
            </label>

            {mode !== 'movie' ? (
              <>
                <label className="min-w-[150px] flex-1 sm:flex-none">
                  <span className="sr-only">Sort by</span>
                  <select
                    className="field !min-h-[40px] !w-full !py-0 !text-[13px] sm:!w-[178px]"
                    value={filters.sort || 'TRENDING_DESC'}
                    onChange={(event) => applyFilter({ sort: event.target.value })}
                  >
                    {SORT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-[128px] flex-1 sm:flex-none">
                  <span className="sr-only">Format</span>
                  <select
                    className="field !min-h-[40px] !w-full !py-0 !text-[13px] sm:!w-[144px]"
                    value={filters.format}
                    onChange={(event) => applyFilter({ format: event.target.value })}
                  >
                    <option value="">All formats</option>
                    {FORMAT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
          </div>

          {activeFilterCount > 0 || filters.q ? (
            <button type="button" onClick={clearFilters} className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-lg px-2.5 text-[13px] font-medium text-bone-300 transition-colors hover:bg-bone-50/[0.06] hover:text-bone-50 sm:self-auto">
              <RotateCcw size={14} strokeWidth={1.5} aria-hidden />
              Reset filters
            </button>
          ) : null}
        </div>

        {quickLinks && quickLinks.length > 0 ? (
          <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5 pt-1">
            <span className="shrink-0 text-xs text-bone-500">Explore</span>
            {quickLinks.map((link) => (
              <button
                key={link.genre}
                type="button"
                className="chip !min-h-[32px] !px-3 !text-xs"
                aria-pressed={filters.genre === link.genre}
                onClick={() => applyFilter({ genre: filters.genre === link.genre ? '' : link.genre, format: '' })}
              >
                {link.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-7 flex min-h-6 items-center justify-between gap-3" aria-live="polite">
        <p className="text-sm text-bone-400">
          {isPending ? (
            <span className="inline-flex items-center gap-2 text-bone-300">
              <LoaderCircle size={14} className="animate-spin" aria-hidden />
              Updating results…
            </span>
          ) : filters.q ? (
            <>
              <span className="font-semibold text-bone-100">{total.toLocaleString()}</span> result{total === 1 ? '' : 's'} for{' '}
              <span className="text-bone-100">“{filters.q}”</span>
            </>
          ) : (
            <>
              <span className="font-semibold text-bone-100">{total.toLocaleString()}</span> title{total === 1 ? '' : 's'} in view
            </>
          )}
        </p>
        {initial.movieProvider && (mode === 'movie' || (mode === 'search' && filters.kind !== 'anime')) ? (
          <p className="hidden truncate text-xs text-bone-500 sm:block">Films: {initial.movieProvider}</p>
        ) : null}
      </div>

      <div ref={resultsRef} className={cn('mt-5 transition-opacity duration-200', isPending && 'pointer-events-none opacity-45')} aria-busy={isPending}>
        {loadError ? (
          <div className="mb-5">
            <InlineNotice tone="warning">{loadError}</InlineNotice>
          </div>
        ) : null}

        {showEmpty ? (
          <EmptyState
            title={filters.q ? 'No titles matched that search.' : 'Nothing here yet.'}
            description={
              filters.q
                ? 'Try a shorter title, another spelling, or loosen the genre and year filters.'
                : 'No titles fit these filters. Reset them to see the full catalogue.'
            }
            actionHref={basePath}
            actionLabel="Start over"
            icon={<Search size={20} strokeWidth={1.5} aria-hidden />}
          />
        ) : (
          <div
            className={cn(
              'grid gap-x-4 gap-y-7 sm:gap-x-5',
              mode === 'movie'
                ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6',
            )}
          >
            {items.map((item) =>
              item.kind === 'movie' && mode !== 'anime' ? (
                <MovieCard key={`${item.kind}:${item.id}`} item={item} fluid />
              ) : (
                <PosterCard key={`${item.kind}:${item.id}`} item={item} fluid />
              ),
            )}
          </div>
        )}
      </div>

      {loadMoreError ? (
        <div className="mt-6">
          <InlineNotice tone="warning">{loadMoreError}</InlineNotice>
        </div>
      ) : null}

      {hasNext && items.length > 0 ? (
        <div className="mt-10 flex flex-col items-center gap-2">
          <button type="button" onClick={loadMore} disabled={loadingMore || isPending} className="btn btn-secondary min-w-[180px]">
            {loadingMore ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : null}
            {loadingMore ? 'Loading more…' : 'Load more titles'}
          </button>
          <p className="text-xs text-bone-500">
            Showing {items.length.toLocaleString()} of {total.toLocaleString()}
          </p>
        </div>
      ) : null}
    </div>
  );
}
