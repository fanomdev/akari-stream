import { NextResponse } from 'next/server';
import { workerBackendEnabled } from '@/lib/backend';
import { SubtitleError, subtitleContentType, toWebVtt, validateSubtitleSource } from '@/lib/subtitles';
import { proxyToWorker } from '@/lib/worker-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (workerBackendEnabled()) return proxyToWorker(request, '/v1/subtitles', 15_000);
  const raw = new URL(request.url).searchParams.get('src') ?? '';
  if (!raw) {
    return NextResponse.json({ error: 'Missing subtitle source.' }, { status: 400 });
  }

  let url: URL;
  try {
    url = validateSubtitleSource(raw);
  } catch (error) {
    const status = error instanceof SubtitleError ? error.status : 400;
    return NextResponse.json({ error: (error as Error).message }, { status });
  }

  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'text/plain, text/vtt, application/octet-stream', 'User-Agent': 'AKARI/1.0 (subtitle proxy)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json({ error: 'Subtitle source redirected unexpectedly.' }, { status: 502 });
    }
    if (!upstream.ok) {
      return NextResponse.json({ error: `Subtitle source returned ${upstream.status}.` }, { status: 502 });
    }

    const declaredLength = Number(upstream.headers.get('content-length') ?? 0);
    if (declaredLength > 512 * 1024) {
      return NextResponse.json({ error: 'Subtitle file is too large.' }, { status: 413 });
    }

    const text = await upstream.text();
    const vtt = toWebVtt(text);
    return new NextResponse(vtt, {
      status: 200,
      headers: {
        'Content-Type': subtitleContentType(),
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof SubtitleError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Subtitles could not be loaded right now.' }, { status: 502 });
  }
}
