import { ArrowUpRight, Info, Play } from 'lucide-react';
import type { OfficialLink } from '@/lib/types';
import { isHttpUrl } from '@/lib/utils';

export function OfficialLinks({
  links,
  title,
  streamingHref,
}: {
  links: OfficialLink[];
  title: string;
  /** When set, licensed streaming services point to this on-site episode URL instead of leaving AKARI. */
  streamingHref?: string;
}) {
  const safeLinks = links.filter((link) => isHttpUrl(link.url));
  if (!safeLinks.length) return null;
  const streaming = safeLinks.filter((link) => link.kind === 'streaming');
  const info = safeLinks.filter((link) => link.kind !== 'streaming');

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {[...streaming, ...info].map((link, index) => {
        const internalStream = link.kind === 'streaming' && Boolean(streamingHref);
        return (
        <a
          key={`${link.provider}-${link.url}-${index}`}
          href={internalStream ? streamingHref : link.url}
          {...(internalStream ? {} : { target: '_blank', rel: 'noreferrer' })}
          className="group flex min-h-[64px] items-center gap-3 rounded-xl border border-bone-50/10 bg-ink-850 px-4 py-3 transition-colors hover:border-bone-50/25 hover:bg-ink-800"
        >
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              link.kind === 'streaming' ? 'bg-persimmon-400 text-ink-950' : 'border border-bone-50/10 text-bone-300'
            }`}
            aria-hidden
          >
            {link.kind === 'streaming' ? <Play size={16} strokeWidth={2} fill="currentColor" /> : <Info size={16} strokeWidth={1.5} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-bone-50">{link.provider}</span>
            <span className="mt-0.5 block text-xs text-bone-400">
              {link.kind === 'streaming' ? 'Official stream' : 'More information'}
              {link.language ? ` · ${link.language}` : ''}
            </span>
          </span>
          <ArrowUpRight size={16} strokeWidth={1.5} className="shrink-0 text-bone-400 transition-colors group-hover:text-bone-50" aria-hidden />
          <span className="sr-only">
            {internalStream ? `Watch ${title} on AKARI (listed on ${link.provider})` : `Open ${link.provider} for ${title} in a new tab`}
          </span>
        </a>
        );
      })}
    </div>
  );
}
