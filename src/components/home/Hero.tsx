'use client';

import { ArrowRight, ChevronLeft, ChevronRight, Info, Play, Star } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeImage } from '@/components/content/SafeImage';
import { WatchlistButton } from '@/components/content/WatchlistButton';
import type { ContentSummary } from '@/lib/types';
import { cn, scoreLabel, truncate } from '@/lib/utils';

const ROTATE_MS = 8500;

export function Hero({ items }: { items: ContentSummary[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const regionRef = useRef<HTMLElement>(null);
  const count = items.length;

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const go = useCallback(
    (direction: 1 | -1) => {
      if (count < 2) return;
      setIndex((current) => (current + direction + count) % count);
    },
    [count],
  );

  useEffect(() => {
    if (paused || reduceMotion || count < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, paused, reduceMotion]);

  if (!count) return null;
  const item = items[Math.min(index, count - 1)];
  const isFilm = item.kind === 'movie';
  const detailHref = isFilm ? `/movie/${item.id}` : `/anime/${item.id}`;
  const primaryHref = isFilm && item.source === 'archive' ? `/watch/movie/${item.id}` : detailHref;
  const primaryLabel = isFilm && item.source === 'archive' ? 'Watch the film' : detailHref && item.kind === 'anime' ? 'Explore this series' : 'View details';
  const score = scoreLabel(item.score);
  const meta = [
    isFilm ? 'Open film' : 'Anime',
    item.year ? String(item.year) : null,
    score ? `★ ${score}` : null,
    item.format,
  ].filter(Boolean);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(1);
    }
  }

  return (
    <section
      ref={regionRef}
      aria-roledescription="carousel"
      aria-label="Featured titles"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
      onKeyDown={onKeyDown}
      className="relative isolate overflow-hidden border-b border-bone-50/[0.07]"
    >
      <div className="absolute inset-0 -z-10 bg-ink-900">
        <div key={item.id} className="absolute inset-0 animate-fade-in">
          <SafeImage
            src={item.backdrop || item.poster}
            alt=""
            sizes="100vw"
            priority
            quality={86}
            className="object-cover object-center opacity-70"
            fallbackLabel={item.title}
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/85 to-ink-950/15" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/20 to-ink-950/40" aria-hidden />
        <div
          className="absolute inset-0 opacity-[0.16] mix-blend-soft-light"
          style={{
            backgroundImage:
              'radial-gradient(rgba(247,243,236,0.55) 0.6px, transparent 0.7px)',
            backgroundSize: '5px 5px',
          }}
          aria-hidden
        />
      </div>

      <div className="shell relative flex min-h-[540px] flex-col justify-end pb-12 pt-16 sm:min-h-[600px] sm:pb-16 sm:pt-24 lg:min-h-[660px] lg:pb-20">
        <div key={`copy-${item.id}`} className="max-w-[680px] animate-fade-rise">
          <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] font-medium text-bone-200">
            <span className="inline-flex items-center gap-2 rounded-full border border-persimmon-400/35 bg-ink-950/50 px-3 py-1.5 text-persimmon-300 backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-persimmon-400" aria-hidden />
              Tonight&apos;s feature
            </span>
            {meta.map((value, valueIndex) => (
              <span key={`${valueIndex}-${String(value)}`} className="inline-flex items-center gap-1.5">
                {value}
              </span>
            ))}
            {isFilm && item.source === 'archive' ? (
              <span className="inline-flex items-center gap-1.5 text-moss-300">
                <Play size={11} strokeWidth={2} fill="currentColor" aria-hidden />
                Plays in AKARI
              </span>
            ) : null}
          </div>

          <h1 className="display-title text-balance text-[52px] leading-[0.9] text-bone-50 drop-shadow-[0_2px_24px_rgba(0,0,0,0.45)] sm:text-[76px] lg:text-[92px]">
            {item.title}
          </h1>
          {item.nativeTitle && item.nativeTitle !== item.title ? (
            <p className="mt-3 font-jp text-sm text-bone-300">{item.nativeTitle}</p>
          ) : null}

          <p className="mt-5 max-w-[540px] text-pretty text-[15px] leading-relaxed text-bone-200 sm:text-base">
            {item.synopsis ? truncate(item.synopsis, 320) : 'A hand-picked title from tonight’s programme.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-bone-300">
            {item.genres.slice(0, 3).map((genre, genreIndex) => (
              <span key={`${genreIndex}-${genre}`} className="rounded-md border border-bone-50/15 bg-ink-950/35 px-2 py-1 text-bone-200 backdrop-blur-sm">
                {genre}
              </span>
            ))}
            {score ? (
              <span className="inline-flex items-center gap-1 text-bone-300">
                <Star size={12} strokeWidth={1.5} className="text-persimmon-300" aria-hidden />
                {score} AniList score
              </span>
            ) : null}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <Link href={primaryHref} className="btn btn-primary">
              {isFilm && item.source === 'archive' ? (
                <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
              ) : (
                <Info size={16} strokeWidth={1.75} aria-hidden />
              )}
              {primaryLabel}
            </Link>
            {isFilm && item.source === 'archive' ? (
              <Link href={detailHref} className="btn btn-secondary">
                Film details
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden />
              </Link>
            ) : null}
            <WatchlistButton item={item} variant="hero" />
          </div>
          {isFilm && item.source === 'archive' ? (
            <p className="mt-3 text-xs text-bone-400">
              Creative Commons film, streamed from the Internet Archive. Browse freely — no account needed.
            </p>
          ) : (
            <p className="mt-3 text-xs text-bone-400">
              AniList supplies the episode guide and official viewing links. AKARI does not host anime streams.
            </p>
          )}
        </div>

        {count > 1 ? (
          <div className="mt-10 flex items-center justify-between gap-4 sm:mt-12">
            <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Choose featured title">
              {items.map((candidate, candidateIndex) => {
                const active = candidateIndex === index;
                return (
                  <button
                    key={`${candidate.kind}-${candidate.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Feature ${candidateIndex + 1}: ${candidate.title}`}
                    onClick={() => setIndex(candidateIndex)}
                    className={cn(
                      'group relative flex h-10 shrink-0 items-center gap-2 rounded-lg px-2.5 text-left text-xs transition-colors',
                      active ? 'text-bone-50' : 'text-bone-400 hover:text-bone-200',
                    )}
                  >
                    <span
                      className={cn(
                        'block h-[3px] w-7 rounded-full transition-all duration-300',
                        active ? 'w-10 bg-persimmon-400' : 'bg-bone-50/20 group-hover:bg-bone-50/40',
                      )}
                      aria-hidden
                    />
                    <span className="hidden max-w-[120px] truncate sm:inline">{candidate.title}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous featured title"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-bone-50/15 bg-ink-950/40 text-bone-100 backdrop-blur-sm transition-colors hover:border-bone-50/30 hover:bg-ink-900/70"
              >
                <ChevronLeft size={18} strokeWidth={1.5} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next featured title"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-bone-50/15 bg-ink-950/40 text-bone-100 backdrop-blur-sm transition-colors hover:border-bone-50/30 hover:bg-ink-900/70"
              >
                <ChevronRight size={18} strokeWidth={1.5} aria-hidden />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
