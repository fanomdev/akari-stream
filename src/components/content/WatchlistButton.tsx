'use client';

import { Bookmark, Check } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useEffect, useRef, useState } from 'react';
import { useLibrary } from '@/components/providers/LibraryProvider';
import type { ContentSummary } from '@/lib/types';
import { cn } from '@/lib/utils';

type WatchlistItem = Pick<ContentSummary, 'id' | 'kind' | 'title' | 'poster' | 'year' | 'score' | 'format' | 'genres'>;

interface WatchlistButtonProps {
  item: WatchlistItem;
  variant?: 'icon' | 'button' | 'hero';
  className?: string;
}

export function WatchlistButton({ item, variant = 'button', className }: WatchlistButtonProps) {
  const { isInWatchlist, toggleWatchlist, user, configured, authReady } = useLibrary();
  const saved = isInWatchlist(item.kind, item.id);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  function handleClick() {
    toggleWatchlist({
      id: item.id,
      kind: item.kind,
      title: item.title,
      poster: item.poster ?? null,
      year: item.year ?? null,
      score: item.score ?? null,
      format: item.format ?? null,
      genres: item.genres ?? [],
    });
    if (!authReady) return;
    const wasSaved = saved;
    if (!wasSaved && !user) {
      setNotice(configured ? 'Saved on this device. Log in to sync it.' : 'Saved on this device in guest mode.');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setNotice(null), 4500);
    }
  }

  const label = saved ? 'Remove from watchlist' : 'Add to watchlist';

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label={`${label}: ${item.title}`}
          aria-pressed={saved}
          title={label}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-lg border border-bone-50/[0.15] bg-ink-950/80 text-bone-50 backdrop-blur-sm transition-colors hover:bg-ink-950 focus-visible:opacity-100',
            saved ? 'text-persimmon-300' : 'text-bone-100',
            className,
          )}
        >
          {saved ? <Check size={17} strokeWidth={2} aria-hidden /> : <Bookmark size={17} strokeWidth={1.5} aria-hidden />}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-pressed={saved}
          className={cn(variant === 'hero' ? 'btn btn-secondary' : 'btn btn-secondary', className)}
        >
          {saved ? <Check size={17} strokeWidth={2} aria-hidden /> : <Bookmark size={17} strokeWidth={1.5} aria-hidden />}
          {saved ? 'In watchlist' : 'Add to watchlist'}
        </button>
      )}
      {notice ? (
        <span
          role="status"
          className="fixed bottom-5 left-1/2 z-[70] flex max-w-[calc(100vw-32px)] -translate-x-1/2 animate-fade-rise items-center gap-2 rounded-xl border border-bone-50/[0.12] bg-ink-800 px-4 py-3 text-sm text-bone-100 shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
        >
          {notice}
          {configured ? (
            <Link href="/login" className="font-semibold text-persimmon-300 underline decoration-persimmon-300/40 underline-offset-4">
              Log in
            </Link>
          ) : null}
        </span>
      ) : null}
    </>
  );
}
