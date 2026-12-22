/**
 * Bindings for the AKARI edge API.
 *
 * Catalog providers need no secrets: AniList, Kitsu, Cinemeta and the Internet Archive are
 * public, keyless APIs.
 */
export interface Env {
  /** Comma-separated browser origins allowed to call this API. Same-origin calls are always allowed. */
  CORS_ORIGINS?: string;
  /** Set to "false" to bypass the Cloudflare edge cache while debugging. */
  EDGE_CACHE?: string;
  /** Per-IP request budget used by the in-isolate fallback limiter. Keep in sync with the binding. */
  RATE_LIMIT_PER_MINUTE?: string;
  /**
   * Relay URL that forwards GraphQL requests to AniList (Cloudflare Worker IPs
   * are blocked by AniList directly). Defaults to the direct AniList endpoint.
   */
  ANILIST_RELAY_URL?: string;
  /**
   * Service binding to the `akari-kuhi` Worker. When present, AniList GraphQL
   * requests go through the binding instead of a public workers.dev fetch
   * (Cloudflare blocks Worker-to-Worker fetches on the same workers.dev zone).
   */
  KUHI_RELAY?: { fetch(input: string, init?: RequestInit): Promise<Response> };

  /** Optional Cloudflare Rate Limiting binding. When absent an in-isolate limiter is used. */
  RATE_LIMITER?: RateLimit;

  /** Optional R2 bucket used to cache converted WebVTT subtitle files. */
  SUBTITLE_CACHE?: R2Bucket;
}
