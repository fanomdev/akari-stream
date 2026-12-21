import { NextResponse } from 'next/server';
import { SubtitleError, subtitleContentType, toWebVtt } from '@/lib/subtitles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 512 * 1024;
const DEFAULT_HOSTS = ['fernbucket.cc', 'lostdreamland.cc'];

function allowedHosts(): Set<string> {
  const configured = (process.env.ANIME_SUBTITLE_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return new Set(configured.length ? configured : DEFAULT_HOSTS);
}

function validate(raw: string, hostParam: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SubtitleError('Subtitle source must be a valid URL.');
  }
  if (url.protocol !== 'https:') throw new SubtitleError('Subtitle source must use HTTPS.');
  if (url.username || url.password) throw new SubtitleError('Subtitle source may not contain credentials.');
  if (url.hostname !== hostParam.toLowerCase()) throw new SubtitleError('Subtitle host does not match the requested source.');
  if (!allowedHosts().has(url.hostname)) throw new SubtitleError('Subtitle host is not approved.');
  if (!/\.(srt|vtt)(\?|$)/i.test(url.pathname)) throw new SubtitleError('Only SRT and WebVTT subtitles are supported.');
  if (url.pathname.includes('..')) throw new SubtitleError('Subtitle path is not allowed.');
  return url;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = params.get('src') ?? '';
  const host = params.get('host') ?? '';
  if (!raw || !host) {
    return NextResponse.json({ error: 'Missing subtitle source or host.' }, { status: 400 });
  }

  let url: URL;
  try {
    url = validate(raw, host);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Subtitle source is not allowed.' },
      { status: error instanceof SubtitleError ? error.status : 400 },
    );
  }

  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'text/plain, text/vtt, application/octet-stream', 'User-Agent': 'AKARI/1.0 (anime subtitle proxy)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      return NextResponse.json({ error: 'Subtitle source redirected unexpectedly.' }, { status: 502 });
    }
    if (!upstream.ok) return NextResponse.json({ error: `Subtitle source returned ${upstream.status}.` }, { status: 502 });
    const declared = Number(upstream.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return NextResponse.json({ error: 'Subtitle file is too large.' }, { status: 413 });

    const text = await upstream.text();
    if (text.length > MAX_BYTES) return NextResponse.json({ error: 'Subtitle file is too large.' }, { status: 413 });
    const vtt = toWebVtt(text);
    return new NextResponse(vtt, {
      status: 200,
      headers: {
        'Content-Type': subtitleContentType(),
        'Cache-Control': 'public, max-age=86400, s-maxage=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof SubtitleError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: 'Subtitles could not be loaded right now.' }, { status: 502 });
  }
}
