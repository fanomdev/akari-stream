import { NextResponse } from 'next/server';
import { workerBackendEnabled } from '@/lib/backend';
import { getHomeData } from '@/lib/catalog';
import { proxyToWorker } from '@/lib/worker-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (workerBackendEnabled()) return proxyToWorker(request, '/v1/home');
  try {
    const data = await getHomeData();
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'The catalog is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
