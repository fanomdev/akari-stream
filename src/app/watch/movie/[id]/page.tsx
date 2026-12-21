import { ArrowLeft, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from '@/components/navigation/AppLink';
import { notFound } from 'next/navigation';
import { EmbedPlayer } from '@/components/player/EmbedPlayer';
import { MovieStreamPlayer } from '@/components/player/MovieStreamPlayer';
import { Theatre } from '@/components/player/Theatre';
import { getMovieCached } from '@/lib/cached-details';
import { previewImages, SITE_DESCRIPTION, SITE_NAME } from '@/lib/metadata';
import { isValidMovieId, truncate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isValidMovieId(id)) return { title: 'Watch', robots: { index: false } };
  try {
    const detail = await getMovieCached(id);
    if (!detail) return { title: 'Watch', robots: { index: false, follow: true } };
    const title = `Watch ${detail.title} · AKARI`;
    const description = truncate(detail.synopsis || SITE_DESCRIPTION, 180);
    const images = previewImages(detail.backdrop || detail.poster, `${detail.title} — AKARI`);
    return {
      title: `Watch ${detail.title}`,
      description,
      alternates: { canonical: `/watch/movie/${id}` },
      robots: { index: false, follow: true },
      openGraph: {
        title,
        description,
        type: 'website',
        siteName: SITE_NAME,
        url: `/watch/movie/${id}`,
        images,
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: images.map(({ url, alt }) => ({ url, alt })),
      },
    };
  } catch {
    return { title: 'Watch', robots: { index: false } };
  }
}

export default async function WatchMoviePage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const query = await searchParams;
  if (!isValidMovieId(id)) notFound();
  const movie = await getMovieCached(id);
  if (!movie) notFound();

  const playableSources = movie.playback.filter((source) => (source.kind === 'mp4' || source.kind === 'hls' || source.kind === 'embed') && /^https:\/\//.test(source.url));
  const requestedSource = typeof query.source === 'string' ? query.source : '';
  const initialSourceId = playableSources.some((source) => source.id === requestedSource)
    ? requestedSource
    : playableSources[0]?.id;
  const activeSource = playableSources.find((s) => s.id === initialSourceId) ?? playableSources[0];

  if (playableSources.length === 0) {
    return (
      <div className="bg-ink-950">
        <div className="shell pb-6 pt-5 sm:pt-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Link href={`/movie/${movie.id}`} className="link-quiet inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 -mx-2 text-sm font-medium">
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
              {movie.title}
            </Link>
          </div>
          <div className="mx-auto max-w-[1240px]">
            <h1 className="display-title mb-4 text-[32px] leading-none text-bone-50 sm:text-[44px]">{movie.title}</h1>
            <MovieStreamPlayer
              movie={{
                id: movie.id,
                title: movie.title,
                poster: movie.poster,
                backdrop: movie.backdrop,
                year: movie.year,
                duration: movie.duration,
                license: movie.license,
                attribution: movie.attribution,
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-ink-950">
      <div className="shell pb-6 pt-5 sm:pt-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/movie/${movie.id}`}
            className="link-quiet inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 -mx-2 text-sm font-medium"
          >
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
            {movie.title}
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-xs text-bone-400">
            {movie.year ? <span>{movie.year}</span> : null}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-moss-400/25 bg-moss-400/[0.07] px-2.5 py-1 font-medium text-moss-300">
              <ShieldCheck size={13} strokeWidth={1.5} aria-hidden />
              {movie.license ?? 'CiniTV / EmbedWave / BingeAPI'}
            </span>
            <span className="hidden sm:inline">Streams resolved via the AKARI backend</span>
          </div>
        </div>

        <div className="mx-auto max-w-[1240px]">
          <h1 className="display-title mb-4 text-[32px] leading-none text-bone-50 sm:text-[44px]">{movie.title}</h1>
          {activeSource?.kind === 'embed' ? (
            <div className="space-y-3">
              {playableSources.length > 1 ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label="Video sources">
                  {playableSources.map((source) => (
                    <Link
                      key={source.id}
                      href={`/watch/movie/${movie.id}?source=${encodeURIComponent(source.id)}`}
                      aria-current={source.id === activeSource.id ? 'true' : undefined}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${source.id === activeSource.id ? 'border-persimmon-400/50 bg-persimmon-400/10 text-bone-50' : 'border-bone-50/10 text-bone-300 hover:border-bone-50/25'}`}
                    >
                      {source.label}
                      {source.kind !== 'embed' ? ' · direct' : ''}
                    </Link>
                  ))}
                </div>
              ) : null}
              <EmbedPlayer title={movie.title} source={activeSource} />
            </div>
          ) : (
            <Theatre
              key={initialSourceId}
              initialSourceId={initialSourceId}
              movie={{
                id: movie.id,
                title: movie.title,
                poster: movie.poster,
                backdrop: movie.backdrop,
                year: movie.year,
                duration: movie.duration,
                license: movie.license,
                attribution: movie.attribution,
              }}
              sources={playableSources.filter((s) => s.kind === 'mp4' || s.kind === 'hls')}
            />
          )}

          <div className="mt-8 grid gap-4 md:grid-cols-[1.4fr_1fr]">
            <div className="panel p-5">
              <p className="eyebrow">About this screening</p>
              <p className="mt-2.5 text-pretty text-sm leading-relaxed text-bone-300">
                {movie.synopsis}
              </p>
            </div>
            <div className="panel p-5">
              <p className="eyebrow">Good to know</p>
              <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-bone-300">
                <li>Streams are loaded from CiniTV, EmbedWave, and BingeAPI. If one source fails, try another.</li>
                <li>Progress saves on this device automatically for built-in players. Sign in to sync it to your account.</li>
                <li>Source availability depends on the selected provider.</li>
              </ul>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
