import { ArrowUpRight } from 'lucide-react';
import Link from '@/components/navigation/AppLink';

const FOOTER_LINKS = [
  {
    heading: 'Browse',
    links: [
      { href: '/anime', label: 'Anime' },
      { href: '/movies', label: 'Open films' },
      { href: '/search', label: 'Search' },
      { href: '/watchlist', label: 'Watchlist' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { href: '/login', label: 'Log in' },
      { href: '/login?mode=signup', label: 'Create account' },
      { href: '/profile', label: 'Profile and sync' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-bone-50/[0.07] bg-ink-900/50">
      <div className="shell grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr_1.2fr] md:py-16">
        <div>
          <Link href="/" className="display-title inline-flex items-baseline text-[32px] leading-none text-bone-50">
            akari
            <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-persimmon-400" aria-hidden />
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-bone-400">
            A late-night cinema for anime discovery and open-license film. Browse first. Sign in only when you want your library to follow you.
          </p>
          <p className="mt-4 font-jp text-xs text-bone-500">灯りは、物語のそばに。</p>
        </div>

        {FOOTER_LINKS.map((group) => (
          <div key={group.heading}>
            <h2 className="text-sm font-semibold text-bone-100">{group.heading}</h2>
            <ul className="mt-4 space-y-2.5">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="link-quiet text-sm">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <h2 className="text-sm font-semibold text-bone-100">Sources and credits</h2>
          <ul className="mt-4 space-y-3 text-sm text-bone-400">
            <li>
              Anime metadata by{' '}
              <a href="https://anilist.co" target="_blank" rel="noreferrer" className="link-quiet inline-flex items-center gap-1 underline decoration-bone-50/20 underline-offset-4">
                AniList <ArrowUpRight size={13} aria-hidden />
              </a>
              , with anime streams from Kuhi, MegaPlay and VidPlus
            </li>
            <li>
              Open films by the Blender Foundation and Blender Studio, streamed from the{' '}
              <a href="https://archive.org" target="_blank" rel="noreferrer" className="link-quiet inline-flex items-center gap-1 underline decoration-bone-50/20 underline-offset-4">
                Internet Archive <ArrowUpRight size={13} aria-hidden />
              </a>
              . Each title keeps its Creative Commons license and attribution.
            </li>
            <li>
              Film metadata for the wider catalogue comes from{' '}
              <a href="https://v3-cinemeta.strem.io/manifest.json" target="_blank" rel="noreferrer" className="link-quiet inline-flex items-center gap-1 underline decoration-bone-50/20 underline-offset-4">
                Cinemeta <ArrowUpRight size={13} aria-hidden />
              </a>
              {' '}(IMDb-based). Public-domain and catalogue films stream through CiniTV, EmbedWave and BingeAPI embeds.
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-bone-50/[0.06]">
        <div className="shell flex flex-col gap-2 py-5 text-xs text-bone-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} AKARI. AKARI does not host or scrape video files.</p>
          <p>Trailers and full episodes play on their official providers. Open films play from the Internet Archive.</p>
        </div>
      </div>
    </footer>
  );
}
