import { Star } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { SafeImage } from '@/components/content/SafeImage';
import { WatchlistButton } from '@/components/content/WatchlistButton';
import type { ContentSummary } from '@/lib/types';
import { cn, scoreLabel } from '@/lib/utils';

interface PosterCardProps {
  item: ContentSummary;
  fluid?: boolean;
  priority?: boolean;
  className?: string;
  relation?: string;
}

export function PosterCard({ item, fluid = false, priority = false, className, relation }: PosterCardProps) {
  const href = item.kind === 'anime' ? `/anime/${item.id}` : `/movie/${item.id}`;
  const score = scoreLabel(item.score);
  const meta = [
    item.year ? String(item.year) : null,
    relation || item.format,
    item.episodes && !relation ? `${item.episodes} ep` : null,
  ].filter(Boolean);

  return (
    <article className={cn('group min-w-0', fluid ? 'w-full' : 'w-[148px] shrink-0 sm:w-[172px] lg:w-[188px]', className)}>
      <div className="relative">
        <Link
          href={href}
          className="relative block aspect-[2/3] overflow-hidden rounded-xl border border-bone-50/[0.08] bg-ink-800 transition-colors group-hover:border-bone-50/25"
          aria-label={`${item.title}${item.year ? `, ${item.year}` : ''}`}
        >
          <SafeImage
            src={item.poster}
            alt={`${item.title} poster`}
            sizes={fluid ? '(max-width: 640px) 45vw, (max-width: 1024px) 24vw, 190px' : '190px'}
            priority={priority}
            className="object-cover transition-opacity duration-200 group-hover:opacity-85"
            fallbackLabel={item.title}
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink-950/75 to-transparent opacity-70 transition-opacity group-hover:opacity-95" aria-hidden />
          {item.format === 'Anime film' ? (
            <span className="absolute bottom-2 left-2 rounded-md bg-ink-950/80 px-2 py-1 text-[11px] font-medium text-bone-100 backdrop-blur-sm">
              Film
            </span>
          ) : null}
        </Link>
        <div className="absolute right-2 top-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <WatchlistButton item={item} variant="icon" />
        </div>
      </div>

      <div className="mt-2.5 px-0.5">
        <Link href={href} className="block rounded-sm">
          <h3 className="truncate text-[14px] font-semibold leading-snug text-bone-50 transition-colors group-hover:text-white">
            {item.title}
          </h3>
        </Link>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-bone-400">
          <span className="truncate">{meta.join(' · ')}</span>
          {score ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 tabular-nums text-bone-300">
              <Star size={11} strokeWidth={1.5} className="text-persimmon-300" aria-hidden />
              {score}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}
