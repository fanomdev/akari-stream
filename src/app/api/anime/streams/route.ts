import { NextResponse } from 'next/server';
import { getAnime } from '@/lib/catalog';
import { anilistIdForAnime, embedProxyUrl, getKuhiStreams } from '@/lib/providers/kuhi';
import { isValidAnimeId } from '@/lib/utils';
import type { PlaybackSource } from '@/lib/types';

function embedAnimeSources(
  anilistId: number,
  malId: number | null,
  episode: number,
  type: 'sub' | 'dub',
): PlaybackSource[] {
  // MegaPlay, Anixo and MegaVid (ani + MAL) are routed through the akari-kuhi
  // Cloudflare Worker (/e/<host>/...) so the embed page, API calls and video
  // segments are fetched via Cloudflare rather than straight from the embed
  // hosts. VidPlus stays direct: player.vidplus.to serves a Cloudflare Turnstile
  // challenge that a server-side proxy cannot pass.
  const megaplayUrl = `https://megaplay.buzz/stream/ani/${anilistId}/${episode}/${type}`;
  const anixoUrl = `https://anixo.buzz/embed/ani/${anilistId}/${episode}/${type}?color=%23e63946`;
  const megavidUrl = `https://megavid.buzz/ani/${anilistId}/${episode}/${type}?color=%23e63946&autoplay=true`;
  const megavidMalUrl = malId
    ? `https://megavid.buzz/mal/${malId}/${episode}/${type}?color=%23e63946&autoplay=true`
    : null;
  const vidplusUrl = `https://player.vidplus.to/embed/anime/${anilistId}/${episode}?dub=${type === 'dub' ? 'true' : 'false'}`;
  return [
    {
      id: `megaplay-${anilistId}-${episode}-${type}`,
      provider: 'MegaPlay',
      label: `MegaPlay (${type})`,
      kind: 'embed',
      url: embedProxyUrl(megaplayUrl),
      official: false,
    },
    {
      id: `anixo-${anilistId}-${episode}-${type}`,
      provider: 'Anixo',
      label: `Anixo (${type})`,
      kind: 'embed',
      url: embedProxyUrl(anixoUrl),
      official: false,
    },
    {
      id: `megavid-${anilistId}-${episode}-${type}`,
      provider: 'MegaVid',
      label: `MegaVid (${type})`,
      kind: 'embed',
      url: embedProxyUrl(megavidUrl),
      official: false,
    },
    ...(megavidMalUrl
      ? [
          {
            id: `megavid-mal-${malId}-${episode}-${type}`,
            provider: 'MegaVid',
            label: `MegaVid MAL (${type})`,
            kind: 'embed' as const,
            url: embedProxyUrl(megavidMalUrl),
            official: false,
          },
        ]
      : []),
    {
      id: `vidplus-${anilistId}-${episode}-${type}`,
      provider: 'VidPlus',
      label: `VidPlus (${type})`,
      kind: 'embed',
      url: vidplusUrl,
      official: false,
    },
  ];
}

export const dynamic = 'force-dynamic';
// Kuhi races providers (and may retry fallbacks) before answering.
export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = (params.get('id') ?? '').trim().slice(0, 160);
  if (!isValidAnimeId(id)) {
    return NextResponse.json({ error: 'Provide a valid anime id.' }, { status: 400 });
  }
  const episode = Number(params.get('episode') ?? 1);
  if (!Number.isInteger(episode) || episode < 1 || episode > 5000) {
    return NextResponse.json({ error: 'Episode must be a positive integer.' }, { status: 400 });
  }
  const type = params.get('type') === 'dub' ? 'dub' : 'sub';
  const provider = (params.get('provider') ?? '').trim().slice(0, 40);

  try {
    const anime = await getAnime(id);
    if (!anime) return NextResponse.json({ error: 'Title not found.' }, { status: 404 });
    const anilistId = await anilistIdForAnime(anime);
    if (!anilistId) {
      return NextResponse.json({ error: 'No AniList mapping is available for this title.' }, { status: 404 });
    }
    const embeds = embedAnimeSources(anilistId, anime.malId ?? null, episode, type);
    let kuhi = { sources: [] as PlaybackSource[], provider: null as string | null, reason: undefined as string | undefined };
    try {
      // Explicit provider (e.g. AniZone, which can take ~40-50s) gets a generous
      // timeout so it can finish inside the 60s function budget. The default
      // fast provider (anikoto/VidPlay) stays short so playback starts quickly.
      kuhi = (await getKuhiStreams(anilistId, episode, {
        type,
        provider: provider || undefined,
        title: anime.title,
        timeoutMs: provider ? 50_000 : 25_000,
      })) as typeof kuhi;
    } catch {}

    // Default: Kuhi (anikoto → VidPlay/Vidstream mirrors), then MegaPlay/VidPlus
    // embeds. AniZone is fetched separately by the player in the background
    // (`provider=anizone`) because it is slow and must not block first paint.
    const merged: PlaybackSource[] = [];
    const seen = new Set<string>();
    for (const s of [...(kuhi.sources || []), ...embeds]) {
      if (!s?.url || seen.has(s.url)) continue;
      seen.add(s.url);
      merged.push(s);
    }
    // An explicit provider (e.g. the player's background AniZone request) only
    // returns Kuhi's own streams and must never be cached: a fallback answer
    // cached for 60s would hide the requested provider on the next attempt.
    const sources = provider ? merged.filter((s) => s.provider === 'Kuhi') : merged;
    const providerName = kuhi.provider || 'Kuhi';
    const cacheHeaders = provider
      ? { 'Cache-Control': 'no-store' }
      : { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' };
    if (sources.length === 0) {
      return NextResponse.json(
        { error: kuhi.reason || 'No playable sources found for this episode.', sources: [], provider: providerName },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { sources, provider: providerName, anilistId, episode, type },
      { headers: cacheHeaders },
    );
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message || 'Streams are temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
