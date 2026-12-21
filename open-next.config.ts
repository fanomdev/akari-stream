import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import kvIncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache';

// AKARI runs on Cloudflare Workers via OpenNext. ISR pages (/, /anime/[id],
// /movie/[id]) and the Next data cache are stored in the KV namespace bound as
// NEXT_INC_CACHE_KV (see wrangler.jsonc).
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
});
