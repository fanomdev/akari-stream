'use client';

import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { EmbedPlayer } from '@/components/player/EmbedPlayer';
import { Theatre } from '@/components/player/Theatre';
import type { PlaybackSource } from '@/lib/types';

interface Props {
  movie: {
    id: string;
    title: string;
    poster?: string | null;
    backdrop?: string | null;
    year?: number | null;
    duration?: number | null;
    license?: string | null;
    attribution?: string | null;
  };
  initialSources?: PlaybackSource[];
}

function normalizeImdbId(id: string): string | null {
  const m = id.match(/(tt\d+)/i);
  return m ? m[1].toLowerCase() : null;
}

function embedSources(imdbId: string): PlaybackSource[] {
  return [
    { id: `bingeapi-${imdbId}`, provider: 'BingeAPI', label: 'BingeAPI', kind: 'embed', url: `https://bingeapi.st/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `cinitv-${imdbId}`, provider: 'CiniTV', label: 'CiniTV', kind: 'embed', url: `https://api.cinitv.com/embed/movie/${imdbId}`, quality: 'Auto', official: false },
    { id: `embedwave-${imdbId}`, provider: 'EmbedWave', label: 'EmbedWave', kind: 'embed', url: `https://embedwave.cc/embed/movie/${imdbId}`, quality: 'Auto', official: false },
  ];
}

export function MovieStreamPlayer({ movie, initialSources = [] }: Props) {
  const [attempt, setAttempt] = useState(0);
  const sources = useMemo(() => {
    if (initialSources.length > 0) return initialSources;
    const imdbId = normalizeImdbId(movie.id);
    return imdbId ? embedSources(imdbId) : [];
  }, [initialSources, movie.id]);

  const retry = useCallback(() => setAttempt((v) => v + 1), []);

  if (sources.length === 0) {
    return (
      <div className="player-shell flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-2xl border border-bone-50/[0.1] bg-ink-900 px-5 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-persimmon-400/30 bg-persimmon-400/10 text-persimmon-300">
          <AlertTriangle size={21} strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h2 className="display-title text-[26px] leading-none text-bone-50">No stream found</h2>
          <p className="mt-2 max-w-md text-pretty text-sm text-bone-300">No stream sources were found for this title.</p>
        </div>
        <button type="button" onClick={retry} className="btn btn-primary">
          <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
          Try again
        </button>
      </div>
    );
  }

  const active = sources[attempt % sources.length] ?? sources[0];
  const native = sources.filter((s) => s.kind === 'mp4' || s.kind === 'hls');
  return (
    <div className="space-y-3">
      {sources.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Video sources">
          {sources.map((source, index) => (
            <button
              key={source.id}
              type="button"
              onClick={() => setAttempt(index)}
              aria-current={source.id === active.id ? 'true' : undefined}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${source.id === active.id ? 'border-persimmon-400/50 bg-persimmon-400/10 text-bone-50' : 'border-bone-50/10 text-bone-300 hover:border-bone-50/25'}`}
            >
              {source.label}
            </button>
          ))}
        </div>
      ) : null}
      {active.kind === 'embed' || native.length === 0 ? (
        <EmbedPlayer key={`${active.id}-${attempt}`} title={movie.title} source={active} />
      ) : (
        <Theatre key={active.id} initialSourceId={active.id} movie={movie} sources={native} />
      )}
    </div>
  );
}
