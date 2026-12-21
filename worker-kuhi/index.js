/**
 * akari-kuhi — stable edge proxy in front of the Kuhi stream service.
 *
 * Kuhi itself runs on an always-on container host (Render / Railway / Fly /
 * VPS). This Worker gives AKARI one stable HTTPS origin for both the JSON API
 * and the HLS proxy endpoints (/proxy_m3u8, /proxy_segment), with CORS and
 * Range/206 passthrough for hls.js.
 *
 * Configure the upstream with the KUHI_ORIGIN variable (or `wrangler secret put
 * KUHI_ORIGIN`). It must be an HTTPS origin with no path and no trailing slash.
 */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,HEAD,OPTIONS',
  'access-control-allow-headers': 'Range,Content-Type,Accept,Origin,Referer',
  'access-control-expose-headers': 'Content-Length,Content-Range,Accept-Ranges,Content-Type',
};

const PASSTHROUGH_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'cache-control',
  'expires',
  'last-modified',
  'etag',
];

function jsonError(message, status, extra = {}) {
  return new Response(JSON.stringify({ detail: message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...extra },
  });
}

function resolveOrigin(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (url.pathname !== '/' && url.pathname !== '') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonError('Method not allowed.', 405, { allow: 'GET, HEAD, OPTIONS' });
    }

    const origin = resolveOrigin(env.KUHI_ORIGIN);
    if (!origin) {
      return jsonError('KUHI_ORIGIN is not configured with a valid origin.', 500);
    }

    const url = new URL(request.url);
    const headers = new Headers();
    // Forward Range so segments can be fetched partially (206) by hls.js.
    const range = request.headers.get('range');
    if (range) headers.set('range', range);
    const accept = request.headers.get('accept');
    if (accept) headers.set('accept', accept);
    // Do NOT forward accept-encoding: letting the runtime negotiate and decode
    // upstream bodies avoids content-encoding / content-length mismatches.
    headers.set('user-agent', 'AKARI-kuhi-proxy/1.0');

    let resp;
    try {
      resp = await fetch(origin + url.pathname + url.search, { method: request.method, headers, redirect: 'follow' });
    } catch {
      return jsonError('The Kuhi stream service could not be reached.', 502);
    }

    const out = new Headers();
    for (const name of PASSTHROUGH_HEADERS) {
      const value = resp.headers.get(name);
      if (value) out.set(name, value);
    }
    for (const [key, value] of Object.entries(CORS)) out.set(key, value);
    if (!out.has('accept-ranges')) out.set('accept-ranges', 'bytes');

    if (request.method === 'HEAD') {
      const length = resp.headers.get('content-length');
      if (length) out.set('content-length', length);
      return new Response(null, { status: resp.status, headers: out });
    }
    // Stream the body through; response headers intentionally omit
    // content-encoding/content-length when the runtime decoded the body.
    if (resp.headers.get('content-encoding') === null) {
      const length = resp.headers.get('content-length');
      if (length) out.set('content-length', length);
    }
    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: out });
  },
};
