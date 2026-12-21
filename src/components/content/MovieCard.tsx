import { Play } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { SafeImage } from '@/components/content/SafeImage';
import { WatchlistButton } from '@/components/content/WatchlistButton';
import type { ContentSummary } from '@/lib/types';
import { cn, formatRuntime } from '@/lib/utils';

interface MovieCardProps {
  item: ContentSummary;
  fluid?: boolean;
  priority?: boolean;
  className?: string;
  relation?: string;
}

export function MovieCard({ item, fluid = false, priority = false, className, relation }: MovieCardProps) {
  const href = `/movie/${item.id}`;
  const runtime = formatRuntime(item.duration);
  const meta = [item.year ? String(item.year) : null, runtime, relation || item.format].filter(Boolean);

  return (
    <article className={cn('group min-w-0', fluid ? 'w-full' : 'w-[282px] shrink-0 sm:w-[330px] lg:w-[352px]', className)}>
      <div className="relative">
        <Link
          href={href}
          className="relative block aspect-video overflow-hidden rounded-xl border border-bone-50/[0.08] bg-ink-800 transition-colors group-hover:border-bone-50/25"
          aria-label={`${item.title}${item.year ? `, ${item.year}` : ''}`}
        >
          <SafeImage
            src={item.backdrop || item.poster}
            alt={`${item.title} still`}
            sizes={fluid ? '(max-width: 640px) 92vw, (max-width: 1024px) 45vw, 352px' : '352px'}
            priority={priority}
            className="object-cover opacity-90 transition-opacity duration-200 group-hover:opacity-100"
            fallbackLabel={item.title}
          />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/95 via-ink-950/25 to-ink-950/5" aria-hidden />
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md bg-ink-950/70 px-2 py-1 text-[11px] font-medium text-bone-100 backdrop-blur-sm">
            <Play size={11} strokeWidth={2} fill="currentColor" aria-hidden />
            {item.source === 'archive' ? 'Watch now' : 'Details & trailer'}
          </span>
          <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4">
            <h3 className="display-title line-clamp-2 text-[23px] leading-[1.02] text-bone-50 sm:text-[26px]">{item.title}</h3>
          </div>
        </Link>
        <div className="absolute right-2.5 top-2.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <WatchlistButton item={item} variant="icon" />
        </div>
      </div>
      <p className="mt-2.5 truncate px-0.5 text-[12px] text-bone-400">{meta.join(' · ')}</p>
    </article>
  );
}
