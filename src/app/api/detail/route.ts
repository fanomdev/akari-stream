import { NextResponse } from 'next/server';
import { workerBackendEnabled } from '@/lib/backend';
import { getAnime, getMovieDetail } from '@/lib/catalog';
import { isValidAnimeId, isValidMovieId, parseKind } from '@/lib/utils';
import { proxyToWorker } from '@/lib/worker-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (workerBackendEnabled()) return proxyToWorker(request, '/v1/detail');
  const params = new URL(request.url).searchParams;
  const kind = parseKind(params.get('kind'));
  const id = (params.get('id') ?? '').trim();
  if (!kind || !id || id.length > 160) {
    return NextResponse.json({ error: 'Provide a valid kind (anime or movie) and id.' }, { status: 400 });
  }

  try {
    let detail = null;
    if (kind === 'anime') {
      if (!isValidAnimeId(id)) {
        return NextResponse.json({ error: 'Anime id must be numeric (AniList id) or a kitsu-<id> slug.' }, { status: 400 });
      }
      detail = await getAnime(id);
    } else if (isValidMovieId(id)) {
      detail = await getMovieDetail(id);
    } else {
      return NextResponse.json({ error: 'Movie id is not recognised.' }, { status: 400 });
    }

    if (!detail) return NextResponse.json({ error: 'Title not found.' }, { status: 404 });
    return NextResponse.json(detail, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Title details are temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
