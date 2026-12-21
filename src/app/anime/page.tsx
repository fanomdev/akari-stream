import type { Metadata } from 'next';
import { CatalogExplorer, type ExplorerFilters } from '@/components/catalog/CatalogExplorer';
import { searchCatalogServer as searchCatalog } from '@/lib/catalog-server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Anime',
  description: 'Browse trending, popular and highest-rated anime, filter by genre, year and format, and open an episode guide for every series.',
  alternates: { canonical: '/anime' },
};

const QUICK_LINKS = [
  { label: 'Action', genre: 'Action' },
  { label: 'Romance', genre: 'Romance' },
  { label: 'Fantasy', genre: 'Fantasy' },
  { label: 'Sci-Fi', genre: 'Sci-Fi' },
  { label: 'Slice of Life', genre: 'Slice of Life' },
  { label: 'Comedy', genre: 'Comedy' },
];

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value ?? '').trim();
}

export default async function AnimePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const possibleYear = Number(first(params.year));
  const year = Number.isInteger(possibleYear) && possibleYear >= 1900 && possibleYear <= new Date().getFullYear() + 3 ? possibleYear : undefined;
  const filters: ExplorerFilters = {
    q: first(params.q).slice(0, 80),
    kind: 'anime',
    genre: first(params.genre).slice(0, 40),
    year: year ? String(year) : '',
    sort: first(params.sort) || 'TRENDING_DESC',
    format: first(params.format),
  };

  const initial = await searchCatalog({
    query: filters.q,
    kind: 'anime',
    genre: filters.genre,
    year,
    sort: filters.sort,
    format: filters.format,
    page: 1,
    perPage: 24,
  });

  return (
    <div className="shell pb-4 pt-8 sm:pt-12">
      <header className="mb-8 grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div>
          <p className="eyebrow">The anime shelf</p>
          <h1 className="display-title mt-2 text-[52px] leading-[0.9] text-bone-50 sm:text-[70px]">
            Anime <span className="ml-2 align-middle font-jp text-base not-italic text-bone-500">アニメ</span>
          </h1>
          <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-relaxed text-bone-300">
            Thousands of series and films from AniList, shaped by what is airing, what is beloved, and what you feel like tonight.
            Every detail page includes an AniList episode guide, official viewing links, and an in-app player when you provide a stream source.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-bone-300 lg:justify-end">
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2">Metadata · AniList</span>
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2">Trailers · Official YouTube</span>
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2">Full episodes · Official services</span>
        </div>
      </header>

      <CatalogExplorer mode="anime" basePath="/anime" initial={initial} filters={filters} quickLinks={QUICK_LINKS} />
    </div>
  );
}
