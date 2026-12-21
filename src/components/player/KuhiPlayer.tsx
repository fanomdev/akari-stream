'use client';

import { AlertTriangle, LoaderCircle, RefreshCw, Settings2 } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmbedPlayer } from '@/components/player/EmbedPlayer';
import { Theatre } from '@/components/player/Theatre';
import type { Episode, PlaybackSource } from '@/lib/types';
import { cn } from '@/lib/utils';

interface KuhiPlayerProps {
  animeId: string;
  title: string;
  poster?: string | null;
  backdrop?: string | null;
  year?: number | null;
  duration?: number | null;
  episodes: Episode[];
  totalEpisodes?: number | null;
  episode: number;
  type: 'sub' | 'dub';
  baseHref: string;
}

interface StreamPayload {
  sources?: PlaybackSource[];
  provider?: string | null;
  anilistId?: number;
  error?: string;
}

function EpisodeSwitcher({
  episodes,
  episode,
  type,
  baseHref,
}: {
  episodes: Episode[];
  episode: number;
  type: 'sub' | 'dub';
  baseHref: string;
}) {
  const router = useRouter();
  const [jump, setJump] = useState('');
  const pageSize = 100;
  const totalPages = Math.max(1, Math.ceil(episodes.length / pageSize));
  const currentPage = Math.min(
    totalPages - 1,
    Math.max(0, Math.floor(Math.max(0, episodes.findIndex((e) => e.number === episode)) / pageSize)),
  );
  const [page, setPage] = useState(currentPage);

  useEffect(() => {
    setPage(currentPage);
  }, [currentPage, episode]);

  if (episodes.length === 0) return null;

  const shownPage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = shownPage * pageSize;
  const visible = episodes.slice(start, start + pageSize);

  const maxEp = Math.max(...episodes.map((e) => e.number));
  const jumpHref = (() => {
    const n = Number(jump);
    if (!Number.isInteger(n) || n < 1 || n > maxEp) return null;
    return `${baseHref}?episode=${n}&type=${type}`;
  })();

  return (
    <nav aria-label="Episodes" className="mt-7">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Episode guide · AniList</p>
          <p className="mt-1 text-xs text-bone-400">
            {episodes.length.toLocaleString()} episodes · showing {visible[0]?.number ?? 1}–{visible[visible.length - 1]?.number ?? episodes.length}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="episode-jump">Jump to episode</label>
          <input
            id="episode-jump"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder={`1-${maxEp}`}
            value={jump}
            onChange={(e) => setJump(e.target.value.replace(/[^0-9]/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && jumpHref) {
                e.preventDefault();
                router.push(jumpHref);
              }
            }}
            className="h-9 w-24 rounded-lg border border-bone-50/[0.12] bg-ink-900 px-2 text-xs text-bone-100 placeholder:text-bone-500 outline-none focus:border-bone-50/30"
          />
          {jumpHref ? (
            <Link href={jumpHref} className="inline-flex h-9 items-center rounded-lg border border-bone-50/[0.12] bg-ink-900 px-3 text-xs font-semibold text-bone-100 hover:border-bone-50/30">
              Go
            </Link>
          ) : (
            <span className="inline-flex h-9 items-center rounded-lg border border-bone-50/[0.08] bg-ink-900/50 px-3 text-xs font-semibold text-bone-500">
              Go
            </span>
          )}
        </div>
      </div>

      {totalPages > 1 ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {Array.from({ length: totalPages }, (_, i) => {
            const from = i * pageSize + 1;
            const to = Math.min(episodes.length, (i + 1) * pageSize);
            const active = i === shownPage;
            return (
              <button
                key={i}
                type="button"
                onClick={() => setPage(i)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                  active ? 'border-persimmon-400/50 bg-persimmon-400/10 text-bone-50' : 'border-bone-50/10 text-bone-300 hover:border-bone-50/25',
                )}
              >
                {from}-{to}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {visible.map((item) => (
          <Link
            key={item.number}
            href={`${baseHref}?episode=${item.number}&type=${type}`}
            aria-current={item.number === episode ? 'page' : undefined}
            className={cn(
              'flex min-h-[40px] min-w-[44px] items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors',
              item.number === episode
                ? 'border-bone-50 bg-bone-50 text-ink-950'
                : 'border-bone-50/[0.12] bg-ink-900 text-bone-200 hover:border-bone-50/30 hover:text-bone-50',
            )}
          >
            {item.number}
          </Link>
        ))}
      </div>
    </nav>
  );
}

function kitsuIdFromAnimeId(id: string): string | null {
  const m = id.match(/^kitsu-(\d+)$/i);
  if (m) return m[1];
  if (/^\d+$/.test(id)) return id;
  return null;
}

async function fetchKitsuEpisodePage(kitsuId: string, offset: number): Promise<{ items: Episode[]; count?: number; rawCount: number }> {
  const params = new URLSearchParams({
    'page[limit]': '20',
    'page[offset]': String(offset),
    sort: 'number',
  });
  const res = await fetch(`https://kitsu.io/api/edge/anime/${kitsuId}/episodes?${params.toString()}`, {
    headers: { Accept: 'application/vnd.api+json' },
  });
  if (!res.ok) throw new Error(`Kitsu ${res.status}`);
  const json = await res.json() as { data?: Array<{ id: string; attributes?: { number?: number | string | null; titles?: Record<string, string | undefined> | null; canonicalTitle?: string | null; airdate?: string | null; thumbnail?: { original?: string | null } | null } }>; meta?: { count?: number } };
  const raw = json.data ?? [];
  const items = raw.map((resource) => {
    const attrs = resource.attributes ?? {};
    const rawNum = attrs.number;
    const number = typeof rawNum === 'number' ? rawNum : typeof rawNum === 'string' && rawNum.trim() ? Number(rawNum) : NaN;
    if (!Number.isFinite(number) || number <= 0) return null;
    const titles = attrs.titles ?? {};
    const titleText = (titles.en || attrs.canonicalTitle || `Episode ${number}`)?.trim() || `Episode ${number}`;
    return {
      number,
      title: titleText,
      airDate: attrs.airdate || null,
      thumbnail: attrs.thumbnail?.original || null,
      officialUrl: null,
      provider: null,
    } as Episode;
  }).filter((e): e is Episode => Boolean(e));
  return { items, count: typeof json.meta?.count === 'number' ? json.meta.count : undefined, rawCount: raw.length };
}

export function KuhiPlayer({ animeId, title, poster, backdrop, year, duration, episodes, totalEpisodes, episode, type, baseHref }: KuhiPlayerProps) {
  const [baseSources, setBaseSources] = useState<PlaybackSource[]>([]);
  const [extraSources, setExtraSources] = useState<Record<string, PlaybackSource[]>>({});
  const [selected, setSelected] = useState(0);
  // Once the viewer clicks a source pill, background arrivals (AniZone) must
  // not yank playback away from their choice.
  const manualPickRef = useRef(false);
  const [provider, setProvider] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setBaseSources([]);
    setExtraSources({});
    manualPickRef.current = false;
    setSelected(0);
    setProvider(null);

    const query = new URLSearchParams({ id: animeId, episode: String(episode), type });
    // Primary (fast): Kuhi anikoto (VidPlay/Vidstream) + MegaPlay/VidPlus embeds.
    fetch(`/api/anime/streams?${query.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as StreamPayload;
        if (!response.ok) throw new Error(payload.error || 'Streams could not be loaded.');
        if (!payload.sources?.length) throw new Error('No playable sources found for this episode.');
        setBaseSources(payload.sources);
        setProvider(payload.provider ?? null);
      })
      .catch((cause: unknown) => {
        if ((cause as Error).name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Streams could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    // Secondary providers load in the background without blocking playback:
    // Animegg (fast 360p–1080p MP4 mirrors) and AniZone (~40s). Added after
    // the primary sources so the default selection (index 0) is unaffected.
    for (const extraProvider of ['animegg', 'anizone'] as const) {
      const extraQuery = new URLSearchParams({ id: animeId, episode: String(episode), type, provider: extraProvider });
      fetch(`/api/anime/streams?${extraQuery.toString()}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) return null;
          return (await response.json()) as StreamPayload;
        })
        .then((payload) => {
          // Only accept extras when the requested provider itself answered;
          // Kuhi falls back to other providers on failure, and those would
          // just duplicate sources already on screen.
          if ((payload?.provider ?? '').toLowerCase() !== extraProvider) return;
          const kuhiOnly = (payload?.sources ?? []).filter((s) => s?.provider === 'Kuhi' && Boolean(s.url));
          if (kuhiOnly.length) setExtraSources((prev) => ({ ...prev, [extraProvider]: kuhiOnly }));
        })
        .catch(() => {
          // Extra servers are optional; ignore failures/timeouts.
        });
    }

    return () => controller.abort();
  }, [animeId, episode, type, attempt]);

  const sources = useMemo(() => {
    const seen = new Set<string>();
    const out: PlaybackSource[] = [];
    for (const s of baseSources) {
      if (!s?.url || seen.has(s.url)) continue;
      seen.add(s.url);
      out.push(s);
    }
    const orderedExtras = ['animegg', 'anizone'].flatMap((name) => extraSources[name] ?? []);
    const extras = orderedExtras.filter((s) => s?.url && !seen.has(s.url));
    if (extras.length === 0) return out;
    const labels = new Map<string, number>();
    for (const s of out) labels.set(s.label || s.provider, 1);
    const labeledExtras = extras.map((s) => {
      const base = s.label || s.provider;
      const count = (labels.get(base) ?? 0) + 1;
      labels.set(base, count);
      return count === 1 ? s : { ...s, label: `${base} #${count}` };
    });
    const hasNative = out.some((s) => s.kind === 'mp4' || s.kind === 'hls');
    // If the primary response only had embeds, put Kuhi AniZone first so the
    // default player falls back to a direct stream.
    const ordered = hasNative ? [...out, ...labeledExtras] : [...labeledExtras, ...out];
    // Kuhi AniZone is the default source (selected at index 0) once its
    // background request resolves; MegaVid is the first fallback while
    // AniZone loads or if it is unavailable. Remaining sources keep order.
    const isAniZone = (s: PlaybackSource) => s.provider === 'Kuhi' && /anizone/i.test(s.id);
    const isMegaVid = (s: PlaybackSource) => s.provider === 'MegaVid' || s.id.startsWith('megavid-');
    return [
      ...ordered.filter(isAniZone),
      ...ordered.filter((s) => !isAniZone(s) && isMegaVid(s)),
      ...ordered.filter((s) => !isAniZone(s) && !isMegaVid(s)),
    ];
  }, [baseSources, extraSources]);

  // AniZone is fetched in the background (~40s). When it lands, make it the
  // active source unless the viewer already picked another one manually.
  useEffect(() => {
    if (manualPickRef.current) return;
    const index = sources.findIndex((s) => s.provider === 'Kuhi' && /anizone/i.test(s.id));
    if (index >= 0) setSelected((current) => (current === index ? current : index));
  }, [sources]);

  const [episodeList, setEpisodeList] = useState<Episode[]>(episodes);

  useEffect(() => {
    setEpisodeList(episodes);
  }, [animeId, episodes]);

  useEffect(() => {
    const kitsuId = kitsuIdFromAnimeId(animeId);
    if (!kitsuId) return;

    const knownTotal = Math.max(totalEpisodes ?? 0, episodes.length > 0 ? Math.max(...episodes.map((e) => e.number)) : 0);
    const looksComplete = knownTotal > 0 ? episodes.length >= knownTotal : episodes.length >= 500;
    // Also refetch when list is suspiciously capped (common stale 100/200 counts).
    const suspiciousCap = episodes.length > 0 && episodes.length % 100 === 0 && episodes.length < (totalEpisodes ?? Infinity);
    if (looksComplete && !suspiciousCap) return;

    let cancelled = false;
    (async () => {
      try {
        const first = await fetchKitsuEpisodePage(kitsuId, 0);
        if (cancelled) return;
        let merged = [...first.items];
        let hitEnd = first.rawCount < 20;
        const hardCap = 5000;
        const reported = typeof first.count === 'number' && first.count > 0 ? first.count : null;
        const target = Math.min(hardCap, Math.max(reported ?? 0, totalEpisodes ?? 0, knownTotal, merged.length));
        let nextOffset = 20;
        const batchSize = 10;

        const fetchOffsets = async (offsets: number[]) => {
          const results = await Promise.allSettled(offsets.map((off) => fetchKitsuEpisodePage(kitsuId, off)));
          if (cancelled) return;
          for (const r of results) {
            if (r.status !== 'fulfilled') continue;
            merged = merged.concat(r.value.items);
            if (r.value.rawCount < 20) hitEnd = true;
          }
        };

        const initialTarget = Math.min(hardCap, Math.max(target, 20));
        while (!cancelled && !hitEnd && nextOffset < initialTarget) {
          const offsets: number[] = [];
          for (let i = 0; i < batchSize && nextOffset < initialTarget; i += 1) {
            offsets.push(nextOffset);
            nextOffset += 20;
          }
          if (offsets.length === 0) break;
          const before = merged.length;
          await fetchOffsets(offsets);
          if (merged.length === before) break;
        }

        // Probe beyond stale counts (100/200) until short page.
        while (!cancelled && !hitEnd && nextOffset < hardCap) {
          const offsets: number[] = [];
          for (let i = 0; i < batchSize && nextOffset < hardCap; i += 1) {
            offsets.push(nextOffset);
            nextOffset += 20;
          }
          const before = merged.length;
          await fetchOffsets(offsets);
          if (merged.length === before || hitEnd) break;
        }

        const byNum = new Map<number, Episode>();
        for (const ep of merged) byNum.set(ep.number, ep);
        const final = Array.from(byNum.values()).sort((a, b) => a.number - b.number);

        if (!cancelled && final.length > 0) {
          const maxKnown = Math.max(totalEpisodes ?? 0, final[final.length - 1]?.number ?? 0, knownTotal);
          const full = maxKnown > final.length
            ? Array.from({ length: Math.min(maxKnown, hardCap) }, (_, index) => {
                const number = index + 1;
                return byNum.get(number) ?? { number, title: `Episode ${number}` };
              })
            : final;
          setEpisodeList((prev) => (full.length >= prev.length ? full : prev));
        }
      } catch {
        // ignore - keep server/synthesized episodes
      }
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animeId, totalEpisodes]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const active = sources[selected] ?? sources[0];
  const nativeSources = sources.filter((s) => s.kind === 'mp4' || s.kind === 'hls');

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="eyebrow">Now streaming · Episode {episode}</p>
        <div className="flex items-center gap-2" role="group" aria-label="Audio track">
          <Settings2 size={14} strokeWidth={1.5} className="text-bone-500" aria-hidden />
          {(['sub', 'dub'] as const).map((option) => (
            <Link
              key={option}
              href={`${baseHref}?episode=${episode}&type=${option}`}
              aria-current={type === option ? 'page' : undefined}
              className={cn(
                'min-h-[34px] rounded-lg border px-3 py-1.5 text-xs font-semibold uppercase transition-colors',
                type === option
                  ? 'border-bone-50 bg-bone-50 text-ink-950'
                  : 'border-bone-50/[0.12] bg-ink-900 text-bone-300 hover:border-bone-50/30 hover:text-bone-50',
              )}
            >
              {option}
            </Link>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="player-shell flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-2xl border border-bone-50/[0.1] bg-ink-900">
          <LoaderCircle size={30} className="animate-spin text-bone-50" aria-hidden />
          <p className="text-xs font-medium text-bone-200">Loading sources…</p>
        </div>
      ) : error ? (
        <div className="player-shell flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-2xl border border-bone-50/[0.1] bg-ink-900 px-5 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-persimmon-400/30 bg-persimmon-400/10 text-persimmon-300">
            <AlertTriangle size={21} strokeWidth={1.5} aria-hidden />
          </span>
          <div>
            <h2 className="display-title text-[26px] leading-none text-bone-50">No stream right now</h2>
            <p className="mt-2 max-w-md text-pretty text-sm text-bone-300">{error}</p>
          </div>
          <button type="button" onClick={retry} className="btn btn-primary">
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
            Try again
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sources.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Video sources">
              {sources.map((source, index) => (
                <button
                  key={source.id}
                  type="button"
                  onClick={() => {
                    manualPickRef.current = true;
                    setSelected(index);
                  }}
                  aria-current={source.id === active?.id ? 'true' : undefined}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                    source.id === active?.id ? 'border-persimmon-400/50 bg-persimmon-400/10 text-bone-50' : 'border-bone-50/10 text-bone-300 hover:border-bone-50/25',
                  )}
                >
                  {source.label || source.provider}
                </button>
              ))}
            </div>
          ) : null}

          {active?.kind === 'embed' ? (
            <EmbedPlayer key={active.id} title={`${title} · Episode ${episode}`} source={active} />
          ) : (
            <Theatre
              key={`${episode}-${type}-${attempt}-${active?.id || 'none'}`}
              kind="anime"
              episode={episode}
              initialSourceId={active?.id || nativeSources[0]?.id}
              movie={{
                id: animeId,
                title: `${title} · Episode ${episode}`,
                poster,
                backdrop,
                year,
                duration,
                license: null,
                attribution: `Episode guide from AniList. Sources: ${provider || 'AKARI'}.`,
              }}
              sources={nativeSources.length ? nativeSources : sources}
              showSourceSelector={false}
            />
          )}
        </div>
      )}

      <EpisodeSwitcher episodes={episodeList} episode={episode} type={type} baseHref={baseHref} />

      <p className="mt-5 text-xs leading-relaxed text-bone-500">
        Sources include Kuhi (VidPlay/Vidstream, Animegg, AniZone) and MegaPlay, Anixo, MegaVid, VidPlus embeds when available. If one source fails, try another.
      </p>
    </div>
  );
}
