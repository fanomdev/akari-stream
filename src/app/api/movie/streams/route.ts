import { NextResponse } from 'next/server';
import { fetchWorkerJson, workerBackendEnabled } from '@/lib/backend';
import { isValidMovieId } from '@/lib/utils';
import type { PlaybackSource } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface StreamPayload {
  streams?: PlaybackSource[];
  provider?: string;
  error?: string;
}

function normalizeImdbId(id: string): string | null {
  const m = id.trim().match(/(tt\d+)/i);
  return m ? m[1].toLowerCase() : null;
}

function embedSources(imdbId: string): PlaybackSource[] {
  return [
    { id: `bingeapi-${imdbId}`, provider: 'BingeAPI', label: 'BingeAPI', kind: 'embed', url: `https://bingeapi.st/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `cinitv-${imdbId}`, provider: 'CiniTV', label: 'CiniTV', kind: 'embed', url: `https://api.cinitv.com/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `embedwave-${imdbId}`, provider: 'EmbedWave', label: 'EmbedWave', kind: 'embed', url: `https://embedwave.cc/embed/movie/${imdbId}`, quality: 'Auto', official: false },
  ];
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = (params.get('id') ?? '').trim().slice(0, 160);
  if (!isValidMovieId(id)) {
    return NextResponse.json({ error: 'Provide a valid movie id.' }, { status: 400 });
  }

  const imdbId = normalizeImdbId(id);
  try {
    if (workerBackendEnabled()) {
      const payload = await fetchWorkerJson<StreamPayload>('/v1/movie/streams', { id }, { timeoutMs: 15_000 });
      const streams = Array.isArray(payload.streams) ? payload.streams : (imdbId ? embedSources(imdbId) : []);
      return NextResponse.json(
        { id, streams, provider: payload.provider || 'CiniTV / EmbedWave / BingeAPI', count: streams.length },
        { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
      );
    }

    const streams = imdbId ? embedSources(imdbId) : [];
    return NextResponse.json(
      { id, streams, provider: 'CiniTV / EmbedWave / BingeAPI', count: streams.length },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } },
    );
  } catch {
    const streams = imdbId ? embedSources(imdbId) : [];
    return NextResponse.json({ id, streams, provider: 'CiniTV / EmbedWave / BingeAPI', count: streams.length });
  }
}
