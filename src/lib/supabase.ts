import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client.
 *
 * The project URL and API key never reach the browser bundle: every request
 * goes to the same-origin `/sb/*` proxy (src/middleware.ts), which injects the
 * real `apikey` header and forwards to Supabase on the server. `createClient`
 * still needs a syntactically valid URL and a non-empty key locally, so we use
 * the site origin and a placeholder that the proxy replaces.
 */
const PROXY_PATH = '/sb';
const PLACEHOLDER_KEY = 'akari-public';

// Build-time flag derived in next.config.ts (a boolean string, not the key).
const CONFIGURED = process.env.SUPABASE_ENABLED === '1';

function proxyBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${PROXY_PATH}`;
  }
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  return `${origin}${PROXY_PATH}`;
}

let browserClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return CONFIGURED;
}

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured. Set the server Supabase environment variables and redeploy.');
  }
  if (!browserClient) {
    browserClient = createClient(proxyBaseUrl(), PLACEHOLDER_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  }
  return browserClient;
}
