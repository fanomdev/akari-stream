import { NextResponse } from 'next/server';
import { resolveWorkerBase, workerBackendEnabled } from '@/lib/backend';
import { isKuhiConfigured, isLocalKuhiBase, kuhiBase } from '@/lib/providers/kuhi';

export const dynamic = 'force-dynamic';

interface Probe {
  reachable: boolean;
  status: number | null;
  error?: string;
}

async function probe(url: string, timeoutMs = 3000): Promise<Probe> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI-health/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    return { reachable: response.ok, status: response.status };
  } catch (error) {
    return { reachable: false, status: null, error: (error as Error)?.name || 'Error' };
  }
}

function hostOf(base: string | null): string | null {
  if (!base) return null;
  try {
    return new URL(base).host;
  } catch {
    return null;
  }
}

export async function GET() {
  const workerBackend = workerBackendEnabled();
  let workerBase: string | null = null;
  try {
    workerBase = workerBackend ? resolveWorkerBase() : null;
  } catch {
    workerBase = null;
  }

  let kuhi: { configured: boolean; base: string | null; mode: string | null; reachable: boolean; status: number | null; error?: string };
  try {
    const base = kuhiBase();
    const configured = isKuhiConfigured();
    const kuhiProbe = await probe(`${base}/health`);
    kuhi = {
      configured,
      base: hostOf(base),
      mode: configured ? (isLocalKuhiBase(base) ? 'local' : 'remote') : 'default-local',
      ...kuhiProbe,
    };
  } catch (error) {
    kuhi = {
      configured: false,
      base: null,
      mode: null,
      reachable: false,
      status: null,
      error: error instanceof Error ? error.message : 'invalid Kuhi URL',
    };
  }

  const workerProbe = workerBase ? await probe(`${workerBase}/v1/health`) : null;

  return NextResponse.json(
    {
      status: 'ok',
      service: 'akari-web',
      timestamp: new Date().toISOString(),
      features: {
        apiBackend: workerBackend ? 'cloudflare-worker' : 'next-local',
        apiBase: hostOf(workerBase),
        apiReachable: workerProbe ? workerProbe.reachable : null,
        movieMetadata: 'Cinemeta',
        supabasePublicConfig: Boolean(
          process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
        ),
        kuhi,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
