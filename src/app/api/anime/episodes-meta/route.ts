import { NextResponse } from 'next/server';
import { getAnime } from '@/lib/catalog';
import { anilistIdForAnime } from '@/lib/providers/kuhi';
import { isValidAnimeId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = (params.get('id') ?? '').trim().slice(0, 160);
  if (!isValidAnimeId(id)) {
    return NextResponse.json({ error: 'Provide a valid anime id.' }, { status: 400 });
  }

  try {
    const anime = await getAnime(id);
    if (!anime) return NextResponse.json({ error: 'Title not found.' }, { status: 404 });

    let anilistId: number | null = null;
    try {
      anilistId = await anilistIdForAnime(anime);
    } catch {}

    // `getAnime` already resolved AniList (through the relay when the server's
    // egress is blocked), so the count comes from that same AniList record.
    const anilistEpisodes = anime.anilistEpisodeCount ?? null;
    const nextAiringEpisode = anime.nextAiring?.episode ?? null;
    const releasedFromAiring = nextAiringEpisode && nextAiringEpisode > 1 ? nextAiringEpisode - 1 : null;
    const total = anilistEpisodes && anilistEpisodes > 0
      ? Math.max(anilistEpisodes, releasedFromAiring ?? 0)
      : Math.max(anime.totalEpisodes ?? 0, anime.availableEpisodeCount ?? 0, anime.episodeList?.length ?? 0);

    return NextResponse.json(
      {
        id,
        anilistId,
        totalEpisodes: total > 0 ? total : null,
        anilistEpisodes: anilistEpisodes && anilistEpisodes > 0 ? anilistEpisodes : null,
        nextAiringEpisode,
        kitsuListed: anime.episodeList?.length ?? 0,
      },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' } },
    );
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message || 'Failed to load episode metadata.' }, { status: 502 });
  }
}
