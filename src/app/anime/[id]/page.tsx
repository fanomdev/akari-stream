import { ArrowLeft, CalendarClock, ExternalLink, Play, Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from '@/components/navigation/AppLink';
import { notFound } from 'next/navigation';
import { ContentRail } from '@/components/content/ContentRail';
import { PosterCard } from '@/components/content/PosterCard';
import { SafeImage } from '@/components/content/SafeImage';
import { InlineNotice } from '@/components/content/States';
import { WatchlistButton } from '@/components/content/WatchlistButton';
import { EpisodeGuide } from '@/components/detail/EpisodeGuide';
import { OfficialLinks } from '@/components/detail/OfficialLinks';
import { TrailerEmbed } from '@/components/detail/TrailerEmbed';
import { getAnimeCached } from '@/lib/cached-details';
import { previewImages, SITE_NAME } from '@/lib/metadata';
import { formatDate, formatRuntime, isValidAnimeId, scoreLabel, stripHtml, truncate } from '@/lib/utils';

// Detail pages depend only on catalogue data (no cookies/headers), so cache
// the rendered route at the CDN edge. Uncached function responses are billed
// as Fast Origin Transfer; ISR cache hits skip the function entirely.
export const revalidate = 1800;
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
  if (!isValidAnimeId(id)) return { title: 'Anime not found' };
  try {
    const detail = await getAnimeCached(id);
    if (!detail) return { title: 'Anime not found' };
    const description = truncate(detail.synopsis || `Discover ${detail.title} on AKARI: episodes, official viewing links and trailer.`, 180);
    const title = `${detail.title} · AKARI`;
    const images = previewImages(detail.backdrop, `${detail.title} — AKARI`);
    return {
      title: detail.title,
      description,
      alternates: { canonical: `/anime/${id}` },
      openGraph: {
        title,
        description,
        type: 'website',
        siteName: SITE_NAME,
        url: `/anime/${id}`,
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
    return { title: 'Anime' };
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

export default async function AnimeDetailPage({ params }: PageProps) {
  const { id } = await params;
  if (!isValidAnimeId(id)) notFound();
  const anime = await getAnimeCached(id);
  if (!anime) notFound();

  const score = scoreLabel(anime.score);
  const isFilm = anime.format === 'Anime film';
  const streamingLinks = anime.officialLinks.filter((link) => link.kind === 'streaming');
  const altTitles = anime.altTitles.filter((value) => value && value !== anime.title && value !== anime.nativeTitle).slice(0, 4);
  const airedFrom = formatDate(anime.releaseDate);
  const hasOfficialLinks = anime.officialLinks.length > 0;
  const hasStreamOptions = anime.officialLinks.some((link) => link.kind === 'streaming');
  // Licensed streaming services (Crunchyroll, …) keep their names from AniList,
  // but open this title's first episode on AKARI instead of the provider site.
  const watchEpisodeHref = `/watch/anime/${anime.id}?episode=1&type=sub`;
  const nextAiringDate = anime.nextAiring
    ? formatDate(new Date(anime.nextAiring.airingAt * 1000).toISOString())
    : null;

  return (
    <article>
      <header className="relative isolate overflow-hidden border-b border-bone-50/[0.07]">
        <div className="absolute inset-0 -z-10 bg-ink-900">
          <SafeImage
            src={anime.backdrop || anime.poster}
            alt=""
            sizes="100vw"
            priority
            quality={84}
            className="object-cover object-center opacity-35 blur-[2px] scale-[1.03]"
            fallbackLabel={anime.title}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/88 to-ink-950/55" aria-hidden />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/30 to-ink-950/40" aria-hidden />
        </div>

        <div className="shell pb-10 pt-7 sm:pb-14 sm:pt-9">
          <nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2 text-xs text-bone-400">
            <Link href="/anime" className="link-quiet inline-flex items-center gap-1.5">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden />
              Anime
            </Link>
            <span aria-hidden>/</span>
            <span className="truncate text-bone-300" aria-current="page">{anime.title}</span>
          </nav>

          <div className="grid gap-7 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-12">
            <div className="relative mx-auto aspect-[2/3] w-[168px] overflow-hidden rounded-2xl border border-bone-50/[0.12] bg-ink-800 shadow-[0_24px_60px_rgba(0,0,0,0.45)] sm:mx-0 sm:w-full">
              <SafeImage
                src={anime.poster || anime.backdrop}
                alt={`${anime.title} poster`}
                sizes="(max-width: 640px) 168px, 236px"
                priority
                quality={88}
                className="object-cover"
                fallbackLabel={anime.title}
              />
            </div>

            <div className="min-w-0">
              <p className="eyebrow">{isFilm ? 'Anime film' : `Anime ${anime.format ? `· ${anime.format}` : 'series'}`}</p>
              <h1 className="display-title mt-2.5 text-balance text-[42px] leading-[0.92] text-bone-50 sm:text-[58px] lg:text-[72px]">
                {anime.title}
              </h1>
              {anime.nativeTitle && anime.nativeTitle !== anime.title ? (
                <p className="mt-3 font-jp text-sm text-bone-300 sm:text-[15px]">{anime.nativeTitle}</p>
              ) : null}
              {altTitles.length > 0 ? (
                <p className="mt-1.5 text-[13px] text-bone-400">Also known as {altTitles.join(' · ')}</p>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-bone-200">
                {anime.year ? <span>{anime.year}</span> : null}
                {anime.status ? <span>{anime.status}</span> : null}
                {anime.episodes ? <span>{anime.episodes} episodes</span> : null}
                {anime.duration ? <span>{formatRuntime(anime.duration)}{isFilm ? '' : ' per episode'}</span> : null}
                {score ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-persimmon-400/25 bg-ink-950/40 px-2.5 py-1 font-semibold text-bone-50">
                    <Star size={13} strokeWidth={1.5} className="text-persimmon-300" aria-hidden />
                    {score}
                    <span className="font-normal text-bone-400">/ 10</span>
                  </span>
                ) : null}
                {anime.ageRating ? <span className="rounded border border-bone-50/[0.15] px-1.5 py-0.5 text-[11px] font-semibold text-bone-200">{anime.ageRating}</span> : null}
              </div>

              {nextAiringNote(anime.nextAiring?.episode, nextAiringDate)}

              {anime.synopsis ? (
                <div className="mt-5 max-w-[720px] space-y-3 text-pretty text-[15px] leading-relaxed text-bone-200">
                  {stripHtml(anime.synopsis)
                    .split(/\n{2,}/)
                    .filter(Boolean)
                    .slice(0, 4)
                    .map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                </div>
              ) : (
                <p className="mt-5 max-w-[720px] text-sm text-bone-400">No synopsis has been recorded for this title yet.</p>
              )}

              {anime.genres.length > 0 ? (
                <div className="mt-5 flex flex-wrap gap-2">
                  {anime.genres.map((genre, genreIndex) => (
                    <Link key={`${genreIndex}-${genre}`} href={`/anime?genre=${encodeURIComponent(genre)}`} className="chip !min-h-[32px] !px-3 !text-xs">
                      {genre}
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                {hasStreamOptions ? (
                  <Link href={`/watch/anime/${anime.id}`} className="btn btn-primary">
                    <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
                    Watch episode
                  </Link>
                ) : null}
                {anime.trailer ? (
                  <a href="#trailer" className={hasStreamOptions ? 'btn btn-secondary' : 'btn btn-primary'}>
                    <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
                    Watch official trailer
                  </a>
                ) : hasOfficialLinks ? (
                  <a href="#official-links" className={hasStreamOptions ? 'btn btn-secondary' : 'btn btn-primary'}>
                    <Play size={16} strokeWidth={2} fill="currentColor" aria-hidden />
                    Where to watch
                  </a>
                ) : null}
                <WatchlistButton
                  item={{
                    id: anime.id,
                    kind: anime.kind,
                    title: anime.title,
                    poster: anime.poster,
                    year: anime.year,
                    score: anime.score,
                    format: anime.format,
                    genres: anime.genres,
                  }}
                  variant="hero"
                />
                <Link href={`/search?q=${encodeURIComponent(anime.title)}`} className="btn btn-ghost">
                  Find similar titles
                </Link>
              </div>
              <p className="mt-3 max-w-xl text-xs leading-relaxed text-bone-400">
                Titles, artwork and episode guides come from AniList. AKARI does not bundle or scrape unofficial video: the trailer plays here, full episodes stream only when you configure your own stream provider, and official services are listed below.
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="shell pt-10 sm:pt-12">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_318px] lg:gap-12">
          <div className="min-w-0">
            {anime.trailer ? (
              <section id="trailer" className="scroll-mt-28" aria-labelledby="trailer-heading">
                <div className="mb-5">
                  <p className="eyebrow">Official preview</p>
                  <h2 id="trailer-heading" className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">
                    Trailer
                  </h2>
                </div>
                <TrailerEmbed url={anime.trailer.url} title={anime.title} />
              </section>
            ) : null}

            <section id="official-links" className={`scroll-mt-28 ${anime.trailer ? 'mt-12' : ''}`} aria-labelledby="official-heading">
              <div className="mb-5">
                <p className="eyebrow">Full episodes, legitimately</p>
                <h2 id="official-heading" className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">
                  Where to watch
                </h2>
                <p className="mt-2.5 max-w-2xl text-pretty text-sm leading-relaxed text-bone-400">
                  Official streaming services and information pages recorded on AniList. Availability varies by region and may change on the provider’s side.
                </p>
              </div>
              {hasOfficialLinks ? (
                <>
                  <OfficialLinks links={anime.officialLinks} title={anime.title} streamingHref={watchEpisodeHref} />
                  {streamingLinks.length === 0 ? (
                    <div className="mt-3">
                      <InlineNotice>
                        AniList has no streaming links on record for this title right now. The links above are official information pages; search your regional streaming services for {anime.title}.
                      </InlineNotice>
                    </div>
                  ) : null}
                </>
              ) : (
                <InlineNotice tone="warning">
                  AniList has no official streaming or info links on record for {anime.title} yet. This usually means the title is unlicensed or not yet broadcast in tracked regions — AKARI will not substitute an unofficial source.
                </InlineNotice>
              )}
            </section>

            {anime.episodeList.length > 0 ? (
              <section className="mt-12" aria-labelledby="episodes-heading">
                <div id="episodes-heading">
                  <EpisodeGuide
                    // Only the first page is needed for the initial render; the
                    // client enriches the rest from Kitsu/Kuhi. Serialising all
                    // 1,000+ episodes into the RSC payload bloated the response
                    // (and Fast Origin Transfer) by hundreds of KB.
                    episodes={anime.episodeList.slice(0, 24)}
                    animeId={anime.id}
                    title={anime.title}
                    // AniList's episode count drives the guide length; titles
                    // and posters are enriched from Kitsu/Crunchyroll.
                    totalEpisodes={
                      anime.anilistEpisodeCount ?? (
                        Math.max(
                          anime.totalEpisodes ?? 0,
                          anime.availableEpisodeCount ?? 0,
                          anime.episodeList.length,
                        ) || null
                      )
                    }
                  />
                </div>
                <div className="mt-4">
                  <InlineNotice>
                    Episodes follow AniList’s numbered guide. Split-cour and sequel seasons are listed as separate related entries where AniList records them.
                  </InlineNotice>
                </div>
              </section>
            ) : null}

            {anime.related.length > 0 ? (
              <section className="mt-12" aria-labelledby="related-heading">
                <div id="related-heading" className="mb-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="eyebrow">Watch in order</p>
                    <h2 className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">Relations</h2>
                  </div>
                  <Link href="/anime" className="link-quiet hidden h-10 items-center px-2 text-sm font-medium sm:inline-flex">
                    Browse all anime
                  </Link>
                </div>
                <ContentRail label={`${anime.title} relations`}>
                  {anime.related.map((item) => (
                    <PosterCard key={item.id} item={item} relation={item.relation} />
                  ))}
                </ContentRail>
              </section>
            ) : null}

            {anime.recommendations.length > 0 ? (
              <section className="mt-12" aria-labelledby="recommendations-heading">
                <div id="recommendations-heading" className="mb-5">
                  <p className="eyebrow">Next on your list</p>
                  <h2 className="display-title mt-2 text-[30px] leading-none text-bone-50 sm:text-[36px]">If you liked this</h2>
                </div>
                <ContentRail label={`Titles recommended with ${anime.title}`}>
                  {anime.recommendations.map((item) => (
                    <PosterCard key={item.id} item={item} />
                  ))}
                </ContentRail>
              </section>
            ) : null}
          </div>

          <aside className="min-w-0">
            <div className="sticky top-24 space-y-4">
              <section className="panel p-5" aria-labelledby="facts-heading">
                <h2 id="facts-heading" className="text-sm font-semibold text-bone-50">Title details</h2>
                <dl className="mt-2">
                  <Fact label="Format">{isFilm ? 'Anime film' : anime.format || 'Anime'}</Fact>
                  {anime.status ? <Fact label="Status">{anime.status}</Fact> : null}
                  {airedFrom ? <Fact label="First aired">{airedFrom}</Fact> : null}
                  {anime.season || anime.seasonYear ? (
                    <Fact label="Season">{[anime.season, anime.seasonYear].filter(Boolean).join(' ')}</Fact>
                  ) : null}
                  {(anime.anilistEpisodeCount ?? anime.totalEpisodes) ? (
                    <Fact label="Episodes">{anime.anilistEpisodeCount ?? anime.totalEpisodes}</Fact>
                  ) : null}
                  {anime.duration ? <Fact label={isFilm ? 'Runtime' : 'Episode length'}>{formatRuntime(anime.duration)}</Fact> : null}
                  {anime.studios && anime.studios.length > 0 ? <Fact label="Studio">{anime.studios.join(', ')}</Fact> : null}
                  {anime.sourceMaterial ? <Fact label="Source">{anime.sourceMaterial}</Fact> : null}
                  {score ? <Fact label={`${anime.providerLabel ?? 'AniList'} score`}>{score} / 10</Fact> : null}
                  <Fact label="Metadata">{anime.providerLabel ?? 'AniList'}</Fact>
                </dl>
              </section>

              {hasOfficialLinks ? (
                <section className="panel p-5" aria-labelledby="quick-links-heading">
                  <h2 id="quick-links-heading" className="text-sm font-semibold text-bone-50">Official services</h2>
                  <ul className="mt-3 space-y-1">
                    {anime.officialLinks.slice(0, 6).map((link, index) => {
                      const internalStream = link.kind === 'streaming';
                      return (
                        <li key={`${link.url}-${index}`}>
                          <a
                            href={internalStream ? watchEpisodeHref : link.url}
                            {...(internalStream ? {} : { target: '_blank', rel: 'noreferrer' })}
                            className="link-quiet flex min-h-[40px] items-center justify-between gap-2 rounded-lg px-2 -mx-2 text-[13px] hover:bg-bone-50/[0.04]"
                          >
                            <span className="truncate">{link.provider}</span>
                            <ExternalLink size={13} strokeWidth={1.5} className="shrink-0" aria-hidden />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-3 text-xs leading-relaxed text-bone-500">External links open the provider’s site in a new tab.</p>
                </section>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
}

function nextAiringNote(episode?: number, date?: string | null) {
  if (!episode || !date) return null;
  return (
    <p className="mt-4 inline-flex items-center gap-2 rounded-lg border border-bone-50/10 bg-ink-950/40 px-3 py-2 text-[13px] text-bone-200">
      <CalendarClock size={15} strokeWidth={1.5} className="text-persimmon-300" aria-hidden />
      Episode {episode} next airs {date}
    </p>
  );
}
