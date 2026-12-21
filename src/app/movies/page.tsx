import type { Metadata } from 'next';
import { CatalogExplorer, type ExplorerFilters } from '@/components/catalog/CatalogExplorer';
import { searchCatalogServer as searchCatalog } from '@/lib/catalog-server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Films',
  description: 'Watch award-winning Creative Commons films and shorts in a considered player, and discover more cinema with trailers and verified watch links.',
  alternates: { canonical: '/movies' },
};

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

export default async function MoviesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const possibleYear = Number(first(params.year));
  const year = Number.isInteger(possibleYear) && possibleYear >= 1900 && possibleYear <= new Date().getFullYear() + 3 ? possibleYear : undefined;
  const filters: ExplorerFilters = {
    q: first(params.q).slice(0, 80),
    kind: 'movie',
    genre: first(params.genre).slice(0, 40),
    year: year ? String(year) : '',
    sort: '',
    format: '',
  };

  const initial = await searchCatalog({
    query: filters.q,
    kind: 'movie',
    genre: filters.genre,
    year,
    page: 1,
    perPage: 24,
  });

  const openCatalog = !initial.items.some((item) => item.source === 'cinemeta');

  return (
    <div className="shell pb-4 pt-8 sm:pt-12">
      <header className="mb-8 grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div>
          <p className="eyebrow">The film programme</p>
          <h1 className="display-title mt-2 text-[52px] leading-[0.9] text-bone-50 sm:text-[70px]">Films</h1>
          <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-relaxed text-bone-300">
            {openCatalog
              ? 'An open-license programme of animated films and shorts from Blender Studio and the Blender Foundation. Each one streams in full from the Internet Archive, with its creator, license and attribution kept beside it.'
              : 'Feature films, official trailers and verified watch links. Open-license titles from the Internet Archive sit alongside the wider catalogue.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-bone-300 lg:justify-end">
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2">
            Source · {openCatalog ? 'Internet Archive + open seeds' : 'Cinemeta + Internet Archive'}
          </span>
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2">In-player playback · Open-license films</span>
        </div>
      </header>

      <CatalogExplorer
        mode="movie"
        basePath="/movies"
        initial={initial}
        filters={filters}
        quickLinks={[
          { label: 'Animation', genre: 'Animation' },
          { label: 'Sci-Fi', genre: 'Sci-Fi' },
          { label: 'Fantasy', genre: 'Fantasy' },
          { label: 'Comedy', genre: 'Comedy' },
          { label: 'Drama', genre: 'Drama' },
          { label: 'Family', genre: 'Family' },
        ]}
      />
    </div>
  );
}
