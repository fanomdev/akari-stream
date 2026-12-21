import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import kvIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache';

// AKARI runs on Cloudflare (Pages advanced-mode worker, plus a Worker backup)
// via OpenNext. ISR pages (/, /anime/[id], /movie/[id]) and the Next data
// cache are stored in the KV namespace bound as NEXT_INC_CACHE_KV (see
// wrangler.jsonc). Stale pages are revalidated with the "direct" queue, which
// issues an internal request — no service binding is needed, so the same
// build works on both Pages and Workers.
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  queue: 'direct',
});
