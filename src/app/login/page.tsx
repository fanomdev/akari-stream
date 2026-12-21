import { Bookmark, MonitorPlay, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { AuthPanel } from '@/components/auth/AuthPanel';
import { isSupabaseConfigured } from '@/lib/supabase';
import { safeNextPath } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Log in or create an account',
  description: 'Sign in to sync your AKARI watchlist, viewing history and playback progress. An account is optional — browsing and open films stay free.',
  robots: { index: false, follow: true },
};

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value ?? '').trim();
}

const BENEFITS = [
  {
    icon: Bookmark,
    title: 'A watchlist that follows you',
    body: 'Save anime and films from any device and pick up exactly where you left off.',
  },
  {
    icon: MonitorPlay,
    title: 'Progress you never lose',
    body: 'Your place in a film is remembered on this device, and synced privately when you sign in.',
  },
  {
    icon: ShieldCheck,
    title: 'Private by default',
    body: 'Your library rows are yours alone, protected by row-level security. No ads, no selling data.',
  },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const rawMode = first(params.mode);
  const initialMode = rawMode === 'signup' || rawMode === 'forgot' ? rawMode : 'signin';
  const nextPath = safeNextPath(first(params.next), '/');

  return (
    <div className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-40 top-[-140px] h-[520px] w-[520px] rounded-full bg-persimmon-400/[0.09] blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-48 bottom-[-200px] h-[560px] w-[560px] rounded-full bg-bone-50/[0.035] blur-[130px]"
      />

      <div className="shell relative grid gap-10 pb-8 pt-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(420px,500px)] lg:items-center lg:gap-16 lg:pb-16 lg:pt-16">
        <aside className="relative hidden lg:flex lg:min-h-[640px] lg:flex-col lg:justify-between">
          <div>
            <p className="eyebrow">AKARI accounts</p>
            <h2 className="display-title mt-4 max-w-xl text-[68px] leading-[0.9] text-bone-50 xl:text-[80px]">
              A quiet place for everything you <em className="text-persimmon-300">meant</em> to watch.
            </h2>
            <p className="mt-6 max-w-lg text-pretty text-[15px] leading-relaxed text-bone-300">
              The lamp stays on for your list. Sign in only when you want your shelf to travel with you — browsing, searching and watching
              open films never need an account.
            </p>
          </div>

          <div className="relative mt-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -left-8 -top-24 select-none font-jp text-[230px] leading-none text-bone-50/[0.035]"
            >
              灯
            </div>
            <ul className="relative grid gap-3">
              {BENEFITS.map((benefit) => {
                const Icon = benefit.icon;
                return (
                  <li key={benefit.title} className="flex items-start gap-3.5 rounded-2xl border border-bone-50/[0.07] bg-ink-900/70 p-4 backdrop-blur-sm">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-persimmon-300">
                      <Icon size={18} strokeWidth={1.5} aria-hidden />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-bone-50">{benefit.title}</h3>
                      <p className="mt-1 max-w-md text-[13px] leading-relaxed text-bone-400">{benefit.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        <section aria-label="Account form" className="mx-auto w-full max-w-[500px] animate-fade-rise">
          <AuthPanel configured={isSupabaseConfigured()} initialMode={initialMode} nextPath={nextPath} />
        </section>
      </div>
    </div>
  );
}
