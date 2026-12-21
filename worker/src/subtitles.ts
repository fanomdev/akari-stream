import {
  MAX_SUBTITLE_BYTES,
  SubtitleError,
  subtitleContentType,
  toWebVtt,
  validateSubtitleSource,
} from '../../src/lib/subtitles';
import type { Env } from './env';
import { errorResponse, SECURITY_HEADERS } from './http';

const R2_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const R2_PREFIX = 'vtt/v1';

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new SubtitleError('Subtitle file is too large.', 413);
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

function vttResponse(vtt: string, cacheState: 'r2' | 'miss'): Response {
  return new Response(vtt, {
    status: 200,
    headers: {
      'Content-Type': subtitleContentType(),
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'X-Akari-Subtitle-Cache': cacheState,
      ...SECURITY_HEADERS,
    },
  });
}

/**
 * Fetches a Creative Commons subtitle from the Internet Archive, converts SRT to
 * WebVTT, and optionally caches the result in R2. The URL is allow-listed before
 * any outbound request, so this endpoint cannot be used as an open proxy.
 */
export async function handleSubtitles(requestUrl: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const raw = requestUrl.searchParams.get('src') ?? '';
  if (!raw) return errorResponse(400, 'Missing subtitle source.');

  let source: URL;
  try {
    source = validateSubtitleSource(raw);
  } catch (error) {
    const status = error instanceof SubtitleError ? error.status : 400;
    return errorResponse(status, error instanceof Error ? error.message : 'Subtitle source is not allowed.');
  }

  const cacheKey = `${R2_PREFIX}/${await sha256Hex(source.toString())}.vtt`;
  const bucket = env.SUBTITLE_CACHE;

  if (bucket) {
    try {
      const existing = await bucket.get(cacheKey);
      if (existing && Date.now() - existing.uploaded.getTime() <= R2_TTL_MS) {
        return vttResponse(await existing.text(), 'r2');
      }
      if (existing) {
        ctx.waitUntil(bucket.delete(cacheKey).catch(() => undefined));
      }
    } catch (error) {
      console.error('subtitle_r2_read_error', error instanceof Error ? error.message : String(error));
    }
  }

  try {
    const upstream = await fetch(source.toString(), {
      headers: { Accept: 'text/plain, text/vtt, application/octet-stream', 'User-Agent': 'AKARI/1.0 (subtitle proxy)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return errorResponse(502, 'Subtitle source redirected unexpectedly.');
    }
    if (!upstream.ok) {
      return errorResponse(502, `Subtitle source returned ${upstream.status}.`);
    }

    const declaredLength = Number(upstream.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_SUBTITLE_BYTES) {
      return errorResponse(413, 'Subtitle file is too large.');
    }

    const text = await readLimitedText(upstream, MAX_SUBTITLE_BYTES);
    const vtt = toWebVtt(text);

    if (bucket) {
      ctx.waitUntil(
        bucket
          .put(cacheKey, vtt, {
            httpMetadata: {
              contentType: subtitleContentType(),
              cacheControl: 'public, max-age=604800',
            },
          })
          .catch((error) => console.error('subtitle_r2_write_error', error instanceof Error ? error.message : String(error))),
      );
    }

    return vttResponse(vtt, 'miss');
  } catch (error) {
    if (error instanceof SubtitleError) return errorResponse(error.status, error.message);
    console.error('subtitle_upstream_error', error instanceof Error ? error.message : String(error));
    return errorResponse(502, 'Subtitles could not be loaded right now.');
  }
}
