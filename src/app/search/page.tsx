import type { Metadata } from 'next';
import { CatalogExplorer, type ExplorerFilters } from '@/components/catalog/CatalogExplorer';
import { searchCatalogServer as searchCatalog } from '@/lib/catalog-server';
import type { ContentKind } from '@/lib/types';

export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value ?? '').trim();
}

function parseFilters(params: Params): ExplorerFilters {
  const kindValue = first(params.kind);
  const kind: ContentKind | 'all' = kindValue === 'anime' || kindValue === 'movie' ? kindValue : 'all';
  return {
    q: first(params.q).slice(0, 80),
    kind,
    genre: first(params.genre).slice(0, 40),
    year: first(params.year),
    sort: first(params.sort) || 'TRENDING_DESC',
    format: first(params.format),
  };
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<Params> }): Promise<Metadata> {
  const filters = parseFilters(await searchParams);
  return {
    title: filters.q ? `Search: ${filters.q}` : 'Search',
    description: filters.q
      ? `Anime and film results for “${filters.q}” on AKARI.`
      : 'Search the anime and film catalogue on AKARI, filter by type, genre and year, and jump back into recent searches.',
    alternates: { canonical: '/search' },
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const filters = parseFilters(params);
  const possibleYear = Number(filters.year);
  const year = Number.isInteger(possibleYear) && possibleYear >= 1900 && possibleYear <= new Date().getFullYear() + 3 ? possibleYear : undefined;
  if (!year) filters.year = '';

  const initial = await searchCatalog({
    query: filters.q,
    kind: filters.kind,
    genre: filters.genre,
    year,
    sort: filters.sort,
    format: filters.format,
    page: 1,
    perPage: 24,
  });

  return (
    <div className="shell pb-4 pt-8 sm:pt-12">
      <header className="mb-8 max-w-3xl">
        <p className="eyebrow">Find your next screening</p>
        <h1 className="display-title mt-2 text-[52px] leading-[0.9] text-bone-50 sm:text-[70px]">
          Search <span className="ml-2 align-middle font-jp text-base not-italic text-bone-500">検索</span>
        </h1>
        <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-relaxed text-bone-300">
          One search across anime series, anime films and cinema. Results update as you type; narrow them by type, genre, year, format and ranking.
          Press <kbd className="rounded border border-bone-50/[0.15] bg-ink-900 px-1.5 py-0.5 font-sans text-[11px] text-bone-300">⌘K</kbd> anywhere for quick suggestions.
        </p>
      </header>

      <CatalogExplorer
        mode="search"
        basePath="/search"
        initial={initial}
        filters={filters}
        quickLinks={[
          { label: 'Romance', genre: 'Romance' },
          { label: 'Action', genre: 'Action' },
          { label: 'Fantasy', genre: 'Fantasy' },
          { label: 'Sci-Fi', genre: 'Sci-Fi' },
          { label: 'Comedy', genre: 'Comedy' },
          { label: 'Drama', genre: 'Drama' },
        ]}
      />
    </div>
  );
}
