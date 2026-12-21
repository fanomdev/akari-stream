'use client';

import { Bookmark, Clapperboard, Film, Home, LogIn, Search, Tv, UserRound } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { SearchCommand } from '@/components/search/SearchCommand';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home, match: (path: string) => path === '/' },
  { href: '/anime', label: 'Anime', icon: Tv, match: (path: string) => path.startsWith('/anime') },
  { href: '/movies', label: 'Movies', icon: Film, match: (path: string) => path.startsWith('/movie') },
  { href: '/search', label: 'Search', icon: Search, match: (path: string) => path.startsWith('/search') },
  { href: '/watchlist', label: 'Watchlist', icon: Bookmark, match: (path: string) => path.startsWith('/watchlist') },
];

function Brand() {
  return (
    <Link href="/" className="group flex items-baseline gap-2 rounded-md" aria-label="AKARI home">
      <span className="display-title relative text-[30px] leading-none text-bone-50">
        akari
        <span className="absolute -right-2.5 top-0.5 h-1.5 w-1.5 rounded-full bg-persimmon-400" aria-hidden />
      </span>
      <span className="hidden font-jp text-[10px] leading-none text-bone-400 transition-colors group-hover:text-bone-200 sm:inline">灯り</span>
    </Link>
  );
}

export function NavDock() {
  const pathname = usePathname() ?? '/';
  const { user, authReady, watchlist } = useLibrary();
  const authHref = user ? '/profile' : '/login';
  const authLabel = user ? 'Profile' : 'Log in';
  const mobileNavRef = useRef<HTMLDivElement>(null);

  // On very narrow phones the mobile dock scrolls sideways; keep the active tab in view.
  useEffect(() => {
    const scroller = mobileNavRef.current;
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    const current = scroller.querySelector<HTMLElement>('[aria-current="page"]');
    if (!current) return;
    const bounds = scroller.getBoundingClientRect();
    const rect = current.getBoundingClientRect();
    const left = rect.left - bounds.left + scroller.scrollLeft;
    const right = left + rect.width;
    const edge = bounds.width < 360 ? 12 : 16;
    if (right > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollLeft = Math.min(right + edge - scroller.clientWidth, scroller.scrollWidth - scroller.clientWidth);
    } else if (left < scroller.scrollLeft) {
      scroller.scrollLeft = Math.max(0, left - edge);
    }
  }, [pathname]);

  return (
    <header className="sticky top-0 z-50 border-b border-bone-50/[0.07] bg-ink-950">
      <div className="shell flex h-16 items-center justify-between gap-4 lg:h-[72px]">
        <Brand />

        <nav aria-label="Primary" className="hidden items-center gap-1 rounded-xl border border-bone-50/[0.08] bg-ink-900/80 p-1 lg:flex">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors',
                  active ? 'bg-bone-50/[0.09] text-bone-50' : 'text-bone-300 hover:bg-bone-50/[0.05] hover:text-bone-50',
                )}
              >
                <Icon size={16} strokeWidth={1.5} aria-hidden />
                {item.label}
                {item.href === '/watchlist' && watchlist.length > 0 ? (
                  <span className="ml-0.5 rounded-md bg-bone-50/10 px-1.5 py-0.5 text-[11px] tabular-nums text-bone-300">
                    {watchlist.length}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <SearchCommand />
          <Link
            href={authHref}
            className="hidden h-10 items-center gap-2 rounded-lg border border-bone-50/[0.12] px-3.5 text-sm font-medium text-bone-100 transition-colors hover:border-bone-50/25 hover:bg-bone-50/[0.05] sm:flex"
          >
            {user ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-persimmon-400 text-[11px] font-bold text-ink-950" aria-hidden>
                {(user.email?.[0] ?? 'a').toUpperCase()}
              </span>
            ) : (
              <LogIn size={16} strokeWidth={1.5} aria-hidden />
            )}
            {authLabel}
          </Link>
          <Link href={authHref} className="icon-button sm:hidden" aria-label={authLabel}>
            {user ? <UserRound size={19} strokeWidth={1.5} aria-hidden /> : <LogIn size={19} strokeWidth={1.5} aria-hidden />}
          </Link>
        </div>
      </div>

      <nav aria-label="Primary mobile" className="border-t border-bone-50/[0.06] lg:hidden">
        <div ref={mobileNavRef} className="no-scrollbar flex h-12 items-center gap-0.5 overflow-x-auto px-3 sm:gap-1 sm:px-4">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors sm:gap-2 sm:px-3',
                  active ? 'bg-bone-50/[0.09] text-bone-50' : 'text-bone-300 hover:text-bone-50',
                )}
              >
                <Icon size={15} strokeWidth={1.5} aria-hidden className="hidden sm:block" />
                {item.label}
                {item.href === '/watchlist' && watchlist.length > 0 ? (
                  <span className="rounded bg-bone-50/10 px-1.5 text-[11px] tabular-nums">{watchlist.length}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
