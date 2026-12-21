import { cn } from '@/lib/utils';

export function PosterCardSkeleton({ fluid = false }: { fluid?: boolean }) {
  return (
    <div className={cn(fluid ? 'w-full' : 'w-[148px] shrink-0 sm:w-[172px] lg:w-[188px]')} aria-hidden>
      <div className="skeleton aspect-[2/3] w-full rounded-xl" />
      <div className="skeleton mt-3 h-3.5 w-4/5 rounded" />
      <div className="skeleton mt-2 h-3 w-1/2 rounded" />
    </div>
  );
}

export function MovieCardSkeleton({ fluid = false }: { fluid?: boolean }) {
  return (
    <div className={cn(fluid ? 'w-full' : 'w-[282px] shrink-0 sm:w-[330px] lg:w-[352px]')} aria-hidden>
      <div className="skeleton aspect-video w-full rounded-xl" />
      <div className="skeleton mt-3 h-3 w-1/2 rounded" />
    </div>
  );
}

export function RailSkeleton({ variant = 'poster', count = 6 }: { variant?: 'poster' | 'movie'; count?: number }) {
  return (
    <div className="flex gap-4 overflow-hidden sm:gap-5" aria-label="Loading content" role="status">
      {Array.from({ length: count }).map((_, index) =>
        variant === 'movie' ? <MovieCardSkeleton key={index} /> : <PosterCardSkeleton key={index} />,
      )}
    </div>
  );
}

export function GridSkeleton({ count = 12, variant = 'poster' }: { count?: number; variant?: 'poster' | 'movie' }) {
  return (
    <div
      className={cn(
        'grid gap-x-4 gap-y-7 sm:gap-x-5',
        variant === 'movie'
          ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
          : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6',
      )}
      aria-label="Loading content"
      role="status"
    >
      {Array.from({ length: count }).map((_, index) =>
        variant === 'movie' ? <MovieCardSkeleton key={index} fluid /> : <PosterCardSkeleton key={index} fluid />,
      )}
      <span className="sr-only">Loading</span>
    </div>
  );
}
