import { NextResponse } from 'next/server';
import { getAnime } from '@/lib/catalog';
import { anilistIdForAnime, getKuhiEpisodes } from '@/lib/providers/kuhi';
import { isValidAnimeId } from '@/lib/utils';

export const dynamic = 'force-dynamic';
// Kuhi races every provider for its episode metadata before answering.
export const maxDuration = 60;

/**
 * Episode guide metadata (titles, screenshots, air dates) from Kuhi.
 * Used by the anime detail page's Episode guide only — the watch page's
 * "Episode guide · AniList" switcher keeps using AniList.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = (params.get('id') ?? '').trim().slice(0, 160);
  if (!isValidAnimeId(id)) {
    return NextResponse.json({ error: 'Provide a valid anime id.' }, { status: 400 });
  }

  try {
    const anime = await getAnime(id);
    if (!anime) return NextResponse.json({ error: 'Title not found.' }, { status: 404 });
    const anilistId = await anilistIdForAnime(anime);
    if (!anilistId) {
      return NextResponse.json(
        { error: 'No AniList mapping is available for this title.', episodes: [], provider: null },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const { episodes, provider } = await getKuhiEpisodes(anilistId);
    const cacheHeaders = episodes.length
      ? { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' }
      : { 'Cache-Control': 'no-store' };
    return NextResponse.json({ id, anilistId, provider, episodes }, { headers: cacheHeaders });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Failed to load episode metadata.', episodes: [] },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
