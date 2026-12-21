'use client';

import { ArrowUpRight, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { SafeImage } from '@/components/content/SafeImage';
import type { Episode } from '@/lib/types';

const CHUNK_SIZE = 24;

interface EpisodeGuideProps {
  episodes: Episode[];
  animeId: string;
  title: string;
  totalEpisodes?: number | null;
}

function kitsuIdFromAnimeId(id: string): string | null {
  const m = id.match(/^kitsu-(\d+)$/i);
  if (m) return m[1];
  if (/^\d+$/.test(id)) return id;
  return null;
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
  const kitsuId = kitsuIdFromAnimeId(animeId);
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
  const params = new URLSearchParams({ 'page[limit]': '20', 'page[offset]': String(offset), sort: 'number' });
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
  const [kuhiExtra, setKuhiExtra] = useState<Episode[]>([]);
  const [kuhiLoading, setKuhiLoading] = useState(false);
  const [shownCount, setShownCount] = useState(CHUNK_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [kitsuCount, setKitsuCount] = useState<number | null>(null);
  const [anilistTotal, setAnilistTotal] = useState<number | null>(null);

  const kitsuId = kitsuIdFromAnimeId(animeId);

  useEffect(() => {
    setExtra([]);
    setKuhiExtra([]);
    setKuhiLoading(false);
    setShownCount(CHUNK_SIZE);
    setKitsuCount(null);
    setAnilistTotal(null);
  }, [animeId]);

  // AniList metadata count (source of truth for episode quantity). Use local API to avoid CORS.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/anime/episodes-meta?id=${encodeURIComponent(animeId)}`);
        if (res.ok) {
          const json = await res.json() as { totalEpisodes?: number | null };
          if (!cancelled && typeof json.totalEpisodes === 'number' && json.totalEpisodes > 0) {
            setAnilistTotal(json.totalEpisodes);
            return;
          }
        }
      } catch {}
      // fallback: direct AniList fetch (may be blocked by CORS in some browsers)
      const n = await fetchAniListEpisodeCount(animeId);
      if (!cancelled && n && n > 0) setAnilistTotal(n);
    })();
    return () => { cancelled = true; };
  }, [animeId]);

  // Kitsu provides titles/thumbnails (metadata enrichment only; not the cap).
  useEffect(() => {
    if (!kitsuId) return;
    let cancelled = false;
    (async () => {
      try {
        setLoadingMore(true);
        const first = await fetchKitsuPage(kitsuId, 0);
        if (cancelled) return;
        let merged = [...first.items];
        setKitsuCount(first.count ?? null);
        const target = Math.min(first.count ?? merged.length, 1500);
        const offsets: number[] = [];
        for (let off = 20; off < target; off += 20) offsets.push(off);
        for (let i = 0; i < offsets.length; i += 10) {
          const batch = offsets.slice(i, i + 10);
          const results = await Promise.allSettled(batch.map((off) => fetchKitsuPage(kitsuId, off)));
          if (cancelled) return;
          for (const r of results) if (r.status === 'fulfilled') merged = merged.concat(r.value.items);
          if (!first.count && results.some((r) => r.status === 'fulfilled' && r.value.items.length < 20)) break;
        }
        const byNum = new Map<number, Episode>();
        for (const ep of merged) byNum.set(ep.number, ep);
        const final = Array.from(byNum.values()).sort((a, b) => a.number - b.number);
        if (!cancelled) setExtra(final);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingMore(false);
      }
    })();
    return () => { cancelled = true; };
  }, [animeId, kitsuId]);

  // Kuhi episode metadata (episode titles + screenshots) for this detail-page
  // guide only. The watch page's "Episode guide · AniList" switcher keeps
  // using AniList, so it is intentionally not touched here.
  useEffect(() => {
    let cancelled = false;
    const storageKey = `akari:kuhi-episodes:${animeId}`;
    const parseRows = (rows: unknown): Episode[] => {
      const items: Episode[] = [];
      if (!Array.isArray(rows)) return items;
      for (const raw of rows) {
        const row = raw as { number?: number | string; title?: string | null; thumbnail?: string | null; airDate?: string | null };
        const number = Number(row?.number);
        if (!Number.isInteger(number) || number <= 0) continue;
        const title = typeof row.title === 'string' ? row.title.trim() : '';
        const thumbnail = typeof row.thumbnail === 'string' && row.thumbnail.trim() ? row.thumbnail.trim() : null;
        const airDate = typeof row.airDate === 'string' && row.airDate.trim() ? row.airDate.trim() : null;
        if (!title && !thumbnail && !airDate) continue;
        items.push({ number, title, thumbnail, airDate, officialUrl: null, provider: null });
      }
      return items;
    };
    // Instant paint from the last successful response for this title.
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const items = parseRows(JSON.parse(saved));
        if (items.length) setKuhiExtra(items);
      }
    } catch {
      // sessionStorage is optional.
    }
    (async () => {
      // Kuhi can take 30-50s to race every provider (especially long shows
      // like One Piece), so retry a cold/unlucky response instead of leaving
      // generic "Episode N" placeholders on screen.
      for (let attempt = 0; attempt < 3 && !cancelled; attempt += 1) {
        try {
          if (attempt === 0) setKuhiLoading(true);
          const res = await fetch(`/api/anime/episodes?id=${encodeURIComponent(animeId)}`, {
            cache: attempt === 0 ? 'default' : 'no-store',
          });
          if (res.ok) {
            const json = (await res.json()) as { episodes?: unknown };
            const items = parseRows(json.episodes);
            if (items.length) {
              if (!cancelled) {
                setKuhiExtra(items);
                try {
                  window.sessionStorage.setItem(storageKey, JSON.stringify(items));
                } catch {
                  // ignore quota errors
                }
              }
              break;
            }
          }
        } catch {
          // Kuhi metadata is an optional enrichment; retry below.
        }
        if (attempt < 2 && !cancelled) {
          await new Promise((resolve) => setTimeout(resolve, 2000 * (attempt + 1)));
        }
      }
      if (!cancelled) setKuhiLoading(false);
    })();
    return () => { cancelled = true; };
  }, [animeId]);

  const fullItems = useMemo(() => {
    // Merge server episodes + Kitsu enrichment + Kuhi metadata, then expand
    // using AniList total (metadata source). Real titles/artwork always win
    // over generic "Episode N" placeholders; Kuhi's titles/screenshots take
    // priority for the detail-page guide.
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
    for (const ep of extra) merge(ep);
    for (const ep of episodes) merge(ep);
    for (const ep of kuhiExtra) merge(ep, true);

    const maxKnown = Math.max(
      anilistTotal ?? 0,
      totalEpisodes ?? 0,
      kitsuCount ?? 0,
      episodes.reduce((m, e) => Math.max(m, e.number), 0),
      extra.reduce((m, e) => Math.max(m, e.number), 0),
      kuhiExtra.reduce((m, e) => Math.max(m, e.number), 0),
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
  }, [episodes, extra, kuhiExtra, kitsuCount, totalEpisodes, anilistTotal]);

  if (!fullItems.length) return null;

  const visible = fullItems.slice(0, shownCount);
  const hasMore = shownCount < fullItems.length;
  const next = fullItems[shownCount];
  const recorded = fullItems.filter((episode) => episode.officialUrl).length;
  const totalCount = Math.max(totalEpisodes ?? 0, kitsuCount ?? 0, fullItems.length);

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
        {kuhiLoading ? ' · Loading episode names & posters…' : ''}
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
                <a
                  href={episode.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Official link for episode ${episode.number}`}
                  className="relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-bone-50/[0.1] text-bone-400 transition-colors hover:border-bone-50/30 hover:text-bone-50"
                >
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden />
                </a>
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
          <button
            type="button"
            onClick={() => setShownCount(fullItems.length)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-bone-50/10 bg-transparent px-5 py-2 text-sm font-medium text-bone-300 transition hover:border-bone-50/25 hover:text-bone-50"
          >
            Show all episodes ({fullItems.length})
          </button>
        </div>
      ) : null}
    </div>
  );
}
