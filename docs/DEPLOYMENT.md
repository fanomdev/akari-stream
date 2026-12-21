# AKARI deployment guide

This guide covers the three pieces you own: **Supabase** (accounts and user library), **Cloudflare Worker** (edge catalog API), and **Vercel** (Next.js web tier). The app runs in guest-only mode with none of them; configure them in this order for the full stack.

> Values in angle brackets are placeholders. Never commit real keys. Nothing in this guide can be fully verified until you run it against your accounts.

---

## 1. Supabase — database, auth and RLS

1. Create a project at [supabase.com](https://supabase.com) and open **Project Settings → API** to note:
   - Project URL (`https://<project-ref>.supabase.co`)
   - `anon` public key
2. Apply the migration with either method:
   - **SQL Editor:** paste the contents of `supabase/migrations/20261220000100_akari_library.sql` and run it, or
   - **Supabase CLI:** `supabase link --project-ref <ref>` then `supabase db push`.
3. In **Authentication → URL Configuration** (Dashboard → Authentication → URL Configuration):
   - **Site URL:** `https://akari-stream.vercel.app` (or `http://localhost:3000` while testing locally)
   - **Redirect URLs:** add all four
     - `https://akari-stream.vercel.app/auth/callback`
     - `https://akari-stream.vercel.app/reset-password`
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/reset-password`
   If you use a custom domain or preview deployments, add `<origin>/auth/callback` and `<origin>/reset-password` for those origins too; otherwise Supabase falls back to the Site URL and the email link lands on the wrong host. The app uses PKCE and sends confirmation and recovery emails back to these paths. Supabase appends `?code=…` (or an error fragment), which `src/app/auth/callback/page.tsx` and `src/components/auth/ResetPasswordClient.tsx` handle.
4. In **Authentication → Providers → Email**, keep Email enabled and decide whether "Confirm email" is on. If enabled, `signUp` shows a "check your inbox" state; the confirmation link returns to `/auth/callback?next=…`.
5. In **Authentication → Email Templates** (optional), make sure the confirmation and recovery templates use `{{ .ConfirmationURL }}` so the redirect goes through Supabase's verify endpoint to your allow-listed URL.
6. Locally, set in `.env.local`:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   ```
7. Restart the dev server. `/api/health` should report `"supabasePublicConfig": true`.

### What the migration creates

| Object | Purpose |
| --- | --- |
| `profiles` | One row per user (`display_name`), created by trigger on `auth.users` insert and updated from `raw_user_meta_data.display_name` when changed. |
| `watchlists` | Saved titles, unique on `(user_id, content_id)`. |
| `playback_progress` | Resume points, unique on `(user_id, content_id, episode, source_id)`, non-negative second checks. |
| `watch_history` | Viewing history with progress, completion flag, source label and timestamp. |
| Triggers | `handle_new_user`, `handle_user_metadata_update`, `set_profile_updated_at` — all `security definer set search_path = ''`. |
| Grants | `anon`/`authenticated` privileges revoked broadly, then narrow per-table grants + column constraints; functions have execute revoked from `public`, `anon`, `authenticated`. |
| RLS | Enabled on all four tables. Policies allow only `auth.uid() = user_id` (and `auth.uid() = id` for profiles) for select/insert/update/delete. |

### RLS smoke test (after configuring)

Run these in the Supabase SQL editor or with two browser sessions:

```sql
-- 1) RLS must be enabled on all four tables
select tablename, rowsecurity from pg_tables
where schemaname = 'public'
  and tablename in ('profiles','watchlists','watch_history','playback_progress');
-- expect rowsecurity = true for every row

-- 2) Policies exist
select tablename, policyname, cmd from pg_policies
where schemaname = 'public' order by tablename, cmd;
```

Then, in the app:

1. Create account A, add a title to the watchlist and play part of an open film. Confirm the rows appear in the `watchlists` / `playback_progress` tables for user A.
2. In a private window create account B. Account B's watchlist must be empty and cannot read A's rows.
3. With the anon key and no session (e.g. `curl` against the REST endpoint `https://<ref>.supabase.co/rest/v1/watchlists?select=*` with `apikey: <anon>`), confirm the response is `[]` (or a permission error), never another user's rows.
4. Sign out and confirm `/profile` redirects to `/login?next=/profile`; `/watchlist` keeps the guest library in `localStorage`.

---

## 2. Cloudflare Worker — catalog API

The Worker does not need a database; it serves read-only catalog data from AniList, Cinemeta and the Internet Archive. No provider secrets are required.

1. Authenticate Wrangler:
   ```bash
   npx wrangler login
   ```
2. Review `worker/wrangler.toml`:
   - `name = "akari-api"` (change if you like; the URL becomes `https://akari-api.<subdomain>.workers.dev`)
   - `CORS_ORIGINS`: replace/add your production origin, comma-separated, **no trailing slashes required**:
     ```toml
     CORS_ORIGINS = "https://<your-domain>,http://localhost:3000"
     ```
     Requests without an `Origin` header (server-to-server from Next) are always allowed, and same-origin requests are allowed even if not listed.
   - `RATE_LIMIT_PER_MINUTE` and the `RATE_LIMITER` binding limit (default 120/min per key). Wrangler marks `[[unsafe.bindings]]` as experimental; it is supported by Wrangler 4.170.0 and the free plan. If your Wrangler version rejects it, delete that block — the isolate fallback still enforces `RATE_LIMIT_PER_MINUTE`.
3. (Optional) R2 cache for converted subtitles:
   ```bash
   npx wrangler r2 bucket create akari-subtitle-cache
   ```
   Uncomment the `[[r2_buckets]]` block at the bottom of `worker/wrangler.toml` and redeploy. Converted VTT is stored for seven days under `vtt/v1/<sha256>.vtt`.
4. Deploy:
   ```bash
   npm run worker:check     # dry-run bundle, no network needed
   npm run worker:deploy
   ```
   Or deploy from the dashboard by connecting the repository with root directory `akari` and build command `npx wrangler deploy --config worker/wrangler.toml`.
5. Verify:
   ```bash
   curl https://akari-api.<subdomain>.workers.dev/v1/health
   # features: movieMetadata, edgeCache, rateLimiter ("binding" or "isolate-fallback"), subtitleCache
   curl "https://akari-api.<subdomain>.workers.dev/v1/search?q=frieren&kind=anime"
   curl -i -H "Origin: https://evil.example" https://akari-api.<subdomain>.workers.dev/v1/health   # expect 403
   ```
   Watch logs with `npx wrangler tail --config worker/wrangler.toml`.

> Local dev note: `npm run worker:dev` starts workerd on `127.0.0.1:8787`. The `RATE_LIMITER` binding is logged as "remote" mode by Wrangler even locally; if the remote binding is unavailable, the isolate fallback is used automatically.

---

## 3. Kuhi streaming service + `akari-kuhi` Worker

Anime playback (`/watch/anime/[id]`) needs Kuhi, the Python streaming service in `../aniverse-next/kuhi`. It must run on an always-on container host with a stable HTTPS URL. A temporary `trycloudflare` tunnel is fine for a quick test but breaks whenever it restarts.

1. Deploy the `aniverse-next/kuhi` directory to one of the included configs (all use the same `Dockerfile`, which listens on `$PORT`, default 7860, and health-checks `/health`):
   - **Render:** Dashboard → New → Blueprint → point at `aniverse-next/kuhi` (`render.yaml`). Use a paid/always-on instance; free instances spin down when idle.
   - **Fly.io:** from `aniverse-next/kuhi`, `fly launch --no-deploy --copy-config` (edit `app` in `fly.toml`), then `fly deploy`.
   - **Railway:** New Project → Deploy from repo with root directory `aniverse-next/kuhi` (`railway.json`).
   - **Any VPS / Docker host:**
     ```bash
     cd aniverse-next/kuhi
     docker build -t kuhi .
     docker run -d --restart unless-stopped -p 7860:7860 kuhi
     ```
     Put HTTPS in front of it (Caddy, nginx, or the host's TLS proxy).
2. Wait until `curl https://<kuhi-host>/health` returns `{"status":"ok","service":"kuhi",...}`.
3. Point the `akari-kuhi` Worker at it (`worker-kuhi/` in this repo; deployed at `https://akari-kuhi.<your-subdomain>.workers.dev`). `KUHI_ORIGIN` is a Worker secret — an origin only (`https://<kuhi-host>`), no path, query, credentials or trailing slash:
   ```bash
   cd worker-kuhi
   npx wrangler secret put KUHI_ORIGIN     # paste https://<kuhi-host>
   npx wrangler deploy
   ```
   `worker-kuhi/wrangler.toml` deliberately has no `KUHI_ORIGIN` var: a plain var would overwrite the secret on the next `wrangler deploy`. Don't commit the real URL there; keep it in the Worker secret.
   The same Worker also exposes `/anilist` (`GET`/`POST`), which Kuhi forwards to `https://graphql.anilist.co`. AniList blocks Cloudflare egress IPs, so the catalog Worker and Pages read `ANILIST_RELAY_URL=https://akari-kuhi.<your-subdomain>.workers.dev/anilist` (set in `worker/wrangler.toml`, `wrangler.jsonc` and the Pages project env vars). Kuhi must be reachable for episode counts to come from AniList; without it they fall back to Kitsu.
4. Verify the whole chain through the Worker:
   ```bash
   curl https://akari-kuhi.<your-subdomain>.workers.dev/health
   curl -X POST https://akari-kuhi.<your-subdomain>.workers.dev/anilist \
     -H 'Content-Type: application/json' \
     -d '{"query":"query($id:Int){ Media(id:$id,type:ANIME){ episodes } }","variables":{"id":16498}}'
   # expect {"data":{"Media":{"episodes":25}}}
   curl "https://akari-kuhi.<your-subdomain>.workers.dev/anime/extract/16498?e=1&type=sub" | head -c 400
   # expect JSON with "provider": "anizone" (or another provider) and "type": "hls" streams
   ```
5. `KUHI_API_URL` on Vercel stays `https://akari-kuhi.<your-subdomain>.workers.dev`. Moving Kuhi to another host only means updating `KUHI_ORIGIN` on the Worker — no Vercel redeploy. Alternatively, set `KUHI_API_URL` on Vercel directly to `https://<kuhi-host>` and skip the Worker.
6. If Kuhi answers but playback fails, check `GET /api/health` on the site: `features.kuhi.mode` is `remote` in production and `reachable` must be `true`.

Notes:
- The container runs one uvicorn worker on purpose: provider latency tables and caches are per-process.
- Kuhi's playlist proxy rewrites `#EXT-X-MEDIA`, `#EXT-X-KEY`, `#EXT-X-MAP` and variant/segment URIs and supports `Range`/`206`; the Worker forwards both. If a stream 404s on an audio rendition, make sure both the Kuhi container and `akari-kuhi` Worker are on the current versions.
- `anizone`, `anikoto`, `reanime` are used as automatic HLS fallbacks by AKARI when Kuhi's race only returns DASH.

---

## 4. Cloudflare Pages — Next.js web tier (primary)

AKARI is deployed to **Cloudflare Pages** (project `akari-stream`, `https://akari-stream.pages.dev`) with [`@opennextjs/cloudflare`](https://opennext.js.org/cloudflare). `akari.pages.dev` is already owned by another Cloudflare account (pages.dev names are globally unique), so the project uses the `-stream` suffix; visitors use the custom domain `https://akari.devs.surf`.

The build is a standard OpenNext build (`.open-next`), then `scripts/prepare-pages.mjs` assembles `.pages-out/`: static assets at the root, and the OpenNext worker under `_worker.js/` (Pages advanced mode). Its generated `index.js` serves static files through the Pages `ASSETS` binding, forwards everything else to Next, and installs a `require` shim from `node:module` — the Pages production bundler leaves bare `require("node:...")` calls in Next's CJS chunks, unlike `wrangler deploy` / local dev. ISR pages and the Next data cache live in the KV namespace `NEXT_INC_CACHE_KV` (id in `wrangler.jsonc`); stale pages revalidate with the `direct` queue (`open-next.config.ts`).

1. Authenticate wrangler (`npx wrangler login`). The cache namespace and Pages project already exist (`wrangler pages project list`); if recreating from scratch:
   ```bash
   npx wrangler kv namespace create akari-opennext-cache   # id -> wrangler.jsonc
   npx wrangler pages project create akari-stream --production-branch=main --force
   ```
2. Put the server-only values in `.env.production.local` (gitignored; read at build time):
   ```bash
   NEXT_PUBLIC_SITE_URL=https://akari.devs.surf
   AKARI_API_URL=https://akari-api.fanomdev.workers.dev
   KUHI_API_URL=https://akari-kuhi.fanomdev.workers.dev
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   ```
   `AKARI_API_URL`, `KUHI_API_URL` and `NEXT_PUBLIC_SITE_URL` are also declared in `wrangler.jsonc` `vars`.
3. Push the two Supabase values as Pages secrets so the runtime `/sb/*` middleware proxy can read them:
   ```bash
   npx wrangler pages secret put NEXT_PUBLIC_SUPABASE_URL --project-name akari-stream
   npx wrangler pages secret put NEXT_PUBLIC_SUPABASE_ANON_KEY --project-name akari-stream
   ```
4. Build, deploy and verify:
   ```bash
   npm run cf:pages:build      # opennextjs-cloudflare build && node scripts/prepare-pages.mjs
   npm run cf:pages:deploy     # node scripts/prepare-pages.mjs && wrangler pages deploy .pages-out --branch main
   curl https://akari-stream.pages.dev/api/health
   curl https://akari-stream.pages.dev/sb/auth/v1/health
   ```
   `npx wrangler pages dev .pages-out --port 8792` serves the same output locally (advanced-mode worker + `ASSETS`).
5. Add the site origin (`https://akari.devs.surf`, plus `https://akari-stream.pages.dev` while testing) to Supabase **Authentication → URL Configuration → Redirect URLs** (`/auth/callback`, `/reset-password`).
6. Custom domain: `akari.devs.surf` is attached to the Pages project (`akari-stream`). `devs.surf` DNS is at Spaceship: set `akari` as a **CNAME** to `akari-stream.pages.dev` (replace the old `vercel-dns-017.com` CNAME). Pages issues the TLS certificate once the CNAME resolves (`validation_data.method = http`).
7. Changing a `NEXT_PUBLIC_*` value requires `npm run cf:pages:build && npm run cf:pages:deploy` (inlined at build time) and re-running `wrangler pages secret put` for the runtime copy.

The same OpenNext build can also be deployed as a Cloudflare **Worker** backup, `akari` (`https://akari.fanomdev.workers.dev`): `npx wrangler deploy -c wrangler.worker.jsonc` (uses `.open-next/` assets + `WORKER_SELF_REFERENCE`). `wrangler.jsonc` is the Pages config; `wrangler.worker.jsonc` is the Worker one.

---

## 4c. Vercel — alternative Next.js web tier

1. Import the repository into Vercel. If the repository root is a parent of `akari/`, set **Root Directory** to `akari`. Framework preset: Next.js. Node.js 22.x.
2. Add environment variables (Production, Preview and Development as appropriate):

   | Name | Value | Notes |
   | --- | --- | --- |
   | `AKARI_API_URL` | `https://akari-api.<subdomain>.workers.dev` | Origin only, HTTPS, no path. |
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | Optional; public. |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `<anon-key>` | Optional; public. |
   | `KUHI_API_URL` | `https://akari-kuhi.<your-subdomain>.workers.dev` | Origin only. Server-only; used by `/api/anime/streams`, `/api/health` and the watch page. Omit for local dev (defaults to `http://127.0.0.1:9797`). |

3. Deploy, then verify:
   ```bash
   curl https://akari-stream.vercel.app/api/health
   # expect "apiBackend":"cloudflare-worker", "supabasePublicConfig":true,
   # and features.kuhi = { configured:true, mode:"remote", reachable:true, status:200 }
   curl -I "https://<your-domain>/api/search?q=sintel&kind=movie"
   # expect x-akari-backend: cloudflare-worker
   curl "https://<your-domain>/api/anime/streams?id=kitsu-7442&episode=1&type=sub" | head -c 600
   # expect 200 JSON with sources[].url pointing at https://akari-kuhi.../proxy_m3u8?url=…
   ```
4. Update the Worker's `CORS_ORIGINS` with `https://<your-domain>` and redeploy the Worker if browsers will call it directly. (The Next server and its `/api/*` proxy call the Worker server-to-server, so they are not affected by CORS.)
5. Add your Vercel preview/production URLs to Supabase **Redirect URLs** (for preview deployments, either add each preview origin or use a wildcard where your plan supports it).
6. Redeploy after changing any `NEXT_PUBLIC_*` variable, since those are inlined at build time.

---

## 5. Post-deploy checklist

- [ ] `GET /v1/health` on the Worker shows the feature flags you expect.
- [ ] `GET https://akari-kuhi.<your-subdomain>.workers.dev/health` returns `{"status":"ok","service":"kuhi",...}`.
- [ ] `GET /api/health` on the site shows `apiBackend: "cloudflare-worker"`, `supabasePublicConfig: true`, and `features.kuhi.reachable: true` with `mode: "remote"`.
- [ ] `/api/search?q=dune&kind=movie` returns `cm-tt…` titles; `/api/detail?kind=movie&id=ia-sintel` returns playable `archive.org` MP4s.
- [ ] `/watch/anime/kitsu-7442` episode 1 plays in a browser (video advances, not stuck on "HLS could not be played"); audio is audible and seeking works. The network tab shows `…/proxy_m3u8` playlists 200 and `/proxy_segment` responses 200/206.
- [ ] A public-domain film (e.g. `/watch/movie/ia-sintel`) plays; a mainstream film shows the VidSrc embed with the "Embed didn't start?" fallback (Reload / Open on provider) after 12 s if blocked.
- [ ] Auth: sign-up confirmation, magic link recovery and password update redirect to `https://akari-stream.vercel.app/auth/callback` and `/reset-password` (not `localhost`); sign out, then `/profile` redirects to `/login?next=/profile`.
- [ ] Home shows anime rails (Kitsu/AniList) and film rails from the open-film catalog.
- [ ] Search returns anime for "frieren", open films for "sintel"/"big buck", and Cinemeta results for a mainstream title like "dune".
- [ ] `/anime/<real id>` shows details, episode guide, official links, trailer if supplied.
- [ ] `/movie/ia-sintel` → "Watch the film" → `/watch/movie/ia-sintel` plays, saves progress, resumes after reload.
- [ ] `/movie/ia-cosmos-laundromat` shows subtitle tracks; the player exposes captions; `/api/subtitles?src=<allow-listed archive SRT>` returns `text/vtt`.
- [ ] `/anime/abc`, `/movie/ia-nope`, `/watch/movie/ia-nope` and unknown paths return HTTP 404.
- [ ] Guest: add to watchlist, remove, clear (confirmation), reload — state persists.
- [ ] Sign up / confirm email / sign in / reset password / update password / sign out all work and redirect through `/auth/callback`.
- [ ] Two different accounts cannot see each other's library rows (RLS check above).
- [ ] `X-Akari-Backend` header present on `/api/*` responses from the deployed site.
- [ ] CORS: `Origin: https://evil.example` to the Worker returns 403; your site origin is echoed in `Access-Control-Allow-Origin`.
- [ ] Rate limit: exceeding the configured per-minute budget returns 429 with `Retry-After`.

## 6. Security notes

- Only `NEXT_PUBLIC_*` values are shipped to the browser. `AKARI_API_URL` is server-side only.
- `AKARI_API_URL` is validated to be an origin-only URL and must be HTTPS outside local development; upstream request paths are fixed by the caller, so user input cannot change the Worker host or path.
- The subtitle endpoint is an SSRF boundary: it accepts only `https://archive.org/download/…` URLs ending in `.srt`/`.vtt`, rejects credentials/ports/traversal, does not follow redirects, enforces a 512 KiB streamed cap, verifies the body looks like subtitles or WebVTT, and strips `<script>` blocks.
- Worker responses carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and a restrictive CSP. Cached catalog copies are origin-neutral; CORS headers are applied after cache retrieval so one origin's response is never replayed to another.
- User library data is never stored in the Worker; Supabase RLS policies and narrow table grants are the enforcement layer.
- API errors return generic messages; details are logged server-side only.

## 7. Rotating secrets

- Supabase anon key: rotate in the Supabase dashboard, update Vercel env and `.env.local`, then redeploy (it is inlined at build time).
- If a Supabase service-role key is ever created, keep it out of this project entirely; AKARI never needs it.
- If the Supabase anon key or any Cloudflare API token / wrangler OAuth login was ever pasted into chat, a shell history shared with others, or a screen share, rotate it: Supabase Dashboard → Project Settings → API → reset anon key; Cloudflare Dashboard → My Profile → API Tokens → Roll/Delete, then `npx wrangler login` again.
- `KUHI_ORIGIN` is not a credential but can be rotated like any Worker secret with `cd worker-kuhi && npx wrangler secret put KUHI_ORIGIN && npx wrangler deploy`.
- The temporary `trycloudflare.com` tunnel URL is ephemeral and public; don't treat it as a secret or rely on it in production. Stop local `cloudflared` processes once the permanent Kuhi host is live.
