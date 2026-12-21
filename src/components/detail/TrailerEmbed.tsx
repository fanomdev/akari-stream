import { ExternalLink } from 'lucide-react';
import { youtubeVideoId } from '@/lib/utils';

export function TrailerEmbed({ url, title }: { url: string; title: string }) {
  const id = youtubeVideoId(url);
  if (!id) return null;

  return (
    <div className="overflow-hidden rounded-2xl border border-bone-50/10 bg-ink-900">
      <div className="relative aspect-video w-full bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`}
          title={`${title} — official trailer`}
          className="absolute inset-0 h-full w-full"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bone-50/[0.07] px-4 py-3 text-xs text-bone-400">
        <span>Official trailer embedded from YouTube in privacy-enhanced mode.</span>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="link-quiet inline-flex items-center gap-1.5 font-medium underline decoration-bone-50/20 underline-offset-4"
        >
          Watch on YouTube
          <ExternalLink size={12} strokeWidth={1.5} aria-hidden />
        </a>
      </div>
    </div>
  );
}
