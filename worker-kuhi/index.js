/**
 * akari-kuhi — stable edge proxy in front of the Kuhi stream service.
 *
 * Kuhi itself runs on an always-on container host (Render / Railway / Fly /
 * VPS). This Worker gives AKARI one stable HTTPS origin for both the JSON API
 * and the HLS proxy endpoints (/proxy_m3u8, /proxy_segment), with CORS and
 * Range/206 passthrough for hls.js.
 *
 * It also reverse-proxies the third-party embed players (MegaVid, MegaPlay,
 * Anixo) under /e/<host>/<path> so their iframe page, API calls and video
 * segments are fetched from this Worker (Cloudflare) instead of directly from
 * the browser. Only allowlisted provider domains can be proxied.
 *
 * Configure the upstream with the KUHI_ORIGIN variable (or `wrangler secret put
 * KUHI_ORIGIN`). It must be an HTTPS origin with no path and no trailing slash.
 */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,HEAD,POST,OPTIONS',
  'access-control-allow-headers': 'Range,Content-Type,Accept,Origin,Referer',
  'access-control-expose-headers': 'Content-Length,Content-Range,Accept-Ranges,Content-Type,Content-Disposition',
};

const PASSTHROUGH_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'cache-control',
  'expires',
  'last-modified',
  'etag',
  'content-disposition',
];

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Domains the embed proxy is allowed to fetch (exact host or any subdomain).
const EMBED_DOMAINS = ['megavid.buzz', 'megaplay.buzz', 'anixo.buzz'];
const EMBED_HOST_ALT = EMBED_DOMAINS.map((d) => d.replace(/\./g, '\\.')).join('|');

const ABS_URL_RE = new RegExp(
  `https?:\\/\\/((?:[a-z0-9-]+\\.)*(?:${EMBED_HOST_ALT}))((?:\\/[^\\s"'\`<>)]*)?)`,
  'gi',
);
const ESC_ABS_URL_RE = new RegExp(
  `https?:\\\\/\\\\/((?:[a-z0-9-]+\\.)*(?:${EMBED_HOST_ALT}))((?:\\\\/[^\\s"'\`<>)]*)?)`,
  'gi',
);
const PROTO_REL_RE = new RegExp(
  `(?<![:\\w/])\\/\\/((?:[a-z0-9-]+\\.)*(?:${EMBED_HOST_ALT}))((?:\\/[^\\s"'\`<>)]*)?)`,
  'gi',
);
const ESC_PROTO_REL_RE = new RegExp(
  `(?<![:\\\\\\w/])\\\\/\\\\/((?:[a-z0-9-]+\\.)*(?:${EMBED_HOST_ALT}))((?:\\\\/[^\\s"'\`<>)]*)?)`,
  'gi',
);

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

function embedHostAllowed(host) {
  const h = String(host || '').toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(h) || h.includes('..')) return false;
  return EMBED_DOMAINS.some((d) => h === d || h.endsWith('.' + d));
}

/** Rewrite absolute + protocol-relative provider URLs to /e/<host>/... paths. */
function rewriteEmbedUrls(text) {
  let out = text
    .replace(ABS_URL_RE, (_m, host, path) => `/e/${host.toLowerCase()}${path || ''}`)
    .replace(PROTO_REL_RE, (_m, host, path) => `/e/${host.toLowerCase()}${path || ''}`);
  if (out.includes('\\/')) {
    out = out
      .replace(ESC_ABS_URL_RE, (_m, host, path) => `/e/${host.toLowerCase()}${(path || '').replace(/\\\//g, '/')}`)
      .replace(ESC_PROTO_REL_RE, (_m, host, path) => `/e/${host.toLowerCase()}${(path || '').replace(/\\\//g, '/')}`);
  }
  return out;
}

/** Rewrite an HLS playlist so child playlists/segments/keys stay on the proxy. */
function rewritePlaylist(text, currentHost) {
  const prefix = `/e/${currentHost.toLowerCase()}/`;
  return text
    .split(/\r?\n/)
    .map((line) => {
      let out = rewriteEmbedUrls(line);
      out = out.replace(/(^|URI=["'])\/(?!\/|e\/)/g, (_m, pre) => `${pre}${prefix}`);
      return out;
    })
    .join('\n');
}

async function handleEmbed(request, url, host, rest) {
  if (!embedHostAllowed(host)) {
    return jsonError('Embed host is not allowed.', 403);
  }
  // Guard against a script that concatenates the proxy prefix twice
  // (e.g. /e/megaplay.buzz/e/megaplay.buzz/stream/...).
  const dup = rest.match(/^\/e\/([a-z0-9.-]+)(\/.*)$/i);
  if (dup && embedHostAllowed(dup[1]) && dup[1].toLowerCase() === host) {
    rest = dup[2];
  }

  const upstreamUrl = `https://${host}${rest}${url.search}`;
  const upstreamHeaders = new Headers();
  upstreamHeaders.set('user-agent', BROWSER_UA);
  upstreamHeaders.set('accept-language', 'en-US,en;q=0.9');
  const accept = request.headers.get('accept');
  upstreamHeaders.set('accept', accept || '*/*');
  const range = request.headers.get('range');
  if (range) upstreamHeaders.set('range', range);
  const contentTypeIn = request.headers.get('content-type');
  if (contentTypeIn) upstreamHeaders.set('content-type', contentTypeIn);
  upstreamHeaders.set('referer', `https://${host}/`);
  upstreamHeaders.set('origin', `https://${host}`);

  let body;
  if (request.method === 'POST') {
    try {
      body = await request.arrayBuffer();
    } catch {
      return jsonError('Could not read the request body.', 400);
    }
  }

  let resp;
  try {
    resp = await fetch(upstreamUrl, {
      method: request.method,
      headers: upstreamHeaders,
      body,
      redirect: 'follow',
    });
  } catch {
    return jsonError('The embed provider could not be reached.', 502);
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const pathLower = rest.toLowerCase();
  const isHtml = contentType.includes('text/html');
  const isJs = contentType.includes('javascript') || contentType.includes('ecmascript') || /\.m?js(\?|$)/.test(pathLower);
  const isCss = contentType.includes('text/css') || /\.css(\?|$)/.test(pathLower);
  const isJson = contentType.includes('json');
  const isPlaylist = contentType.includes('mpegurl') || /\.m3u8(\?|$)/.test(pathLower);
  const isTextRewrite = request.method !== 'HEAD' && (isHtml || isJs || isCss || isJson || isPlaylist);

  const out = new Headers();

  if (!isTextRewrite) {
    // Binary passthrough: video segments, images, fonts, subtitles, etc.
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
    if (resp.headers.get('content-encoding') === null) {
      const length = resp.headers.get('content-length');
      if (length) out.set('content-length', length);
    }
    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: out });
  }

  let text;
  try {
    text = await resp.text();
  } catch {
    return jsonError('The embed provider returned an unreadable response.', 502);
  }

  if (isPlaylist) {
    text = rewritePlaylist(text, host);
  } else {
    // Only rewrite absolute / protocol-relative provider URLs. Root-relative
    // paths stay untouched and are resolved by the worker's Referer fallback,
    // so scripts that concatenate base paths (e.g. base + "/jwplayer/x.js")
    // keep working.
    text = rewriteEmbedUrls(text);
  }

  out.set('content-type', resp.headers.get('content-type') || 'text/plain; charset=utf-8');
  out.set('cache-control', isPlaylist || isJson || isHtml || isJs ? 'no-store' : (resp.headers.get('cache-control') || 'no-store'));
  for (const [key, value] of Object.entries(CORS)) out.set(key, value);

  if (request.method === 'HEAD') {
    out.set('content-length', String(new TextEncoder().encode(text).byteLength));
    return new Response(null, { status: resp.status, headers: out });
  }
  return new Response(text, { status: resp.status, statusText: resp.statusText, headers: out });
}

/**
 * Resolve a bare root-relative path (e.g. /lib/app.js, /ani/21/1/sub/source)
 * against the embed provider recorded in the same-origin Referer URL
 * (`/e/<host>/...`). Returns { host, rest } or null.
 */
function embedFromReferer(request, url) {
  const ref = request.headers.get('referer');
  if (!ref) return null;
  let refUrl;
  try {
    refUrl = new URL(ref);
  } catch {
    return null;
  }
  if (refUrl.origin !== url.origin) return null;
  const match = refUrl.pathname.match(/^\/e\/([^/]+)(\/|$)/);
  if (!match || !embedHostAllowed(match[1])) return null;
  return { host: match[1].toLowerCase(), rest: url.pathname + url.search };
}

async function handleKuhi(request, env, url) {
  const origin = resolveOrigin(env.KUHI_ORIGIN);
  if (!origin) {
    return jsonError('KUHI_ORIGIN is not configured with a valid origin.', 500);
  }

  const headers = new Headers();
  // Forward Range so segments can be fetched partially (206) by hls.js.
  const range = request.headers.get('range');
  if (range) headers.set('range', range);
  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  // Do NOT forward accept-encoding: letting the runtime negotiate and decode
  // upstream bodies avoids content-encoding / content-length mismatches.
  headers.set('user-agent', 'AKARI-kuhi-proxy/1.0');

  let body;
  if (request.method === 'POST') {
    try {
      body = await request.arrayBuffer();
    } catch {
      return jsonError('Could not read the request body.', 400);
    }
  }

  let resp;
  try {
    resp = await fetch(origin + url.pathname + url.search, { method: request.method, headers, body, redirect: 'follow' });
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
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    const url = new URL(request.url);

    if (url.pathname.startsWith('/e/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'POST') {
        return jsonError('Method not allowed.', 405, { allow: 'GET, HEAD, POST, OPTIONS' });
      }
      const after = url.pathname.slice(3);
      const slash = after.indexOf('/');
      const host = (slash === -1 ? after : after.slice(0, slash)).toLowerCase();
      const rest = slash === -1 ? '/' : after.slice(slash);
      return handleEmbed(request, url, host, rest);
    }

    // Bare root-relative request coming from inside a proxied embed page.
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'POST') {
      const fromEmbed = embedFromReferer(request, url);
      if (fromEmbed) {
        return handleEmbed(request, url, fromEmbed.host, fromEmbed.rest);
      }
    }

    // POST is only forwarded for the AniList GraphQL relay (/anilist), which
    // Kuhi forwards to https://graphql.anilist.co from its own egress IP.
    const isAnilistRelay = url.pathname === '/anilist';
    const methodAllowed =
      request.method === 'GET' ||
      request.method === 'HEAD' ||
      (isAnilistRelay && request.method === 'POST');
    if (!methodAllowed) {
      return jsonError('Method not allowed.', 405, { allow: 'GET, HEAD, OPTIONS' });
    }
    return handleKuhi(request, env, url);
  },
};
