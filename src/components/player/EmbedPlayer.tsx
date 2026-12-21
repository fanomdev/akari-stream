'use client';

import { ExternalLink, RefreshCw } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import type { PlaybackSource } from '@/lib/types';

interface EmbedPlayerProps {
  title: string;
  source: PlaybackSource;
}

export function EmbedPlayer({ title, source }: EmbedPlayerProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-bone-50/[0.1] bg-black shadow-[0_28px_80px_rgba(0,0,0,0.5)]">
        <iframe
          ref={frameRef}
          key={`${source.id}-${reloadKey}`}
          src={source.url}
          title={`${title} - ${source.label}`}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-bone-400">
        <span>Streaming via {source.provider}. If it fails, switch source or reload.</span>
        <span className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={reload} className="inline-flex items-center gap-1 rounded-md border border-bone-50/15 px-2.5 py-1.5 font-medium text-bone-200 hover:border-bone-50/35">
            <RefreshCw size={12} strokeWidth={1.75} aria-hidden />
            Reload
          </button>
          <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-bone-50/15 px-2.5 py-1.5 font-medium text-bone-200 hover:border-bone-50/35">
            Open on {source.provider}
            <ExternalLink size={12} strokeWidth={1.75} aria-hidden />
          </a>
        </span>
      </div>
    </div>
  );
}
