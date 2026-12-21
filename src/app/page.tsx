import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Link from '@/components/navigation/AppLink';
import { InlineNotice } from '@/components/content/States';
import { ContentRail } from '@/components/content/ContentRail';
import { MovieCard } from '@/components/content/MovieCard';
import { PosterCard } from '@/components/content/PosterCard';
import { SafeImage } from '@/components/content/SafeImage';
import { SectionHeading } from '@/components/content/SectionHeading';
import { Hero } from '@/components/home/Hero';
import { getHomeDataServer } from '@/lib/catalog-server';
import type { AiringEpisode } from '@/lib/types';
import { relativeTime } from '@/lib/utils';

export const revalidate = 1800;

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

const getCachedHome = unstable_cache(getHomeDataServer, ['akari:home:v2'], { revalidate: 1800 });

function AiringCard({ entry }: { entry: AiringEpisode }) {
  const { media } = entry;
  return (
    <article className="group w-[232px] shrink-0 sm:w-[248px]">
      <Link
        href={`/anime/${media.id}`}
        className="relative block aspect-video overflow-hidden rounded-xl border border-bone-50/[0.08] bg-ink-800 transition-colors group-hover:border-bone-50/25"
        aria-label={`${media.title}, episode ${entry.episode}`}
      >
        <SafeImage
          src={media.backdrop || media.poster}
          alt=""
          sizes="248px"
          className="object-cover opacity-80 transition-opacity group-hover:opacity-100"
          fallbackLabel={media.title}
        />
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/95 via-ink-950/10 to-transparent" aria-hidden />
        <span className="absolute left-2.5 top-2.5 rounded-md bg-ink-950/80 px-2 py-1 text-[11px] font-semibold text-persimmon-300 backdrop-blur-sm">
          EP {entry.episode}
        </span>
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h3 className="truncate text-sm font-semibold text-bone-50">{media.title}</h3>
          <p className="mt-0.5 text-[11px] text-bone-300">Aired {relativeTime(entry.airingAt)}</p>
        </div>
      </Link>
    </article>
  );
}

export default async function HomePage() {
  const data = await getCachedHome();
  const hasEpisodeRail = data.latestEpisodes.length > 0;

  return (
    <>
      <Hero items={data.hero} />

      <div className="shell">
        {data.warnings && data.warnings.length > 0 ? (
          <div className="pt-6">
            <InlineNotice tone="warning">
              <span className="font-medium text-bone-50">A note on tonight’s programme.</span>{' '}
              {data.warnings.join(' ')}
            </InlineNotice>
          </div>
        ) : null}

        {data.trendingAnime.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="trending-anime-heading">
            <div id="trending-anime-heading">
              <SectionHeading
                title="Trending anime"
                jp="話題の作品"
                description="What the anime conversation is watching right now, pulled live from AniList."
                href="/anime"
                linkLabel="Browse anime"
              />
            </div>
            <ContentRail label="Trending anime">
              {data.trendingAnime.map((item, index) => (
                <PosterCard key={item.id} item={item} priority={index < 4} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {hasEpisodeRail ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="latest-episodes-heading">
            <div id="latest-episodes-heading">
              <SectionHeading
                title="Just aired"
                jp="最新話"
                description="Newest episodes to land across the season. Open a title for its episode guide and official streams."
                href="/anime?sort=UPDATED_AT_DESC"
                linkLabel="Airing now"
              />
            </div>
            <ContentRail label="Just aired episodes">
              {data.latestEpisodes.map((entry) => (
                <AiringCard key={`${entry.media.id}-${entry.episode}`} entry={entry} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {data.trendingMovies.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="trending-movies-heading">
            <div id="trending-movies-heading">
              <SectionHeading
                title="Films in the spotlight"
                jp="今夜の映画"
                description={
                  data.movieProviderLabel.includes('Internet Archive')
                    ? 'Award-winning open-license films from Blender Studio and friends. Every one plays right here, with its license attached.'
                    : 'Trending feature films. Play official trailers here, then follow verified watch links.'
                }
                href="/movies"
                linkLabel="All films"
              />
            </div>
            <ContentRail label="Trending films">
              {data.trendingMovies.slice(0, 8).map((item, index) => (
                <MovieCard key={item.id} item={item} priority={index < 3} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {data.popularAnime.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="popular-anime-heading">
            <div id="popular-anime-heading">
              <SectionHeading
                title="Popular anime"
                jp="人気作品"
                description="The titles that have earned their place in everyone’s queue."
                href="/anime?sort=POPULARITY_DESC"
                linkLabel="See ranking"
              />
            </div>
            <ContentRail label="Popular anime">
              {data.popularAnime.map((item) => (
                <PosterCard key={item.id} item={item} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {data.popularMovies.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="popular-movies-heading">
            <div id="popular-movies-heading">
              <SectionHeading
                title="Popular films"
                jp="名作映画"
                description="Enduring favourites from the open film collection."
                href="/movies"
                linkLabel="Browse films"
              />
            </div>
            <div className="grid gap-x-4 gap-y-8 sm:grid-cols-2 sm:gap-x-5 xl:grid-cols-3">
              {data.popularMovies.slice(0, 6).map((item) => (
                <MovieCard key={item.id} item={item} fluid />
              ))}
            </div>
          </section>
        ) : null}

        {data.updatedAnime.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="updated-anime-heading">
            <div id="updated-anime-heading">
              <SectionHeading
                title="Freshly updated"
                jp="更新された作品"
                description="Currently airing series with new activity on AniList."
                href="/anime?sort=UPDATED_AT_DESC"
                linkLabel="Currently airing"
              />
            </div>
            <ContentRail label="Freshly updated anime">
              {data.updatedAnime.map((item) => (
                <PosterCard key={item.id} item={item} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {data.recommended.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="recommended-heading">
            <div id="recommended-heading">
              <SectionHeading
                title="If you only watch one"
                jp="編集部のおすすめ"
                description="A short list to start from: beloved series, essential anime films, and on-screen favourites."
                href="/anime?sort=SCORE_DESC"
                linkLabel="Top rated"
              />
            </div>
            <ContentRail label="Recommended anime">
              {data.recommended.map((item) => (
                <PosterCard key={item.id} item={item} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        {data.recentMovies.length > 0 ? (
          <section className="pt-12 sm:pt-16" aria-labelledby="recent-movies-heading">
            <div id="recent-movies-heading">
              <SectionHeading
                title="Recent open films"
                jp="新しい公開作品"
                description="Newer additions to the open-license programme, ready to press play."
                href="/movies"
                linkLabel="More films"
              />
            </div>
            <ContentRail label="Recent open films">
              {data.recentMovies.slice(0, 8).map((item) => (
                <MovieCard key={item.id} item={item} />
              ))}
            </ContentRail>
          </section>
        ) : null}

        <section className="mt-16 overflow-hidden rounded-2xl border border-bone-50/[0.08] bg-ink-900 sm:mt-20" aria-labelledby="about-akari">
          <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[1.2fr_1fr] md:gap-12 md:p-10">
            <div>
              <p className="eyebrow">A note from the projection booth</p>
              <h2 id="about-akari" className="display-title mt-3 text-balance text-[34px] leading-none text-bone-50 sm:text-[42px]">
                Discovery for everything. Playback for what we’re allowed to show.
              </h2>
              <p className="mt-4 max-w-xl text-pretty text-sm leading-relaxed text-bone-300">
                AKARI keeps anime discovery and film playback together. Anime metadata, episode guides and trailers come from
                AniList, and full episodes play through Kuhi, MegaPlay, VidPlus and AniZone. The open films play here because their
                creators released them under Creative Commons licenses, streamed directly from the Internet Archive.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-bone-50/[0.08] bg-bone-50/[0.08]">
              <div className="bg-ink-900 p-4">
                <dt className="text-xs text-bone-400">Anime catalogue</dt>
                <dd className="mt-1.5 text-sm font-semibold text-bone-50">AniList GraphQL</dd>
              </div>
              <div className="bg-ink-900 p-4">
                <dt className="text-xs text-bone-400">Film catalogue</dt>
                <dd className="mt-1.5 text-sm font-semibold text-bone-50">{data.movieProviderLabel}</dd>
              </div>
              <div className="bg-ink-900 p-4">
                <dt className="text-xs text-bone-400">In-player films</dt>
                <dd className="mt-1.5 text-sm font-semibold text-bone-50">Creative Commons</dd>
              </div>
              <div className="bg-ink-900 p-4">
                <dt className="text-xs text-bone-400">Account required?</dt>
                <dd className="mt-1.5 text-sm font-semibold text-bone-50">Never to browse</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}
