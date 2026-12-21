import { NextResponse } from 'next/server';
import { workerBackendEnabled } from '@/lib/backend';
import { searchCatalog } from '@/lib/catalog';
import { parseKind } from '@/lib/utils';
import { proxyToWorker } from '@/lib/worker-proxy';

export const dynamic = 'force-dynamic';

function intParam(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

export async function GET(request: Request) {
  if (workerBackendEnabled()) return proxyToWorker(request, '/v1/search');
  const params = new URL(request.url).searchParams;
  const kindParam = params.get('kind');
  const kind = kindParam === 'all' ? 'all' : parseKind(kindParam) ?? 'all';
  const yearRaw = params.get('year');
  const year = yearRaw ? Number(yearRaw) : undefined;

  try {
    const result = await searchCatalog({
      query: params.get('q') ?? '',
      kind,
      genre: (params.get('genre') ?? '').slice(0, 40),
      year: Number.isInteger(year) ? year : undefined,
      page: intParam(params.get('page'), 1, 1, 100),
      perPage: intParam(params.get('perPage'), 24, 1, 30),
      sort: params.get('sort') ?? undefined,
      format: params.get('format') ?? undefined,
    });
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Search is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
