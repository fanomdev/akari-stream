'use client';

import {
  Bookmark,
  CheckCircle2,
  Clock3,
  Film,
  History,
  LoaderCircle,
  Play,
  ShieldCheck,
  Trash2,
  Tv,
} from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, InlineNotice } from '@/components/content/States';
import { PosterCard } from '@/components/content/PosterCard';
import { SafeImage } from '@/components/content/SafeImage';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import type { ContentSummary, HistoryEntry, WatchlistEntry } from '@/lib/types';
import { formatDate, formatSeconds } from '@/lib/utils';

function entryToSummary(entry: WatchlistEntry): ContentSummary {
  return {
    id: entry.id,
    kind: entry.kind,
    source:
      entry.kind === 'anime'
        ? entry.id.startsWith('kitsu-')
          ? 'kitsu'
          : 'anilist'
        : (entry.id.startsWith('cm-') || entry.id.startsWith('fmdb-') || entry.id.startsWith('tt'))
          ? 'cinemeta'
          : 'archive',
    title: entry.title,
    poster: entry.poster ?? null,
    year: entry.year ?? null,
    score: entry.score ?? null,
    format: entry.format ?? null,
    genres: entry.genres ?? [],
  };
}

function HistoryRow({
  entry,
  onForget,
}: {
  entry: HistoryEntry;
  onForget: (entry: HistoryEntry) => Promise<boolean>;
}) {
  const isMovie = entry.kind === 'movie';
  const detailHref = isMovie ? `/movie/${entry.id}` : `/anime/${entry.id}`;
  const sourceId = entry.sourceId ?? 'default';
  const resumeHref = isMovie ? `/watch/movie/${entry.id}?source=${encodeURIComponent(sourceId)}` : detailHref;
  const percent = entry.completed
    ? 100
    : entry.duration > 0
      ? Math.min(100, Math.max(0, Math.round((entry.position / entry.duration) * 100)))
      : 0;
  const remaining = entry.duration > entry.position ? entry.duration - entry.position : 0;
  const updatedLabel = formatDate(entry.updatedAt);
  const episode = entry.episode ?? 1;
  const metaParts = [
    isMovie ? 'Film' : episode > 1 ? `Episode ${episode}` : 'Anime',
    entry.sourceLabel ?? (isMovie ? 'Open film' : null),
    updatedLabel ? `Updated ${updatedLabel}` : null,
  ].filter(Boolean);

  return (
    <article className="group grid grid-cols-[92px_minmax(0,1fr)] gap-4 rounded-2xl border border-bone-50/[0.08] bg-ink-900 p-3 transition-colors hover:border-bone-50/[0.16] sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-5 sm:p-4">
      <Link
        href={detailHref}
        className="relative block aspect-[3/4] overflow-hidden rounded-xl border border-bone-50/[0.08] bg-ink-800 sm:aspect-video"
        aria-label={`Open details for ${entry.title}`}
      >
        <SafeImage
          src={entry.poster}
          alt={`${entry.title} poster`}
          sizes="(max-width: 640px) 92px, 168px"
          className="object-cover transition-opacity group-hover:opacity-85"
          fallbackLabel={entry.title}
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/50 to-transparent" aria-hidden />
      </Link>

      <div className="flex min-w-0 flex-col py-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-bone-500">
          <span className="inline-flex items-center gap-1.5 text-bone-400">
            {isMovie ? <Film size={12} strokeWidth={1.75} aria-hidden /> : <Tv size={12} strokeWidth={1.75} aria-hidden />}
            {isMovie ? 'Film' : 'Anime'}
          </span>
          {entry.completed ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-moss-400/25 bg-moss-400/[0.07] px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-moss-300">
              <CheckCircle2 size={11} strokeWidth={1.75} aria-hidden />
              Finished
            </span>
          ) : entry.position > 0 ? (
            <span className="rounded-full border border-persimmon-400/25 bg-persimmon-400/[0.08] px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-persimmon-300">
              {percent > 0 ? `${percent}% watched` : '< 1% watched'}
            </span>
          ) : null}
        </div>

        <Link href={detailHref} className="mt-1.5 block rounded-sm">
          <h3 className="display-title line-clamp-2 text-[24px] leading-[1.02] text-bone-50 transition-colors group-hover:text-white sm:text-[28px]">
            {entry.title}
          </h3>
        </Link>
        <p className="mt-1.5 truncate text-xs text-bone-400">{metaParts.join(' · ')}</p>

        <div className="mt-3.5 max-w-xl">
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-bone-50/10"
            role="progressbar"
            aria-label={`Watch progress for ${entry.title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className={`h-full rounded-full ${entry.completed ? 'bg-moss-400' : 'bg-persimmon-400'}`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums text-bone-400">
            {entry.completed ? (
              <span>Watched to the end{entry.duration > 0 ? ` · ${formatSeconds(entry.duration)}` : ''}</span>
            ) : entry.duration > 0 ? (
              <>
                <span>
                  {formatSeconds(entry.position)} <span className="text-bone-500">/</span> {formatSeconds(entry.duration)}
                </span>
                {remaining > 0 && entry.position > 0 ? <span className="text-bone-500">· {formatSeconds(remaining)} left</span> : null}
                {entry.position <= 0 ? <span className="text-bone-500">· Not started yet</span> : null}
              </>
            ) : (
              <span>Progress saves once playback begins.</span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-auto sm:pt-4">
          {isMovie ? (
            <Link href={resumeHref} className="btn btn-primary min-h-[38px] px-3.5 text-[13px]">
              <Play size={14} strokeWidth={2} fill="currentColor" aria-hidden />
              {entry.completed ? 'Watch again' : entry.position > 5 ? 'Resume' : 'Watch film'}
            </Link>
          ) : (
            <Link href={detailHref} className="btn btn-primary min-h-[38px] px-3.5 text-[13px]">
              View details
            </Link>
          )}
          <ConfirmButton
            onConfirm={() => onForget(entry)}
            confirmLabel="Remove entry"
            className="btn-ghost min-h-[38px] px-3 text-[13px] text-bone-400"
          >
            <Trash2 size={13} strokeWidth={1.5} aria-hidden />
            Remove
          </ConfirmButton>
        </div>
      </div>
    </article>
  );
}

export function WatchlistClient() {
  const {
    configured,
    authReady,
    user,
    watchlist,
    history,
    syncError,
    forgetPlayback,
    clearWatchlist,
    clearHistory,
  } = useLibrary();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const sortedHistory = useMemo(
    () => [...history].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [history],
  );
  const inProgressCount = sortedHistory.filter((entry) => !entry.completed).length;

  async function handleForget(entry: HistoryEntry): Promise<boolean> {
    setMessage(null);
    const ok = await forgetPlayback(entry.kind, entry.id, entry.episode ?? 1, entry.sourceId ?? 'default');
    if (ok) setMessage(`Removed “${entry.title}” from Continue watching.`);
    return ok;
  }

  async function handleClearHistory(): Promise<boolean> {
    setMessage(null);
    const ok = await clearHistory();
    if (ok) setMessage('Viewing history and saved playback positions were cleared.');
    return ok;
  }

  async function handleClearWatchlist(): Promise<boolean> {
    setMessage(null);
    const ok = await clearWatchlist();
    if (ok) setMessage('Your watchlist is now empty.');
    return ok;
  }

  return (
    <div className="shell pb-6 pt-8 sm:pt-12">
      <header className="mb-8 grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <p className="eyebrow">Saved for later</p>
          <h1 className="display-title mt-2 text-[52px] leading-[0.9] text-bone-50 sm:text-[70px]">Watchlist</h1>
          <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-relaxed text-bone-300">
            The anime and films you’ve set aside, plus every open film you’ve started — with your place saved so you can slip straight back in.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-bone-300 lg:justify-end">
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2 tabular-nums">
            {watchlist.length} saved title{watchlist.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-lg border border-bone-50/10 bg-bone-50/[0.03] px-3 py-2 tabular-nums">
            {sortedHistory.length} viewing {sortedHistory.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      </header>

      {!authReady ? (
        <div className="panel flex min-h-[300px] items-center justify-center p-8" role="status" aria-live="polite">
          <div className="flex items-center gap-3 text-sm text-bone-400">
            <LoaderCircle size={19} className="animate-spin text-persimmon-300" aria-hidden />
            Loading your library…
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="space-y-3">
            {syncError ? <InlineNotice tone="warning">{syncError}</InlineNotice> : null}
            {message ? (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-moss-400/20 bg-moss-400/[0.06] px-4 py-3 text-sm leading-relaxed text-bone-100">
                <CheckCircle2 size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-moss-300" aria-hidden />
                {message}
              </p>
            ) : null}
            {user ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-bone-50/[0.07] bg-ink-900/60 px-4 py-3 text-[13px] text-bone-300">
                <ShieldCheck size={15} strokeWidth={1.5} className="shrink-0 text-moss-300" aria-hidden />
                <span>
                  Synced to <span className="font-medium text-bone-100">{user.email}</span>. Changes follow you to every device you sign in on.
                </span>
                <Link href="/profile" className="ml-auto rounded-md font-semibold text-bone-100 underline decoration-bone-50/25 underline-offset-4 hover:text-white">
                  Account settings
                </Link>
              </div>
            ) : configured ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-bone-50/[0.07] bg-ink-900/60 px-4 py-3 text-[13px] text-bone-300">
                <Bookmark size={15} strokeWidth={1.5} className="shrink-0 text-bone-400" aria-hidden />
                <span>You’re browsing as a guest. Your library lives in this browser only.</span>
                <Link
                  href="/login?next=/watchlist"
                  className="ml-auto rounded-md font-semibold text-persimmon-300 underline decoration-persimmon-300/35 underline-offset-4 hover:text-persimmon-200"
                >
                  Log in to sync
                </Link>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-bone-50/[0.07] bg-ink-900/60 px-4 py-3 text-[13px] text-bone-300">
                <Bookmark size={15} strokeWidth={1.5} className="shrink-0 text-bone-400" aria-hidden />
                <span>Guest mode: your watchlist and progress are saved privately on this device.</span>
                <Link href="/profile" className="ml-auto rounded-md font-semibold text-bone-100 underline decoration-bone-50/25 underline-offset-4 hover:text-white">
                  About accounts
                </Link>
              </div>
            )}
          </div>

          <section id="continue-watching" aria-labelledby="continue-heading" className="scroll-mt-32">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Pick up where you left off</p>
                <h2 id="continue-heading" className="display-title mt-1.5 flex flex-wrap items-baseline gap-3 text-[34px] leading-none text-bone-50 sm:text-[40px]">
                  Continue watching
                  {sortedHistory.length > 0 ? (
                    <span className="font-sans text-[12px] font-medium tracking-normal text-bone-500">
                      {inProgressCount} in progress · {sortedHistory.length} total
                    </span>
                  ) : null}
                </h2>
              </div>
              {sortedHistory.length > 0 ? (
                <ConfirmButton
                  onConfirm={handleClearHistory}
                  confirmLabel="Yes, clear history"
                  className="btn-ghost min-h-[38px] px-3 text-[13px] text-bone-400"
                >
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden />
                  Clear viewing history…
                </ConfirmButton>
              ) : null}
            </div>

            {sortedHistory.length === 0 ? (
              <div className="panel flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7">
                <div className="flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-bone-300">
                    <History size={18} strokeWidth={1.5} aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-semibold text-bone-50">Nothing in Continue watching yet.</h3>
                    <p className="mt-1 max-w-xl text-pretty text-[13px] leading-relaxed text-bone-400">
                      Start any open-license film in AKARI’s player and your place saves automatically. Anime currently play on their official
                      services, so their viewing progress isn’t tracked here.
                    </p>
                  </div>
                </div>
                <Link href="/movies" className="btn btn-secondary shrink-0">
                  <Film size={15} strokeWidth={1.5} aria-hidden />
                  Browse open films
                </Link>
              </div>
            ) : (
              <div className="grid gap-3.5">
                {sortedHistory.map((entry) => (
                  <HistoryRow key={entry.key} entry={entry} onForget={handleForget} />
                ))}
              </div>
            )}
          </section>

          <section id="saved-titles" aria-labelledby="saved-heading" className="scroll-mt-32">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Your shelf</p>
                <h2 id="saved-heading" className="display-title mt-1.5 flex flex-wrap items-baseline gap-3 text-[34px] leading-none text-bone-50 sm:text-[40px]">
                  Saved titles
                  {watchlist.length > 0 ? (
                    <span className="font-sans text-[12px] font-medium tracking-normal text-bone-500">
                      {watchlist.length} title{watchlist.length === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </h2>
              </div>
              {watchlist.length > 0 ? (
                <ConfirmButton
                  onConfirm={handleClearWatchlist}
                  confirmLabel="Yes, clear watchlist"
                  className="btn-ghost min-h-[38px] px-3 text-[13px] text-bone-400"
                >
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden />
                  Clear watchlist…
                </ConfirmButton>
              ) : null}
            </div>

            {watchlist.length === 0 ? (
              <div>
                <EmptyState
                  title="Nothing saved for later yet."
                  description="Tap the bookmark on any anime or film card and it will wait for you here. Save a few now and they’ll be ready when you are."
                  actionHref="/anime"
                  actionLabel="Browse anime"
                  icon={<Bookmark size={20} strokeWidth={1.5} aria-hidden />}
                />
                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-bone-400">
                  <Link href="/movies" className="link-quiet inline-flex items-center gap-2 rounded-md underline decoration-bone-50/20 underline-offset-4 hover:text-bone-50">
                    <Film size={15} strokeWidth={1.5} aria-hidden />
                    Browse open films
                  </Link>
                  <Link href="/search" className="link-quiet inline-flex items-center gap-2 rounded-md underline decoration-bone-50/20 underline-offset-4 hover:text-bone-50">
                    <Clock3 size={15} strokeWidth={1.5} aria-hidden />
                    Search everything
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {watchlist.map((entry) => (
                  <PosterCard key={entry.key} item={entryToSummary(entry)} fluid />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
