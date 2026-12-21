<p align="center">
  <img src="docs/art.jpg" alt="AKARI homepage — tonight's feature, trending anime and the navigation bar" width="100%">
</p>

<h1 align="center">AKARI 灯り</h1>

A late-night cinema for anime discovery and open-license film. AKARI is a production-minded catalog and streaming web app: browse and search anime and films, read rich detail pages, watch verified Creative Commons films in a real player, and keep a watchlist and viewing progress — as a guest or with an account.

- **Frontend:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS
- **Edge API:** Cloudflare Worker (`worker/`) with Cache API, rate limiting, CORS allowlist and optional R2 subtitle cache
- **Data / auth:** Kitsu JSON:API (primary anime catalogue, episode guides and official watch links; AniList is the fallback), Cinemeta (mainstream film metadata), Internet Archive (open films), Stremio + Torrentio addon (movie stream backend resolved by the Cloudflare Worker), optional Supabase (Postgres, Auth, RLS)

## Quick start

Requires Node **22.12+** (Wrangler 4.170.0 does not run on older Node releases).

```bash
npm install
cp .env.example .env.local     # optional — the app runs without any env vars
npm run dev                    # http://localhost:3000
```

That runs everything in-process with the guest library stored in `localStorage`. No keys are needed to browse, search, open detail pages or watch the open films.

### Running with the Cloudflare Worker backend

Terminal 1 — Worker on `http://127.0.0.1:8787`:

```bash
npm run worker:dev
```

Terminal 2 — Next.js pointed at the Worker:

```bash
# .env.local
AKARI_API_URL=http://127.0.0.1:8787
```

```bash
npm run dev
curl http://localhost:3000/api/health
# "apiBackend":"cloudflare-worker"
```

Responses from the Next API routes then carry `X-Akari-Backend: cloudflare-worker` and the upstream `X-Akari-Upstream-Cache` (MISS/HIT). Server-rendered pages also load through `src/lib/catalog-server.ts` → Worker `/v1/*`.

## What's in the app

| Area | Route | Notes |
| --- | --- | --- |
| Home | `/` | Hero carousel + trending anime, popular anime, latest episodes, updated anime, trending films, popular films, recently added films, recommended |
| Anime / Films | `/anime`, `/movies` | Server-rendered first page + interactive filters (genre, year, format, sort), pagination / load more, URL-synced state |
| Search | `/search` | Server-rendered results + client explorer; header command palette with debounced suggestions, keyboard navigation |
| Detail | `/anime/[id]`, `/movie/[id]` | Poster/backdrop, facts, synopsis, genres, official streaming links, trailer embed, episode guide (anime), relations/recommendations, licence and attribution (open films) |
| Player | `/watch/movie/[id]` | Custom theatre player for verified MP4/HLS sources, source switching (`?source=` deep link), subtitle tracks where supplied, progress saving/resume, keyboard controls, PiP/fullscreen |
| Library | `/watchlist` | Continue watching rows with progress, watch again, remove, clear history / clear watchlist (two-step confirm), saved titles |
| Account | `/login`, `/auth/callback`, `/reset-password`, `/profile` | Sign in, sign up, email confirmation callback, password recovery, display name and password update, sign out, clear library |

The upper dock (`Home · Anime · Movies · Search · Watchlist · Login/Profile`) is keyboard accessible and includes a compact mobile layout. Browsing is fully public; login is never forced.

### Design

Original "late-night cinema" identity: ink `#08090b`, bone `#f7f3ec`, persimmon `#ff6b45`, Instrument Serif display type, Manrope UI type and Noto Sans JP for Japanese titles, loaded with `next/font`. The referenced site `anivercer.sbs` was unreachable (DNS failure, no Wayback snapshot), so the visual direction is original rather than a copy.

## Catalog sources and playback policy

AKARI does not bundle, scrape or proxy any stream provider. It never ships fake playback URLs.

| Content | Metadata | Playback |
| --- | --- | --- |
| Anime | Kitsu JSON:API — titles, art, genres, scores, relations, airing times and official `streamingLinks`. **AniList GraphQL (`https://graphql.anilist.co`) is the source of truth for the episode count** (used by the detail-page Fact, the episode guide length and the player switcher); Kitsu/Crunchyroll supply the guide's episode titles and poster thumbnails. Legacy numeric AniList URLs still work. | `/watch/anime/[id]` plays full episodes through **Kuhi**, a self-hosted streaming service (`aniverse-next/kuhi`, run locally or on any Docker host — in production AKARI reaches it through the `akari-kuhi` Cloudflare Worker). Kitsu supplies the exact AniList id; Kuhi races its native providers and returns real HLS/MP4 sources, proxied with the required Referer. Sub/dub switching and source selection included, with fallback to known HLS providers when the race only returns DASH. Official Kitsu watch links stay visible below the player. Kuhi is experimental: its provider race is occasionally flaky and a provider may map a title to the wrong video. |
| Mainstream films | Cinemeta (metadata) + Stremio/Torrentio (streams, resolved by the Cloudflare Worker) | Worker fetches streams from the configured Torrentio addon (`/v1/movie/streams?id=tt...`); the watch page plays direct/debrid URLs or Webtor embeds. |
| Public-domain films | Stremio `stremio-public-domain` catalog (embedded at build time in `src/lib/providers/publicDomain.ts`) | The catalog's own MP4/HLS streams, only for titles it lists as public domain. |
| Open films | Internet Archive metadata checked live at request time, from a curated list of Blender / Creative Commons films in `src/content/open-films.ts` | Verified MP4 files streamed directly from `archive.org`, with licence name and attribution. Only files present in the item's live file list are offered. |

Mainstream film results come from Cinemeta and open-film matches from the Internet Archive are merged into the same search, so a playable open film is never hidden when the film API is down. The Cinemeta host is keyless and public: `justwatch.imdbot.workers.dev` (the older documented host `v3-cinemeta.strem.io` no longer resolves). Subtitles come only from allow-listed `https://archive.org/download/*.srt|vtt` URLs, are size-limited (512 KiB), never follow redirects, and are converted SRT→WebVTT server-side.

## Architecture

```
Browser (Next.js App Router, RSC + client components)
   │  Supabase JS (auth + RLS-protected library), guest localStorage
   ▼
Next.js server (Cloudflare Pages · akari-stream.pages.dev)
   ├─ src/lib/catalog-server.ts ──► Cloudflare Worker  /v1/home /v1/search /v1/suggest /v1/detail
   ├─ src/app/api/*  (proxy)   ──► Cloudflare Worker  (+ /v1/subtitles, /v1/movie/streams)
   └─ without AKARI_API_URL: runs the same shared code in-process
                                        │
Cloudflare Worker (worker/src)          ├─ Kitsu JSON:API (anime catalogue, episode titles/art, streaming links)
                                        ├─ AniList GraphQL (episode count; via Kuhi relay on Workers/Pages)
   ├─ Cache API (catalog TTLs)          ├─ Internet Archive metadata + download
   ├─ Rate limit binding / fallback     ├─ Cinemeta (JustWatch, keyless)
   ├─ CORS allowlist + security headers ├─ archive.org subtitles (allowlist, 512 KiB cap)
   └─ Optional R2 subtitle cache
```

Shared logic lives in `src/lib/` and is imported by both tiers (`worker/tsconfig.worker.json` includes the shared files; no `@/` alias inside the Worker). See `worker/src/catalog-routes.ts` for canonical cache keys and validation, and `worker/src/index.ts` for request handling.

### Worker endpoints

| Endpoint | Purpose | Cache |
| --- | --- | --- |
| `GET /`, `GET /v1` | Service info and endpoint map | `max-age=300` |
| `GET /v1/health` | Feature flags (`movieMetadata`, `edgeCache`, `rateLimiter`, `subtitleCache`) | no-store |
| `GET /v1/home` | Homepage payload | Edge, 300 s |
| `GET /v1/search?q=&kind=all\|anime\|movie&genre=&year=&page=&perPage=&sort=&format=` | Search/browse (page 1–100, perPage 1–30) | Edge, 60 s |
| `GET /v1/suggest?q=` | Typeahead suggestions (min 2 chars, max 8) | Edge, 60 s |
| `GET /v1/detail?kind=anime\|movie&id=` | Detail (`anime`: numeric AniList id; `movie`: `ia-…` or `fmdb-…`) | Edge 300 s on 200 only |
| `GET /v1/subtitles?src=` | Allow-listed archive.org subtitle → WebVTT | HTTP 1 day / s-maxage 7 days, optional R2 |

All `/v1/*` responses include `X-Akari-Request-Id`, security headers and rate-limit headers. Only `GET` and `OPTIONS` are allowed. Disallowed `Origin` headers get 403; errors are JSON and never contain stack traces.

## Environment variables

| Variable | Where | Required | Purpose |
| --- | --- | --- | --- |
| `AKARI_API_URL` | Next server (Cloudflare Pages) | No | Worker origin, e.g. `https://akari-api.<subdomain>.workers.dev`. HTTPS only outside local dev; no path, query or credentials. |
| `NEXT_PUBLIC_SUPABASE_URL` | Next (browser + server) | No | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Next (browser + server) | No | Supabase anon key (RLS protects user rows). |
| `KUHI_API_URL` | Next server (Cloudflare Pages) | No | Kuhi streaming service origin. Defaults to `http://127.0.0.1:9797` for local dev; in production use the `akari-kuhi` Worker origin, e.g. `https://akari-kuhi.<subdomain>.workers.dev`. |
| `KUHI_ORIGIN` | `akari-kuhi` Worker (`worker-kuhi/`) | For streaming | Stable HTTPS origin of the Kuhi container (e.g. `https://akari-kuhi.onrender.com`), set as a Worker secret. No path, query, credentials or trailing slash. |
| `ANIME_SUBTITLE_HOSTS` | Next server | No | Extra comma-separated hosts allowed as anime subtitle sources from Kuhi (defaults to `fernbucket.cc,lostdreamland.cc`). |
| `CORS_ORIGINS` | `worker/wrangler.toml` / Worker var | No | Comma-separated browser origins for cross-origin calls (defaults to localhost in dev config). Same-origin is always allowed. |
| `EDGE_CACHE` | Worker var | No | `false` bypasses edge caching. |
| `RATE_LIMIT_PER_MINUTE` | Worker var | No | Fallback limiter budget (10–1200), keep in sync with the `RATE_LIMITER` binding. |
| `RATE_LIMITER` | Worker binding | No | Cloudflare rate-limit binding; in-isolate fixed-window fallback is used if absent or failing. |
| `SUBTITLE_CACHE` | Worker R2 binding | No | Optional R2 bucket caching converted WebVTT for 7 days. |

No secret is read by client components; only `NEXT_PUBLIC_*` values reach the browser.

## Accounts and library

- **Guest:** watchlist, history and per-episode/per-source progress live in `localStorage` under `akari:library:v1`. Works with or without Supabase configured.
- **Signed in:** on sign-in the guest library is merged with the remote library (remote is read first; guest data is never uploaded or cleared if the remote read fails). Library changes are written to Supabase and roll back state / surface `syncError` on failure. `Clear watchlist`, `Clear viewing history`, `Clear library` and `Remove` require confirmation and delete remotely first.
- **Migration:** `supabase/migrations/20261220000100_akari_library.sql` creates `profiles`, `watchlists`, `watch_history`, `playback_progress`, triggers that keep profile rows in sync with `auth.users`, narrow grants, and RLS policies scoping every row to `auth.uid()`. Progress keys are encoded (`kind:encodeURIComponent(id):e<episode>:encodeURIComponent(sourceId)`).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Next dev server on port 3000 |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Vitest suite (161 tests, 14 files) |
| `npm run test:watch` | Vitest watch mode |
| `npm run typecheck` | Next + shared TypeScript |
| `npm run typecheck:worker` | Worker TypeScript |
| `npm run typecheck:tests` | Test TypeScript |
| `npm run worker:check` | Wrangler dry-run bundle |
| `npm run worker:dev` | Local Worker on `127.0.0.1:8787` |
| `npm run worker:deploy` | Deploy Worker with Wrangler |
| `npm run cf:pages:build` | OpenNext build + assemble `.pages-out` for Cloudflare Pages |
| `npm run cf:pages:deploy` | Deploy `.pages-out` to the `akari-stream` Pages project |

## Testing status

Verified in this workspace (Node 22.14, Wrangler 4.170.0, headless Chrome 158):

- **Static checks:** `npm run typecheck`, `npm run typecheck:worker`, `npm run typecheck:tests`, `npm run worker:check` (dry-run bundle) and `npm run build` pass; `npm test` → 14 files / 161 tests passing (including Kuhi adapter fallback/error handling and the `akari-kuhi` proxy Worker).
- **Kuhi proxy:** `aniverse-next/kuhi` unit tests (`python -m unittest discover -s tests`) → 12 tests passing, covering `#EXT-X-MEDIA` / `#EXT-X-KEY` / `#EXT-X-MAP` playlist rewriting, segment classification, and the HLS playlist probe used by the provider race.
- **Live Kuhi chain (through the deployed `akari-kuhi` Worker):** `/anime/extract/16498?e=1&type=sub` → verified `anizone` HLS; rewritten master playlist 200 (media/variant URIs under `/proxy_m3u8`), audio playlist 200 (273 rewritten segments), AES key 200, video segment with `Range: bytes=0-1023` → `206` + `Content-Range: bytes 0-1023/445200` + CORS. The browser playback of that stream still needs a visual check after Vercel redeploy.
- **Live two-tier run:** local `wrangler dev` on `127.0.0.1:8787` plus the built Next server started with `AKARI_API_URL=http://127.0.0.1:8787`. `/api/health` reports `cloudflare-worker`; Next API routes proxy `/v1/*`; Worker edge cache returns `x-akari-cache: HIT` on repeat; real AniList, Internet Archive and subtitle requests succeed; CORS rejects unknown origins with 403; validation returns 400/404; unknown titles and routes return real HTTP 404 pages.
- **Headless Chrome QA at 1440×1000 and 390×844 (DPR 2)** against that stack, with no unexpected console errors or failed requests:
  - Home: hero carousel (prev/next/tabs), all named rails, solid sticky dock that stays put while scrolling.
  - Search palette (desktop and mobile): one debounced `/api/suggest` request per settled query, keyboard navigation, Enter to open, Escape / shortcut close and reset, scroll lock.
  - `/anime`, `/movies`, `/search`: chips, sort, query, Load more, empty state and Reset; open-film search; film/anime toggles.
  - Anime detail (`/anime/154587`): `youtube-nocookie` trailer, official links, episode-guide pager, related-rail images, watchlist toggle.
  - Open-film detail and player (`Sintel`, `Cosmos Laundromat`): MP4 metadata load, play/pause, seek, progress persistence, resume after reload, Start over, source switching that keeps position, `?source=` deep link with fallback, four subtitle tracks × 60 cues, captions drawn above the control bar, captions off.
  - Guest watchlist: add/remove, two-step confirmation for Clear watchlist and Clear viewing history (Escape cancels), `< 1% watched` label.
  - Auth pages with Supabase unconfigured: `/login`, signup mode, `/profile`, `/reset-password`, `/auth/callback` render their explanatory states.
  - 404 pages; no horizontal overflow at 360 or 390 px; all five mobile dock tabs fully visible from 360 px up (the dock scrolls and keeps the active tab in view at 320 px).

Bugs found by this QA and fixed in source before the final run: clipped hero synopsis, duplicated native search clear button, wrong provider label on anime search results, overstated Archive quality labels (now derived from measured height), missing favicon, `0% watched` label for a few seconds of playback, translucent dock letting footer text show through, fifth mobile dock tab clipped at 390 px, stale search query after Escape, and captions sitting behind the player controls.

Not verified here (no accounts/credentials in this environment) and must be checked after you configure them:

- Applying the Supabase migration and exercising real sign-up, email confirmation, recovery, RLS isolation and library sync.
- Deploying Kuhi to a permanent container host and setting `KUHI_ORIGIN` on the `akari-kuhi` Worker (the Worker currently forwards to a local Kuhi process through a temporary `trycloudflare` tunnel).
- Pointing `akari.devs.surf` (DNS at Spaceship) at Pages: change the `akari` CNAME from `vercel-dns-017.com` to `akari-stream.pages.dev`; the domain is already attached to the Pages project.
- The catalog Worker's distributed rate-limit binding in production and optional R2 caching.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for step-by-step setup and a post-deploy checklist.

## Notes and limitations

- Wrangler `4.170.0` is pinned intentionally (newer releases require Node ≥ 22.19). The `RATE_LIMITER` binding uses Wrangler's experimental `[[unsafe.bindings]]`; Wrangler prints a warning for it. If the binding name or schema changes, remove it and the isolate fallback still enforces `RATE_LIMIT_PER_MINUTE`.
- `npm audit --omit=dev` reports 0 vulnerabilities. Full `npm audit` still lists 3 advisories (1 moderate, 2 critical) in the dev-only test runner (`vitest@3.2.7` → `@vitest/mocker`, `tinypool`); they are not part of the Next or Worker runtime bundles. The fix requires Vitest 5, which npm rejects here due to peer-dependency conflicts, so it was left at 3.2.7. `postcss` and `ws` advisories were resolved via exact `overrides` in `package.json` (`next` → `postcss@8.5.35`, `miniflare` → `ws@8.23.4`) and the build, tests and browser QA were re-run afterwards. Run `npm audit` again before shipping publicly.
- AniList caps large unfiltered result sets: when Kitsu is unavailable, the unfiltered `/anime` shelf reports and paginates up to 5,000 titles (AniList's limit). Kitsu itself reports tens of thousands. Filtering or searching narrows results and totals normally.
- Anime detail links use `kitsu-<id>` slugs; bare numeric links are treated as legacy AniList ids. The shared catalog, Worker routes and `/api/detail` all accept both.
- AniList blocks Cloudflare Workers/Pages egress IPs (HTTP 403), so Workers and Pages send AniList GraphQL requests to `ANILIST_RELAY_URL` — the Kuhi service's `/anilist` route (exposed through the `akari-kuhi` Worker), which forwards the exact query to `https://graphql.anilist.co` from a residential IP. Local/Next runs without the relay call AniList directly.
- The user-facing WORKER API is read-only. All user data lives in Supabase under RLS.
- Portions of the app reference external services (AniList, Kitsu, Cinemeta, Internet Archive, Stremio, Torrentio, YouTube embeds). If they are unreachable, the UI degrades with notices rather than crashing where possible; if every provider fails the API returns 502/503 with a generic message.
