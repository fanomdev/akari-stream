/**
 * Server-side access to the Cloudflare Worker catalog API.
 *
 * When AKARI_API_URL is set, server-rendered pages and the Next.js API routes
 * treat the Worker as the primary catalog backend. Without it, AKARI falls back
 * to the same shared catalog code running inside Next.js.
 */

export class WorkerBackendError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkerBackendError';
    this.status = status;
  }
}

export function workerBackendEnabled(): boolean {
  return Boolean(process.env.AKARI_API_URL?.trim());
}

export function resolveWorkerBase(): string {
  const raw = process.env.AKARI_API_URL?.trim();
  if (!raw) throw new WorkerBackendError('AKARI_API_URL is not configured.', 500);

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WorkerBackendError('AKARI_API_URL is not a valid URL.', 500);
  }

  const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(url.hostname);
  const httpAllowed = url.protocol === 'http:' && (isLocal || process.env.NODE_ENV !== 'production');
  if (url.protocol !== 'https:' && !httpAllowed) {
    throw new WorkerBackendError('AKARI_API_URL must use HTTPS outside local development.', 500);
  }
  if (url.username || url.password) {
    throw new WorkerBackendError('AKARI_API_URL must not contain credentials.', 500);
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new WorkerBackendError('AKARI_API_URL must point to the Worker origin only (no path).', 500);
  }
  return url.origin;
}

interface WorkerFetchOptions {
  timeoutMs?: number;
  /** Next.js data-cache lifetime in seconds. Omit for uncached requests. */
  revalidate?: number;
}

export async function fetchWorkerJson<T>(
  path: string,
  params?: Record<string, string | number | null | undefined>,
  options: WorkerFetchOptions = {},
): Promise<T> {
  const target = new URL(path, resolveWorkerBase());
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== null && value !== undefined && value !== '') target.searchParams.set(key, String(value));
    }
  }

  let response: Response;
  try {
    response = await fetch(target, {
      headers: { Accept: 'application/json', 'User-Agent': 'AKARI-web/1.0' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 16_000),
      ...(options.revalidate ? { next: { revalidate: options.revalidate } } : { cache: 'no-store' as const }),
    });
  } catch {
    throw new WorkerBackendError('The AKARI catalog service could not be reached.', 503);
  }

  if (!response.ok) {
    let message = `The AKARI catalog service returned ${response.status}.`;
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error;
    } catch {
      // Keep the generic status message if the body is not JSON.
    }
    throw new WorkerBackendError(message, response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new WorkerBackendError('The AKARI catalog service returned an unreadable response.', 502);
  }
}
