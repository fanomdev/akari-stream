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

    let anilistEpisodes: number | null = null;
    let nextAiringEpisode: number | null = null;
    if (anilistId) {
      try {
        const res = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            query: `query($id:Int){ Media(id:$id,type:ANIME){ episodes nextAiringEpisode{ episode } } }`,
            variables: { id: anilistId },
          }),
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json() as { data?: { Media?: { episodes?: number | null; nextAiringEpisode?: { episode?: number | null } | null } } };
          const media = json.data?.Media;
          anilistEpisodes = typeof media?.episodes === 'number' && media.episodes > 0 ? media.episodes : null;
          nextAiringEpisode = typeof media?.nextAiringEpisode?.episode === 'number' ? media.nextAiringEpisode.episode : null;
        }
      } catch {}
    }

    const releasedFromAiring = nextAiringEpisode && nextAiringEpisode > 1 ? nextAiringEpisode - 1 : null;
    const total = Math.max(anilistEpisodes ?? 0, releasedFromAiring ?? 0, anime.episodes ?? 0, anime.episodeList?.length ?? 0);

    return NextResponse.json(
      {
        id,
        anilistId,
        totalEpisodes: total > 0 ? total : null,
        anilistEpisodes,
        nextAiringEpisode,
        kitsuListed: anime.episodeList?.length ?? 0,
      },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' } },
    );
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message || 'Failed to load episode metadata.' }, { status: 502 });
  }
}
