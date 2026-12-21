import { NextResponse, type NextRequest } from 'next/server';

/**
 * Same-origin proxy for Supabase Auth + REST (/sb/*).
 *
 * Keeps the project URL and anon/publishable key out of the browser bundle and
 * the Network panel: the client talks to `${origin}/sb/...` with a placeholder
 * key, and this middleware swaps in the real `apikey` header (and the anon
 * bearer for unauthenticated calls) before forwarding to Supabase.
 */
export const config = {
  // /sb/* is the Supabase proxy; everything else passes through the edge
  // middleware only so AI crawlers can be turned away before a Vercel
  // Function is invoked (each uncached page render is billed as Fast Origin
  // Transfer). Static assets are excluded to keep the matcher cheap.
  matcher: [
    '/sb/:path*',
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|og-image|robots.txt|sitemap.xml).*)',
  ],
};

/**
 * Crawlers that walk every catalogue id and force a cold ISR render per URL.
 * Search-engine crawlers are intentionally NOT listed so indexing still works.
 */
const BLOCKED_CRAWLER = /(claudebot|claude-web|anthropic-ai|gptbot|chatgpt-user|oai-searchbot|ccbot|bytespider|amazonbot|applebot-extended|google-extended|perplexitybot|meta-externalagent|facebookbot|cohere-ai|diffbot|imagesiftbot|youbot|pangu)/i;

// Must match PLACEHOLDER_KEY in src/lib/supabase.ts.
const PLACEHOLDER_KEY = 'akari-public';

function upstreamConfig(): { url: string; key: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;
  return { url, key };
}

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
]);

export async function middleware(request: NextRequest) {
  const incomingPath = new URL(request.url).pathname;
  if (!incomingPath.startsWith('/sb')) {
    const ua = request.headers.get('user-agent') || '';
    if (BLOCKED_CRAWLER.test(ua)) {
      return new NextResponse('Crawler access is not allowed on dynamic catalogue routes.', {
        status: 403,
        headers: { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'public, max-age=86400' },
      });
    }
    return NextResponse.next();
  }

  const configValue = upstreamConfig();
  if (!configValue) {
    return NextResponse.json({ message: 'Accounts are not configured on this deployment.' }, { status: 503 });
  }

  const incoming = new URL(request.url);
  const path = incoming.pathname.replace(/^\/sb(?=\/|$)/, '') || '/';
  const target = new URL(`${configValue.url}${path}${incoming.search}`);

  const headers = new Headers();
  request.headers.forEach((value, name) => {
    const lower = name.toLowerCase();
    if (lower === 'host' || lower === 'cookie' || lower === 'origin' || lower === 'referer' || lower === 'content-length') return;
    if (HOP_BY_HOP.has(lower)) return;
    headers.set(name, value);
  });
  headers.set('apikey', configValue.key);
  const authorization = headers.get('authorization');
  if (!authorization || authorization === `Bearer ${PLACEHOLDER_KEY}`) {
    headers.set('authorization', `Bearer ${configValue.key}`);
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
    cache: 'no-store',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, init);
  } catch {
    return NextResponse.json({ message: 'Accounts service is temporarily unreachable.' }, { status: 502 });
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    const lower = name.toLowerCase();
    if (HOP_BY_HOP.has(lower) || lower === 'set-cookie' || lower === 'content-security-policy') return;
    responseHeaders.set(name, value);
  });
  const cookies = typeof upstream.headers.getSetCookie === 'function' ? upstream.headers.getSetCookie() : [];
  for (const cookie of cookies) responseHeaders.append('set-cookie', cookie);

  return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
}
