'use client';

import { CircleAlert, KeyRound, LoaderCircle, PartyPopper } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { safeNextPath } from '@/lib/utils';

function describeLinkError(raw: string | null): string {
  const value = (raw ?? '').trim().toLowerCase();
  if (value.includes('expired')) return 'That link has expired. Request a fresh one and use it soon after it arrives.';
  if (value.includes('access_denied') || value.includes('denied')) return 'That link was cancelled or has already been used. Request a new one if you still need it.';
  return 'That confirmation or recovery link is invalid. It may have expired or already been used.';
}

export function AuthCallbackClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { configured, authReady, user } = useLibrary();
  const nextPath = safeNextPath(searchParams.get('next'), '/');
  const rawError = searchParams.get('error_description') ?? searchParams.get('error_code') ?? searchParams.get('error');
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(rawError ? 'error' : 'loading');
  const [message, setMessage] = useState<string | null>(rawError ? describeLinkError(rawError) : null);

  useEffect(() => {
    if (!configured || rawError) return;
    if (status === 'success') return;

    let cancelled = false;
    const supabase = isSupabaseConfigured() ? getSupabase() : null;

    async function run() {
      try {
        // Explicitly exchange PKCE code if present (more reliable than relying only on detectSessionInUrl).
        if (code && supabase) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (tokenHash && type && supabase) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: type as 'signup' | 'magiclink' | 'recovery' | 'invite' | 'email_change' | 'email',
          });
          if (error) throw error;
        }

        // Give auth context a moment to pick up the session.
        if (!cancelled) {
          setStatus('success');
        }
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : 'This link could not be verified.';
        // If session is already there, treat as success.
        if (user) {
          setStatus('success');
          return;
        }
        setMessage(describeLinkError(msg));
        setStatus('error');
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [code, configured, rawError, status, tokenHash, type, user]);

  // Once authenticated, show success then redirect.
  useEffect(() => {
    if (status !== 'success') return;
    if (!user && !authReady) return;
    // If we have a user (or auth finished and likely logged in), redirect after showing success.
    if (user) {
      const t = window.setTimeout(() => {
        router.replace(nextPath);
        router.refresh();
      }, 1400);
      return () => window.clearTimeout(t);
    }
    // No user after auth ready: show error.
    if (authReady && !user) {
      setMessage('Your email may be confirmed, but we could not start a session in this browser. Please sign in.');
      setStatus('error');
    }
  }, [authReady, nextPath, router, status, user]);

  if (!configured) {
    return (
      <div className="panel-raised mx-auto max-w-lg p-7 text-center sm:p-9">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-bone-300">
          <KeyRound size={20} strokeWidth={1.5} aria-hidden />
        </span>
        <h1 className="display-title mt-5 text-[34px] leading-none text-bone-50">Accounts aren’t connected here.</h1>
        <p className="mt-3 text-pretty text-sm leading-relaxed text-bone-400">
          This deployment has no Supabase project configured, so there is no account link to verify. You can keep using AKARI as a guest —
          your library stays in this browser.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href="/" className="btn btn-primary">Back to home</Link>
          <Link href="/watchlist" className="btn btn-secondary">Open watchlist</Link>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="panel-raised mx-auto max-w-lg p-7 text-center sm:p-9">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-persimmon-400/25 bg-persimmon-400/[0.08] text-persimmon-300">
          <CircleAlert size={20} strokeWidth={1.5} aria-hidden />
        </span>
        <h1 className="display-title mt-5 text-[34px] leading-none text-bone-50">That link didn’t work.</h1>
        <p className="mt-3 text-pretty text-sm leading-relaxed text-bone-400">{message || describeLinkError(rawError)}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className="btn btn-primary">Sign in</Link>
          <Link href="/login?mode=forgot" className="btn btn-secondary">Request a new link</Link>
        </div>
      </div>
    );
  }

  if (status === 'success' && user) {
    return (
      <div className="panel-raised mx-auto max-w-lg p-7 text-center sm:p-9" role="status" aria-live="polite">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300">
          <PartyPopper size={20} strokeWidth={1.5} aria-hidden />
        </span>
        <h1 className="display-title mt-5 text-[34px] leading-none text-bone-50">Email verified.</h1>
        <p className="mt-3 text-sm leading-relaxed text-bone-400">Your account is confirmed and you’re signed in. Taking you to AKARI…</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href={nextPath} className="btn btn-primary">Continue</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-raised mx-auto max-w-lg p-7 text-center sm:p-9" role="status" aria-live="polite">
      <LoaderCircle size={26} strokeWidth={1.5} className="mx-auto animate-spin text-persimmon-300" aria-hidden />
      <h1 className="display-title mt-5 text-[34px] leading-none text-bone-50">Verifying your link…</h1>
      <p className="mt-3 text-sm leading-relaxed text-bone-400">This only takes a moment. Keep this tab open while we confirm your session.</p>
    </div>
  );
}
