import { ArrowLeft, BadgeCheck, ExternalLink, Info, Play, ShieldCheck, Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from '@/components/navigation/AppLink';
import { notFound } from 'next/navigation';
import { ContentRail } from '@/components/content/ContentRail';
import { MovieCard } from '@/components/content/MovieCard';
import { SafeImage } from '@/components/content/SafeImage';
import { InlineNotice } from '@/components/content/States';
import { WatchlistButton } from '@/components/content/WatchlistButton';
import { OfficialLinks } from '@/components/detail/OfficialLinks';
import { TrailerEmbed } from '@/components/detail/TrailerEmbed';
import { getMovieCached } from '@/lib/cached-details';
import { previewImages, SITE_NAME } from '@/lib/metadata';
import { formatDate, formatRuntime, isHttpUrl, isValidMovieId, scoreLabel, stripHtml, truncate } from '@/lib/utils';

export const revalidate = 3600;
export const dynamicParams = true;

/** No params are prerendered at build time; views generate and cache on demand (ISR). */
export function generateStaticParams(): { id: string }[] {
  return [];
}

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isValidMovieId(id)) return { title: 'Film not found' };
  try {
    const detail = await getMovieCached(id);
    if (!detail) return { title: 'Film not found' };
    const description = truncate(detail.synopsis || `Discover ${detail.title} on AKARI.`, 180);
    const title = `${detail.title} · AKARI`;
    const images = previewImages(detail.backdrop, `${detail.title} — AKARI`);
    return {
      title: detail.title,
      description,
      alternates: { canonical: `/movie/${id}` },
      openGraph: {
        title,
        description,
        type: 'website',
        siteName: SITE_NAME,
        url: `/movie/${id}`,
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
    return { title: 'Film' };
  }
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-bone-50/[0.06] py-3 last:border-b-0">
      <dt className="shrink-0 text-[13px] text-bone-400">{label}</dt>
      <dd className="text-right text-[13px] font-medium text-bone-100">{children}</dd>
    </div>
  );
}

export default async function MovieDetailPage({ params }: PageProps) {
  const { id } = await params;
  if (!isValidMovieId(id)) notFound();
  const movie = await getMovieCached(id);
  if (!movie) notFound();

  const inAppSources = movie.playback.filter((source) => source.kind === 'mp4' || source.kind === 'hls' || source.kind === 'embed');
  const hasImdb = /tt\d+/.test(movie.id);
  const playableInApp = inAppSources.length > 0 || hasImdb;
  const trailer = movie.trailer;
  const score = scoreLabel(movie.score);
  const runtime = formatRuntime(movie.duration);
  const release = formatDate(movie.releaseDate);
  const altTitles = movie.altTitles.filter((value) => value && value !== movie.title).slice(0, 3);
  const licenceUrl = movie.officialLinks.find((link) => /creative commons license/i.test(link.provider) && isHttpUrl(link.url))?.url;
  const streamingLinks = movie.officialLinks.filter((link) => link.kind === 'streaming');
  const sourceTitle = movie.studios?.[0] || movie.creator;
  const isArchive = movie.source === 'archive';

  let primaryAction: React.ReactNode = null;
  if (playableInApp) {
    primaryAction = (
      <Link href={`/watch/movie/${movie.id}`} className="btn btn-primary">
        <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
        Watch the film
      </Link>
    );
  } else if (trailer) {
    primaryAction = (
      <a href="#trailer" className="btn btn-primary">
        <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
        Watch official trailer
      </a>
    );
  } else if (streamingLinks.length > 0) {
    primaryAction = (
      <a href="#official-links" className="btn btn-primary">
        <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
        Where to watch
      </a>
    );
  }

  return (
    <article>
      <header className="relative isolate overflow-hidden border-b border-bone-50/[0.07]">
        <div className="absolute inset-0 -z-10 bg-ink-900">
          <SafeImage
            src={movie.backdrop || movie.poster}
            alt=""
            sizes="100vw"
            priority
            quality={86}
            className="object-cover object-center opacity-40 blur-[1px] scale-[1.03]"
            fallbackLabel={movie.title}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/88 to-ink-950/55" aria-hidden />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/30 to-ink-950/45" aria-hidden />
        </div>

        <div className="shell pb-10 pt-7 sm:pb-14 sm:pt-9">
          <nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2 text-xs text-bone-400">
            <Link href="/movies" className="link-quiet inline-flex items-center gap-1.5">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden />
              Films
            </Link>
            <span aria-hidden>/</span>
            <span className="truncate text-bone-300" aria-current="page">{movie.title}</span>
          </nav>

          <div className="grid gap-7 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-12">
            <div className="relative mx-auto aspect-[2/3] w-[168px] overflow-hidden rounded-2xl border border-bone-50/[0.12] bg-ink-800 shadow-[0_24px_60px_rgba(0,0,0,0.45)] sm:mx-0 sm:w-full">
              <SafeImage
                src={movie.poster || movie.backdrop}
                alt={`${movie.title} poster`}
                sizes="(max-width: 640px) 168px, 236px"
                priority
                quality={88}
                className="object-cover"
                fallbackLabel={movie.title}
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="eyebrow">{movie.format || 'Film'}</p>
                {playableInApp ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-moss-400/30 bg-moss-400/[0.08] px-2.5 py-1 text-[11px] font-semibold text-moss-300">
                    <BadgeCheck size={12} strokeWidth={2} aria-hidden />
                    Plays in AKARI
                  </span>
                ) : (
                  <span className="rounded-full border border-bone-50/[0.12] bg-ink-950/40 px-2.5 py-1 text-[11px] font-medium text-bone-300">
                    Trailer & official links
                  </span>
                )}
              </div>
              <h1 className="display-title mt-2.5 text-balance text-[46px] leading-[0.92] text-bone-50 sm:text-[62px] lg:text-[80px]">
                {movie.title}
              </h1>
              {altTitles.length > 0 ? <p className="mt-3 text-[13px] text-bone-400">Also known as {altTitles.join(' · ')}</p> : null}

              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-bone-200">
                {movie.year ? <span>{movie.year}</span> : null}
                {runtime ? <span>{runtime}</span> : null}
                {movie.status ? <span>{movie.status}</span> : null}
                {score ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-persimmon-400/25 bg-ink-950/40 px-2.5 py-1 font-semibold text-bone-50">
                    <Star size={13} strokeWidth={1.5} className="text-persimmon-300" aria-hidden />
                    {score}
                    <span className="font-normal text-bone-400">/ 10</span>
                  </span>
                ) : null}
                {movie.ageRating ? <span className="rounded border border-bone-50/[0.15] px-1.5 py-0.5 text-[11px] font-semibold text-bone-200">{movie.ageRating}</span> : null}
              </div>

              {movie.genres.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {movie.genres.map((genre, genreIndex) => (
                    <Link key={`${genreIndex}-${genre}`} href={`/movies?genre=${encodeURIComponent(genre)}`} className="chip !min-h-[32px] !px-3 !text-xs">
                      {genre}
                    </Link>
                  ))}
                </div>
              ) : null}

              {movie.synopsis ? (
                <div className="mt-5 max-w-[720px] space-y-3 text-pretty text-[15px] leading-relaxed text-bone-200">
                  {stripHtml(movie.synopsis)
                    .split(/\n{2,}/)
                    .filter(Boolean)
                    .slice(0, 4)
                    .map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                </div>
              ) : (
                <p className="mt-5 max-w-[720px] text-sm text-bone-400">No synopsis has been recorded for this film yet.</p>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                {primaryAction}
                <WatchlistButton
                  item={{
                    id: movie.id,
                    kind: movie.kind,
                    title: movie.title,
                    poster: movie.poster,
                    year: movie.year,
                    score: movie.score,
                    format: movie.format,
                    genres: movie.genres,
                  }}
                  variant="hero"
                />
                {playableInApp && trailer ? (
                  <a href="#trailer" className="btn btn-ghost">
                    Watch trailer
                  </a>
                ) : null}
              </div>

              {isArchive && movie.license ? (
                <p className="mt-3 max-w-2xl text-xs leading-relaxed text-bone-400">
                  {movie.creator ? `${movie.creator} · ` : ''}
                  {movie.license}. Streamed from the Internet Archive with full attribution and license details below.
                </p>
              ) : (
                <p className="mt-3 max-w-2xl text-xs leading-relaxed text-bone-400">
                  Metadata from Cinemeta. Streams play directly from CiniTV, EmbedWave and BingeAPI embeds when available.
                </p>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="shell pt-10 sm:pt-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_318px] lg:gap-12">
          <div className="min-w-0">
            {playableInApp ? (
              <section aria-labelledby="screening-heading">
                <p className="eyebrow">In the AKARI theatre</p>
                <h2 id="screening-heading" className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">
                  Watch the film
                </h2>
                <div className="panel mt-5 overflow-hidden">
                  <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-6">
                    <div>
                      <p className="text-sm font-semibold text-bone-50">Stream in AKARI · Powered by CiniTV / EmbedWave / BingeAPI</p>
                      <p className="mt-2 max-w-xl text-pretty text-sm leading-relaxed text-bone-400">
                        Streams are resolved by the AKARI backend via direct movie embeds. Pick a source, resume progress, and switch sources if one fails.
                      </p>
                      <ul className="mt-4 flex flex-wrap gap-2 text-xs text-bone-300">
                        {inAppSources.map((source) => (
                          <li key={source.id} className="rounded-lg border border-bone-50/10 bg-ink-950/50 px-3 py-1.5">
                            {source.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <Link href={`/watch/movie/${movie.id}`} className="btn btn-primary sm:min-w-[180px]">
                      <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
                      {inAppSources.length > 1 ? 'Choose source & play' : 'Play film'}
                    </Link>
                  </div>
                  {movie.license ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-bone-50/[0.07] bg-ink-950/40 px-5 py-3.5 text-xs text-bone-400 sm:px-6">
                      <ShieldCheck size={15} strokeWidth={1.5} className="text-moss-300" aria-hidden />
                      <span className="text-bone-200">{movie.attribution}</span>
                      {licenceUrl ? (
                        <a href={licenceUrl} target="_blank" rel="noreferrer" className="link-quiet inline-flex items-center gap-1 underline decoration-bone-50/20 underline-offset-4">
                          Read the license
                          <ExternalLink size={11} strokeWidth={1.5} aria-hidden />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}

            {trailer ? (
              <section id="trailer" className={`scroll-mt-28 ${playableInApp ? 'mt-12' : ''}`} aria-labelledby="trailer-heading">
                <div className="mb-5">
                  <p className="eyebrow">Official preview</p>
                  <h2 id="trailer-heading" className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">
                    Trailer
                  </h2>
                </div>
                <TrailerEmbed url={trailer.url} title={movie.title} />
              </section>
            ) : null}

            <section
              id="official-links"
              className={`scroll-mt-28 ${playableInApp || trailer ? 'mt-12' : ''}`}
              aria-labelledby="official-heading"
            >
              <div className="mb-5">
                <p className="eyebrow">{playableInApp ? 'License & provenance' : 'Where to watch'}</p>
                <h2 id="official-heading" className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">
                  {playableInApp ? 'Credits and licensing' : 'Official watch options'}
                </h2>
                <p className="mt-2.5 max-w-2xl text-pretty text-sm leading-relaxed text-bone-400">
                  {playableInApp
                    ? 'This film is available in full because its creators released it under a Creative Commons license. Keep the attribution with any share or reuse.'
                    : 'Official links supplied by Cinemeta for this title. Availability can change on the provider’s side.'}
                </p>
              </div>
              {movie.officialLinks.length > 0 ? (
                <OfficialLinks links={movie.officialLinks} title={movie.title} />
              ) : (
                <InlineNotice tone="warning">
                  No official watch options are recorded for this film in your region yet. AKARI will not substitute an unofficial source.
                </InlineNotice>
              )}
              {!isArchive ? (
                <p className="mt-4 text-xs leading-relaxed text-bone-500">
                  Film metadata via Cinemeta (IMDb-based).
                </p>
              ) : null}
            </section>

            {movie.related.length > 0 ? (
              <section className="mt-12" aria-labelledby="related-heading">
                <div id="related-heading" className="mb-5">
                  <p className="eyebrow">Keep watching</p>
                  <h2 className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">More like this</h2>
                </div>
                <ContentRail label={`Films related to ${movie.title}`}>
                  {movie.related.map((item) => (
                    <MovieCard key={item.id} item={item} relation={item.relation} />
                  ))}
                </ContentRail>
              </section>
            ) : null}

            {movie.recommendations.length > 0 ? (
              <section className="mt-12" aria-labelledby="recommendations-heading">
                <div id="recommendations-heading" className="mb-5">
                  <p className="eyebrow">Next in the programme</p>
                  <h2 className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">You might also like</h2>
                </div>
                <ContentRail label={`Films recommended with ${movie.title}`}>
                  {movie.recommendations.map((item) => (
                    <MovieCard key={item.id} item={item} />
                  ))}
                </ContentRail>
              </section>
            ) : null}
          </div>

          <aside className="min-w-0">
            <div className="sticky top-24 space-y-4">
              <section className="panel p-5" aria-labelledby="facts-heading">
                <h2 id="facts-heading" className="text-sm font-semibold text-bone-50">Film details</h2>
                <dl className="mt-2">
                  <Fact label="Format">{movie.format || 'Film'}</Fact>
                  {release ? <Fact label="Released">{release}</Fact> : movie.year ? <Fact label="Year">{movie.year}</Fact> : null}
                  {runtime ? <Fact label="Runtime">{runtime}</Fact> : null}
                  {movie.status ? <Fact label="Status">{movie.status}</Fact> : null}
                  {sourceTitle ? <Fact label={isArchive ? 'Created by' : 'Production'}>{sourceTitle}</Fact> : null}
                  {movie.license ? <Fact label="License">{movie.license}</Fact> : null}
                  {score ? <Fact label="JustWatch rating">{score} / 10</Fact> : null}
                  <Fact label="Metadata & playback">{isArchive ? 'Internet Archive' : 'Cinemeta'}</Fact>
                </dl>
              </section>

              {isArchive && movie.attribution ? (
                <section className="panel p-5" aria-labelledby="attribution-heading">
                  <h2 id="attribution-heading" className="flex items-center gap-2 text-sm font-semibold text-bone-50">
                    <Info size={15} strokeWidth={1.5} className="text-bone-400" aria-hidden />
                    Attribution
                  </h2>
                  <p className="mt-3 text-[13px] leading-relaxed text-bone-300">{movie.attribution}</p>
                  <p className="mt-3 text-xs leading-relaxed text-bone-500">
                    Streamed directly from the Internet Archive item. If the upstream archive is unavailable, AKARI will say so in the player instead of serving a different source.
                  </p>
                </section>
              ) : null}

              {!playableInApp && streamingLinks.length > 0 ? (
                <section className="panel p-5" aria-labelledby="watch-links-heading">
                  <h2 id="watch-links-heading" className="text-sm font-semibold text-bone-50">Official options</h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-bone-400">
                    Follow the link to see current availability on the provider’s site.
                  </p>
                  <ul className="mt-3 space-y-1">
                    {streamingLinks.map((link, index) => (
                      <li key={`${link.url}-${index}`}>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="link-quiet flex min-h-[40px] items-center justify-between gap-2 rounded-lg px-2 -mx-2 text-[13px] hover:bg-bone-50/[0.04]"
                        >
                          <span className="truncate">{link.provider}</span>
                          <ExternalLink size={13} strokeWidth={1.5} className="shrink-0" aria-hidden />
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
}
