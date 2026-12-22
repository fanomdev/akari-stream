import { NextResponse } from 'next/server';
import { getAnime } from '@/lib/catalog';
import { getAnimeDetail } from '@/lib/providers/anilist';
import {
  findAnilistIdByKitsuId,
  findKitsuIdByAnilistId,
  kitsuIdFromSlug,
} from '@/lib/providers/kitsu';
import { isValidAnimeId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * Episode count + provider mapping for the episode guide. AniList is the count
 * source of truth; the resolved Kitsu id lets the client fetch episode
 * titles/posters lazily without guessing (a numeric AniList id is NOT a Kitsu id).
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = (params.get('id') ?? '').trim().slice(0, 160);
  if (!isValidAnimeId(id)) {
    return NextResponse.json({ error: 'Provide a valid anime id.' }, { status: 400 });
  }

  try {
    let kitsuId: string | null = kitsuIdFromSlug(id);
    let anilistId: number | null = null;
    let anilistEpisodes: number | null = null;
    let total: number | null = null;
    let nextAiringEpisode: number | null = null;

    if (kitsuId) {
      try {
        anilistId = await findAnilistIdByKitsuId(kitsuId);
      } catch {}
      if (anilistId) {
        const detail = await getAnimeDetail(anilistId).catch(() => null);
        if (detail) {
          const aired = detail.nextAiring ? Math.max(0, detail.nextAiring.episode - 1) : 0;
          const listed = Math.max(detail.totalEpisodes ?? 0, detail.availableEpisodeCount ?? 0);
          const count = listed > 0 ? Math.max(listed, aired) : aired;
          anilistEpisodes = count > 0 ? count : null;
          total = anilistEpisodes;
          nextAiringEpisode = detail.nextAiring?.episode ?? null;
        }
      }
    } else if (/^\d+$/.test(id)) {
      anilistId = Number(id);
      try {
        kitsuId = await findKitsuIdByAnilistId(anilistId);
      } catch {}
      const detail = await getAnimeDetail(anilistId).catch(() => null);
      if (detail) {
        const aired = detail.nextAiring ? Math.max(0, detail.nextAiring.episode - 1) : 0;
        const listed = Math.max(detail.totalEpisodes ?? 0, detail.availableEpisodeCount ?? 0);
        const count = listed > 0 ? Math.max(listed, aired) : aired;
        anilistEpisodes = count > 0 ? count : null;
        total = anilistEpisodes;
        nextAiringEpisode = detail.nextAiring?.episode ?? null;
      }
    }

    if (total === null) {
      // Kitsu-only titles (no AniList mapping): fall back to the full catalog
      // lookup so the guide still gets a count and whatever Kitsu lists.
      const anime = await getAnime(id);
      if (!anime) return NextResponse.json({ error: 'Title not found.' }, { status: 404 });
      const episodes = anime.anilistEpisodeCount ?? null;
      const nextAiring = anime.nextAiring?.episode ?? null;
      const released = nextAiring && nextAiring > 1 ? nextAiring - 1 : null;
      const counted = episodes && episodes > 0
        ? Math.max(episodes, released ?? 0)
        : Math.max(anime.totalEpisodes ?? 0, anime.availableEpisodeCount ?? 0, anime.episodeList?.length ?? 0);
      return NextResponse.json(
        {
          id,
          anilistId,
          kitsuId,
          totalEpisodes: counted > 0 ? counted : null,
          anilistEpisodes: episodes && episodes > 0 ? episodes : null,
          nextAiringEpisode: nextAiring,
          kitsuListed: anime.episodeList?.length ?? 0,
        },
        { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' } },
      );
    }

    return NextResponse.json(
      {
        id,
        anilistId,
        kitsuId,
        totalEpisodes: total,
        anilistEpisodes,
        nextAiringEpisode,
      },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' } },
    );
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message || 'Failed to load episode metadata.' }, { status: 502 });
  }
}
