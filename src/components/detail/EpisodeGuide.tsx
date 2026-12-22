'use client';

import { ArrowUpRight, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SafeImage } from '@/components/content/SafeImage';
import type { Episode } from '@/lib/types';

const CHUNK_SIZE = 24;
const KITSU_PAGE_SIZE = 20;
const KITSU_MAX_PAGES_IN_FLIGHT = 4;
const RANGE_SIZE = 100;

interface EpisodeGuideProps {
  episodes: Episode[];
  animeId: string;
  title: string;
  totalEpisodes?: number | null;
}

/** Only a `kitsu-<id>` slug names a Kitsu anime. A bare numeric id is an AniList id. */
function kitsuSlugId(id: string): string | null {
  const match = /^kitsu-(\d+)$/i.exec(id.trim());
  return match ? match[1] : null;
}

type KitsuEpisode = {
  attributes?: {
    number?: number | string | null;
    titles?: Record<string, string | undefined> | null;
    canonicalTitle?: string | null;
    airdate?: string | null;
    thumbnail?: { original?: string | null } | null;
  };
};

function mapKitsuEpisode(resource: KitsuEpisode): Episode | null {
  const attrs = resource.attributes ?? {};
  const raw = attrs.number;
  const number = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(number) || number <= 0) return null;
  const titles = attrs.titles ?? {};
  const title = (titles.en || attrs.canonicalTitle || `Episode ${number}`)?.trim() || `Episode ${number}`;
  const thumb = attrs.thumbnail?.original || null;
  return { number, title, airDate: attrs.airdate || null, thumbnail: thumb, officialUrl: null, provider: null };
}

async function fetchAniListEpisodeCount(animeId: string): Promise<number | null> {
  // If numeric/anilist id, use directly; if kitsu id, resolve via Kitsu mapping.
  let anilistId: number | null = null;
  const kitsuId = kitsuSlugId(animeId);
  if (kitsuId) {
    try {
      const mapRes = await fetch(`https://kitsu.io/api/edge/anime/${kitsuId}/mappings`, { headers: { Accept: 'application/vnd.api+json' } });
      if (mapRes.ok) {
        const mapJson = await mapRes.json() as { data?: Array<{ attributes?: { externalSite?: string; externalId?: string } }> };
        for (const m of mapJson.data ?? []) {
          const site = (m.attributes?.externalSite || '').toLowerCase();
          if (site === 'anilist/anime') {
            const n = Number(m.attributes?.externalId);
            if (Number.isFinite(n) && n > 0) { anilistId = n; break; }
          }
        }
      }
    } catch {}
  } else if (/^\d+$/.test(animeId)) {
    anilistId = Number(animeId);
  }
  if (!anilistId) return null;
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: `query($id:Int){ Media(id:$id,type:ANIME){ episodes nextAiringEpisode{ episode } } }`,
        variables: { id: anilistId },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json() as { data?: { Media?: { episodes?: number | null; nextAiringEpisode?: { episode?: number | null } | null } } };
    const media = json.data?.Media;
    const next = media?.nextAiringEpisode?.episode;
    const total = media?.episodes;
    // For airing shows, nextAiringEpisode.episode-1 is released count.
    const released = typeof next === 'number' && next > 1 ? next - 1 : null;
    if (typeof total === 'number' && total > 0) return Math.max(total, released ?? 0);
    if (released && released > 0) return released;
    return null;
  } catch {
    return null;
  }
}

async function fetchKitsuPage(kitsuId: string, offset: number): Promise<{ items: Episode[]; count?: number }> {
  const params = new URLSearchParams({ 'page[limit]': String(KITSU_PAGE_SIZE), 'page[offset]': String(offset), sort: 'number' });
  const res = await fetch(`https://kitsu.io/api/edge/anime/${kitsuId}/episodes?${params.toString()}`, {
    headers: { Accept: 'application/vnd.api+json' },
  });
  if (!res.ok) throw new Error(`Kitsu ${res.status}`);
  const json = await res.json() as { data?: KitsuEpisode[]; meta?: { count?: number } };
  const items = (json.data ?? []).map(mapKitsuEpisode).filter((e): e is Episode => Boolean(e));
  return { items, count: typeof json.meta?.count === 'number' ? json.meta.count : undefined };
}

export function EpisodeGuide({ episodes, animeId, totalEpisodes }: EpisodeGuideProps) {
  const [extra, setExtra] = useState<Episode[]>([]);
  const [shownCount, setShownCount] = useState(CHUNK_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [kitsuCount, setKitsuCount] = useState<number | null>(null);
  const [anilistTotal, setAnilistTotal] = useState<number | null>(null);
  // A numeric AniList id is not a Kitsu id; only the server-resolved mapping
  // (or a kitsu-<id> slug) may be used for Kitsu episode lookups.
  const [kitsuId, setKitsuId] = useState<string | null>(() => kitsuSlugId(animeId));

  const epochRef = useRef(0);
  const fetchedOffsetsRef = useRef<Set<number>>(new Set());
  const pendingRunsRef = useRef(0);

  useEffect(() => {
    epochRef.current += 1;
    fetchedOffsetsRef.current = new Set();
    pendingRunsRef.current = 0;
    setExtra([]);
    setShownCount(CHUNK_SIZE);
    setKitsuCount(null);
    setAnilistTotal(null);
    setLoadingMore(false);
    setKitsuId(kitsuSlugId(animeId));
  }, [animeId]);

  // AniList metadata count (source of truth for episode quantity) plus the
  // resolved Kitsu mapping. Use the local API to avoid CORS and duplicate work.
  useEffect(() => {
    const epoch = epochRef.current;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/anime/episodes-meta?id=${encodeURIComponent(animeId)}`);
        if (res.ok) {
          const json = await res.json() as { totalEpisodes?: number | null; kitsuId?: string | null };
          if (cancelled || epochRef.current !== epoch) return;
          if (typeof json.kitsuId === 'string' && /^\d+$/.test(json.kitsuId)) setKitsuId(json.kitsuId);
          if (typeof json.totalEpisodes === 'number' && json.totalEpisodes > 0) {
            setAnilistTotal(json.totalEpisodes);
            return;
          }
        }
      } catch {}
      // fallback: direct AniList fetch (may be blocked by CORS in some browsers)
      const n = await fetchAniListEpisodeCount(animeId);
      if (!cancelled && epochRef.current === epoch && n && n > 0) setAnilistTotal(n);
    })();
    return () => { cancelled = true; };
  }, [animeId]);

  // Kitsu provides titles/thumbnails (metadata enrichment only; not the cap).
  // Only the pages covering the currently visible range are fetched, so a
  // 1,000+ episode show loads 2 pages up front instead of 70+.
  useEffect(() => {
    if (!kitsuId) return;
    const epoch = epochRef.current;
    const neededPages = Math.ceil(shownCount / KITSU_PAGE_SIZE);
    const missing: number[] = [];
    for (let page = 0; page < neededPages; page += 1) {
      const offset = page * KITSU_PAGE_SIZE;
      if (!fetchedOffsetsRef.current.has(offset)) {
        fetchedOffsetsRef.current.add(offset);
        missing.push(offset);
      }
    }
    if (missing.length === 0) return;

    pendingRunsRef.current += 1;
    setLoadingMore(true);

    (async () => {
      try {
        for (let i = 0; i < missing.length; i += KITSU_MAX_PAGES_IN_FLIGHT) {
          const batch = missing.slice(i, i + KITSU_MAX_PAGES_IN_FLIGHT);
          const results = await Promise.allSettled(batch.map((offset) => fetchKitsuPage(kitsuId, offset)));
          if (epochRef.current !== epoch) return;
          const incoming: Episode[] = [];
          results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
              incoming.push(...result.value.items);
              if (typeof result.value.count === 'number') setKitsuCount(result.value.count);
            } else {
              // Allow a retry on the next range change.
              fetchedOffsetsRef.current.delete(batch[index]);
            }
          });
          if (incoming.length > 0) {
            setExtra((prev) => {
              const byNumber = new Map<number, Episode>();
              for (const ep of prev) byNumber.set(ep.number, ep);
              for (const ep of incoming) byNumber.set(ep.number, ep);
              return Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
            });
          }
        }
      } finally {
        if (epochRef.current === epoch) {
          pendingRunsRef.current = Math.max(0, pendingRunsRef.current - 1);
          if (pendingRunsRef.current === 0) setLoadingMore(false);
        }
      }
    })();
  }, [animeId, kitsuId, shownCount]);

  const fullItems = useMemo(() => {
    // Server episodes come from AniList; Kitsu supplies the guide's episode
    // titles and poster thumbnails (preferred over AniList's). The guide's
    // length is capped to the AniList episode count.
    const isGenericTitle = (title: string | undefined, number: number) =>
      !title || new RegExp(`^Episode\\s*${number}$`, 'i').test(title.trim());
    const byNumber = new Map<number, Episode>();
    const merge = (incoming: Episode, prefer = false) => {
      const prev = byNumber.get(incoming.number);
      if (!prev) {
        byNumber.set(incoming.number, incoming);
        return;
      }
      const incomingReal = !isGenericTitle(incoming.title, incoming.number);
      const prevReal = !isGenericTitle(prev.title, incoming.number);
      const title = incomingReal ? (prefer || !prevReal ? incoming.title : prev.title) : (prevReal ? prev.title : incoming.title || prev.title);
      const thumbnail = (prefer ? incoming.thumbnail || prev.thumbnail : prev.thumbnail || incoming.thumbnail) || null;
      const airDate = (prefer ? incoming.airDate || prev.airDate : prev.airDate || incoming.airDate) || null;
      byNumber.set(incoming.number, {
        number: incoming.number,
        title: title || `Episode ${incoming.number}`,
        thumbnail,
        airDate,
        officialUrl: prev.officialUrl ?? incoming.officialUrl ?? null,
        provider: prev.provider ?? incoming.provider ?? null,
      });
    };
    for (const ep of extra) merge(ep, true);
    for (const ep of episodes) merge(ep);

    // AniList count is the source of truth; only when neither the live
    // AniList count nor the server-provided count is known do we fall back to
    // whatever the providers listed.
    const anilistCount = anilistTotal ?? (totalEpisodes && totalEpisodes > 0 ? totalEpisodes : null);
    const maxKnown = anilistCount && anilistCount > 0
      ? anilistCount
      : Math.max(
          kitsuCount ?? 0,
          episodes.reduce((m, e) => Math.max(m, e.number), 0),
          extra.reduce((m, e) => Math.max(m, e.number), 0),
          0,
        );
    const out: Episode[] = [];
    if (maxKnown > 0) {
      for (let n = 1; n <= maxKnown; n++) {
        out.push(byNumber.get(n) ?? { number: n, title: `Episode ${n}`, airDate: null, thumbnail: null, officialUrl: null, provider: null });
      }
      return out;
    }
    return Array.from(byNumber.values()).sort((a, b) => a.number - b.number);
  }, [episodes, extra, kitsuCount, totalEpisodes, anilistTotal]);

  if (!fullItems.length) return null;

  const visible = fullItems.slice(0, shownCount);
  const hasMore = shownCount < fullItems.length;
  const next = fullItems[shownCount];
  const recorded = fullItems.filter((episode) => episode.officialUrl).length;
  const totalCount = Math.max(anilistTotal ?? 0, totalEpisodes ?? 0, fullItems.length);
  const rangeCount = Math.max(1, Math.ceil(fullItems.length / RANGE_SIZE));
  const currentRange = Math.min(rangeCount - 1, Math.floor((Math.max(1, shownCount) - 1) / RANGE_SIZE));

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="display-title text-[30px] leading-none text-bone-50 sm:text-[36px]">Episode guide</h2>
          <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-bone-400">
            {recorded > 0
              ? `${recorded} episode${recorded === 1 ? '' : 's'} have a direct official viewing link. Where no link is recorded, use the official services above.`
              : 'Episode guide for this title. Use the official services above to watch.'}
          </p>
        </div>
        <p className="shrink-0 text-xs text-bone-500">
          {Math.min(shownCount, fullItems.length).toLocaleString()} / {fullItems.length.toLocaleString()} episodes shown
          {totalCount > fullItems.length ? ` · ${totalCount.toLocaleString()} total` : ''}
        </p>
      </div>

      <p className="mb-3 text-xs font-medium text-bone-400" aria-live="polite">
        Showing episodes {visible[0]?.number ?? 1}–{visible[visible.length - 1]?.number ?? visible.length}
      </p>

      <ol className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((episode) => {
          const watchHref = `/watch/anime/${encodeURIComponent(animeId)}?episode=${episode.number}&type=sub`;
          return (
            <li key={episode.number} className="group relative flex items-center gap-3 rounded-xl border border-bone-50/[0.08] bg-ink-900 p-2.5 transition-colors hover:border-bone-50/20 hover:bg-ink-850">
              <Link href={watchHref} className="flex min-w-0 flex-1 items-center gap-3 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-persimmon-400/70">
                <span className="relative block aspect-video w-[116px] shrink-0 overflow-hidden rounded-lg bg-ink-800 sm:w-[132px]">
                  {episode.thumbnail ? (
                    <SafeImage src={episode.thumbnail} alt="" sizes="132px" className="object-cover opacity-85 transition-opacity group-hover:opacity-100" fallbackLabel={String(episode.number)} />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-ink-700 to-ink-850">
                      <span className="display-title text-[30px] leading-none text-bone-300">{episode.number}</span>
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold tabular-nums uppercase tracking-[0.12em] text-bone-400">Episode {episode.number}</span>
                  <span className="mt-1 line-clamp-2 block text-sm font-semibold leading-snug text-bone-50">{episode.title || `Episode ${episode.number}`}</span>
                  <span className="mt-1.5 block text-xs text-bone-400">
                    {episode.provider && episode.officialUrl ? `Watch here or on ${episode.provider}` : 'Watch this episode'}
                  </span>
                </span>
                <ChevronRight size={16} strokeWidth={1.6} className="shrink-0 text-bone-500 transition-colors group-hover:text-bone-100" aria-hidden />
              </Link>
              {episode.officialUrl ? (
                <Link
                  href={watchHref}
                  aria-label={`Watch episode ${episode.number} on AKARI (listed on ${episode.provider || 'official service'})`}
                  className="relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-bone-50/[0.1] text-bone-400 transition-colors hover:border-bone-50/30 hover:text-bone-50"
                >
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>

      {hasMore ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setShownCount((c) => Math.min(c + CHUNK_SIZE, fullItems.length))}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-bone-50/15 bg-ink-900 px-5 py-2 text-sm font-medium text-bone-100 transition hover:border-bone-50/35 hover:bg-ink-850"
          >
            {loadingMore ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <ChevronDown size={16} strokeWidth={1.6} aria-hidden />}
            More episodes {next ? `(next: ${next.number}–${Math.min(next.number + CHUNK_SIZE - 1, fullItems.length)})` : ''}
          </button>
          {rangeCount > 1 ? (
            <label className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-bone-50/10 px-4 text-sm text-bone-300">
              <span className="text-xs text-bone-500">Jump to</span>
              <select
                value={currentRange}
                onChange={(event) => {
                  const range = Number(event.target.value);
                  if (Number.isFinite(range)) setShownCount(Math.min((range + 1) * RANGE_SIZE, fullItems.length));
                }}
                className="bg-transparent py-2 text-sm font-medium text-bone-100 outline-none"
                aria-label="Jump to episode range"
              >
                {Array.from({ length: rangeCount }, (_, index) => {
                  const from = index * RANGE_SIZE + 1;
                  const to = Math.min((index + 1) * RANGE_SIZE, fullItems.length);
                  return (
                    <option key={index} value={index} className="bg-ink-900 text-bone-100">
                      {from}–{to}
                    </option>
                  );
                })}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
