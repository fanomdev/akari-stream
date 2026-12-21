import { NextResponse } from 'next/server';
import { workerBackendEnabled } from '@/lib/backend';
import { suggestCatalog } from '@/lib/catalog';
import { proxyToWorker } from '@/lib/worker-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (workerBackendEnabled()) return proxyToWorker(request, '/v1/suggest');
  const query = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 80);
  if (query.trim().length < 2) {
    return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }
  try {
    const items = await suggestCatalog(query);
    return NextResponse.json(
      { items },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch {
    return NextResponse.json({ error: 'Suggestions are temporarily unavailable.' }, { status: 502 });
  }
}
