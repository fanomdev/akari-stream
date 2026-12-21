import { ArrowLeft, ExternalLink, Info } from 'lucide-react';
import type { Metadata } from 'next';
import Link from '@/components/navigation/AppLink';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/content/States';
import { KuhiPlayer } from '@/components/player/KuhiPlayer';
import { getAnimeCached } from '@/lib/cached-details';
import { previewImages, SITE_DESCRIPTION, SITE_NAME } from '@/lib/metadata';
import { isValidAnimeId, truncate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (!isValidAnimeId(id)) return { title: 'Watch', robots: { index: false } };
  try {
    const anime = await getAnimeCached(id);
    if (!anime) return { title: 'Watch', robots: { index: false, follow: true } };
    const title = `Watch ${anime.title} · AKARI`;
    const description = truncate(anime.synopsis || SITE_DESCRIPTION, 180);
    const images = previewImages(anime.backdrop || anime.poster, `${anime.title} — AKARI`);
    return {
      title: `Watch ${anime.title}`,
      description,
      alternates: { canonical: `/watch/anime/${id}` },
      robots: { index: false, follow: true },
      openGraph: {
        title,
        description,
        type: 'website',
        siteName: SITE_NAME,
        url: `/watch/anime/${id}`,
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

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value ?? '').trim();
}

export default async function WatchAnimePage({ params, searchParams }: PageProps) {
  const { id } = await params;
  if (!isValidAnimeId(id)) notFound();
  const query = await searchParams;
  const anime = await getAnimeCached(id);
  if (!anime) notFound();

  // The player's episode count comes from AniList; only when AniList reported
  // no count do we fall back to whatever the other providers listed.
  const totalEpisodes = anime.anilistEpisodeCount && anime.anilistEpisodeCount > 0
    ? anime.anilistEpisodeCount
    : Math.max(
        anime.totalEpisodes ?? 0,
        anime.availableEpisodeCount ?? 0,
        anime.episodeList.length > 0 ? Math.max(...anime.episodeList.map((item) => item.number)) : 0,
      );

  // Some long-running shows have missing/sparse episode records; allow any
  // episode within the known total (or any positive id when total is unknown).
  const requestedEpisode = Number(first(query.episode));
  const requested = Number.isFinite(requestedEpisode) && requestedEpisode > 0 ? Math.floor(requestedEpisode) : 1;
  const maxAllowed = totalEpisodes > 0 ? Math.min(totalEpisodes, 5000) : 5000;
  const episode = requested <= maxAllowed ? requested : (anime.episodeList[0]?.number ?? 1);

  // Ensure the episode switcher can reach every episode, not just the records
  // the metadata provider returned.
  const episodeMap = new Map(anime.episodeList.map((item) => [item.number, item]));
  const knownMax = anime.episodeList.length > 0 ? Math.max(...anime.episodeList.map((item) => item.number)) : 0;
  const syntheticTotal = totalEpisodes > 0
    ? Math.min(totalEpisodes, 5000)
    : Math.min(5000, Math.max(knownMax, requested <= maxAllowed ? requested : 0));
  const fullEpisodeList = syntheticTotal > 0
    ? Array.from({ length: syntheticTotal }, (_, index) => {
        const number = index + 1;
        return episodeMap.get(number) ?? { number, title: `Episode ${number}` };
      })
    : anime.episodeList;

  const type = first(query.type) === 'dub' ? 'dub' : 'sub';
  const official = anime.officialLinks.filter((link) => link.kind === 'streaming');
  // Licensed services (Crunchyroll, …) keep their listed names, but every
  // button links to this episode on AKARI instead of the provider's site.
  const episodeHref = `/watch/anime/${id}?episode=${episode}&type=${type}`;

  return (
    <div className="bg-ink-950">
      <div className="shell pb-6 pt-5 sm:pt-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link href={`/anime/${id}`} className="link-quiet -mx-2 inline-flex min-h-[40px] items-center gap-2 rounded-lg px-2 text-sm font-medium">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
            {anime.title}
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-bone-50/15 bg-bone-50/[0.04] px-2.5 py-1 text-xs text-bone-300">
            <Info size={13} strokeWidth={1.5} aria-hidden />
            Metadata · AniList · Video · Kuhi
          </span>
        </div>

        <div className="mx-auto max-w-[1240px]">
          <h1 className="display-title mb-2 text-[32px] leading-none text-bone-50 sm:text-[44px]">
            {anime.title} <span className="text-bone-400">· Episode {episode}</span>
          </h1>
          <p className="mb-5 text-sm text-bone-300">
            {fullEpisodeList.find((item) => item.number === episode)?.title || `Episode ${episode}`}
          </p>

          <KuhiPlayer
            animeId={id}
            title={anime.title}
            poster={anime.poster}
            backdrop={anime.backdrop}
            year={anime.year}
            duration={anime.duration}
            episodes={fullEpisodeList}
            totalEpisodes={totalEpisodes || null}
            episode={episode}
            type={type}
            baseHref={`/watch/anime/${id}`}
          />

          {official.length > 0 ? (
            <div className="panel mt-8 p-5">
              <p className="eyebrow">Prefer the official release?</p>
              <p className="mt-2 text-sm text-bone-300">AniList also lists these licensed services for {anime.title}.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {official.slice(0, 6).map((link, index) => (
                  <Link key={`${link.url}-${index}`} href={episodeHref} className="btn btn-secondary !min-h-[38px] !text-xs">
                    {link.provider}
                    <ExternalLink size={13} strokeWidth={1.5} aria-hidden />
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-8">
              <EmptyState
                title="No official service listed on AniList."
                description={`AniList has no watch option for ${anime.title} in tracked regions. The Kuhi player above may still have a source.`}
                actionHref={`/anime/${id}`}
                actionLabel="Open anime details"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
