import { NextResponse } from 'next/server';
import { resolveWorkerBase } from '@/lib/backend';

/**
 * Forwards a Next.js API request to the Cloudflare Worker. Each caller passes a
 * fixed internal path, so user input can never change the upstream host or path.
 */
export async function proxyToWorker(request: Request, path: string, timeoutMs = 15_000): Promise<Response> {
  let base: string;
  try {
    base = resolveWorkerBase();
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'The catalog backend is not configured correctly.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const incoming = new URL(request.url);
  const target = new URL(path, base);
  incoming.searchParams.forEach((value, key) => target.searchParams.append(key, value));

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: {
        Accept: request.headers.get('accept') ?? '*/*',
        'User-Agent': 'AKARI-web/1.0',
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { error: 'The AKARI catalog service is temporarily unreachable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('content-type') ?? 'application/json; charset=utf-8');
  headers.set('Cache-Control', upstream.headers.get('cache-control') ?? 'no-store');
  headers.set('X-Akari-Backend', 'cloudflare-worker');
  headers.set('X-Content-Type-Options', 'nosniff');
  const upstreamCache = upstream.headers.get('x-akari-cache');
  if (upstreamCache) headers.set('X-Akari-Upstream-Cache', upstreamCache);

  return new NextResponse(await upstream.text(), { status: upstream.status, headers });
}
