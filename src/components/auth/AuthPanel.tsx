'use client';

import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { InlineNotice } from '@/components/content/States';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { authErrorMessage, isValidEmail } from '@/lib/auth-errors';
import { getSupabase } from '@/lib/supabase';

type AuthMode = 'signin' | 'signup' | 'forgot';

interface AuthPanelProps {
  configured: boolean;
  initialMode: AuthMode;
  nextPath: string;
}

function callbackUrl(next: string): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-bone-100">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required
          minLength={8}
          maxLength={72}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="field pr-12"
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-bone-400 transition-colors hover:bg-bone-50/[0.06] hover:text-bone-100"
        >
          {visible ? <EyeOff size={17} strokeWidth={1.5} aria-hidden /> : <Eye size={17} strokeWidth={1.5} aria-hidden />}
        </button>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-bone-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AuthPanel({ configured, initialMode, nextPath }: AuthPanelProps) {
  const router = useRouter();
  const { user, authReady, watchlist, history } = useLibrary();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string; confirm?: string }>({});

  const localCount = watchlist.length + history.length;

  useEffect(() => {
    if (confirmationSentTo) return;
    if (authReady && user) {
      router.replace(nextPath);
    }
  }, [authReady, confirmationSentTo, nextPath, router, user]);

  const title = useMemo(() => {
    if (mode === 'signup') return 'Create your account';
    if (mode === 'forgot') return 'Reset your password';
    return 'Welcome back';
  }, [mode]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setNotice(null);
    setFieldErrors({});
    setPassword('');
    setConfirm('');
  }

  function validate(nextMode: AuthMode): boolean {
    const errors: { email?: string; password?: string; confirm?: string } = {};
    if (nextMode !== 'signup') {
      if (!email.trim()) errors.email = 'Enter your email address.';
      else if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
    } else if (email.trim() && !isValidEmail(email)) {
      errors.email = 'Enter a valid email address.';
    }
    if (nextMode !== 'forgot') {
      if (!password) errors.password = 'Enter your password.';
      else if (password.length < 8) errors.password = 'Use at least 8 characters.';
      else if (password.length > 72) errors.password = 'Use 72 characters or fewer.';
    }
    if (nextMode === 'signup' && confirm !== password) errors.confirm = 'The passwords do not match.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!configured) return;
    if (!validate(mode)) return;

    setBusy(true);
    try {
      const supabase = getSupabase();
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) {
          setError(authErrorMessage(signInError.message));
          return;
        }
        router.replace(nextPath);
        router.refresh();
      } else if (mode === 'signup') {
        const displayName = name.trim().slice(0, 60);
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: callbackUrl(nextPath),
            data: displayName ? { display_name: displayName } : undefined,
          },
        });
        if (signUpError) {
          setError(authErrorMessage(signUpError.message));
          return;
        }
        if (data.session) {
          router.replace(nextPath);
          router.refresh();
        } else {
          setConfirmationSentTo(email.trim());
        }
      } else {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: callbackUrl('/reset-password'),
        });
        if (resetError) {
          setError(authErrorMessage(resetError.message));
          return;
        }
        // Do not reveal whether an account exists for the address.
        setNotice('If an account exists for that email, a password reset link is on its way. The link expires shortly, so use it soon.');
      }
    } catch (caught) {
      setError(authErrorMessage((caught as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    if (!confirmationSentTo || !configured) return;
    setBusy(true);
    setError(null);
    try {
      const { error: resendError } = await getSupabase().auth.resend({
        type: 'signup',
        email: confirmationSentTo,
        options: { emailRedirectTo: callbackUrl(nextPath) },
      });
      if (resendError) setError(authErrorMessage(resendError.message));
      else setNotice('Confirmation email sent again. It can take a minute to arrive — check spam too.');
    } catch (caught) {
      setError(authErrorMessage((caught as Error).message));
    } finally {
      setBusy(false);
    }
  }

  if (confirmationSentTo) {
    return (
      <div className="panel-raised p-6 sm:p-8" aria-live="polite">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-moss-400/30 bg-moss-400/[0.08] text-moss-300">
          <Mail size={21} strokeWidth={1.5} aria-hidden />
        </span>
        <h2 className="display-title mt-5 text-[34px] leading-none text-bone-50">Check your inbox.</h2>
        <p className="mt-3 text-pretty text-sm leading-relaxed text-bone-300">
          We sent a confirmation link to <span className="font-semibold text-bone-50">{confirmationSentTo}</span>. Open it on this device to
          finish creating your account, then you’ll be brought back to AKARI.
        </p>
        {notice ? <div className="mt-4"><InlineNotice>{notice}</InlineNotice></div> : null}
        {error ? <div className="mt-4"><InlineNotice tone="warning">{error}</InlineNotice></div> : null}
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button type="button" onClick={() => void resendConfirmation()} disabled={busy} className="btn btn-secondary">
            {busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden /> : null}
            Resend email
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmationSentTo(null);
              switchMode('signin');
            }}
            className="btn btn-ghost"
          >
            Back to sign in
          </button>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-bone-500">
          Already confirmed? Sign in with the same email and password. Links can land in spam or promotions folders.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="panel-raised overflow-hidden">
        <div className="border-b border-bone-50/[0.07] p-6 pb-5 sm:p-8 sm:pb-6">
          <p className="eyebrow">{mode === 'signup' ? 'Join AKARI' : mode === 'forgot' ? 'Account recovery' : 'Your account'}</p>
          <h1 className="display-title mt-2.5 text-[38px] leading-[0.95] text-bone-50 sm:text-[44px]">{title}</h1>
          <p className="mt-3 max-w-md text-pretty text-sm leading-relaxed text-bone-400">
            {mode === 'signup'
              ? 'Keep your watchlist and viewing progress synced across devices. Browsing and open films never require an account.'
              : mode === 'forgot'
                ? 'Enter the email address you signed up with and we’ll send a secure link to choose a new password.'
                : 'Sign in to sync your watchlist, viewing history and playback progress.'}
          </p>
        </div>

        {!configured ? (
          <div className="p-6 sm:p-8">
            <InlineNotice tone="warning">
              <span className="font-semibold text-bone-50">Accounts are not connected on this deployment.</span> Add{' '}
              <code className="rounded bg-ink-950 px-1.5 py-0.5 text-[12px] text-bone-200">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-ink-950 px-1.5 py-0.5 text-[12px] text-bone-200">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, run the SQL
              migrations in <code className="rounded bg-ink-950 px-1.5 py-0.5 text-[12px] text-bone-200">supabase/migrations</code>, then reload.
              Until then AKARI runs in guest mode and keeps your library in this browser.
            </InlineNotice>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href={nextPath === '/' ? '/watchlist' : nextPath} className="btn btn-primary">
                Continue as guest
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden />
              </Link>
              <Link href="/movies" className="btn btn-secondary">
                Browse open films
              </Link>
            </div>
          </div>
        ) : mode === 'forgot' ? (
          <form onSubmit={onSubmit} noValidate className="space-y-5 p-6 sm:p-8">
            {error ? <InlineNotice tone="warning">{error}</InlineNotice> : null}
            {notice ? <InlineNotice>{notice}</InlineNotice> : null}
            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-bone-100">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
                maxLength={254}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                className="field"
              />
              {fieldErrors.email ? (
                <p id="auth-email-error" className="mt-1.5 text-xs text-persimmon-300">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>
            <button type="submit" disabled={busy} className="btn btn-primary w-full">
              {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <KeyRound size={16} strokeWidth={1.75} aria-hidden />}
              {busy ? 'Sending link…' : 'Send reset link'}
            </button>
            <button type="button" onClick={() => switchMode('signin')} className="btn btn-ghost w-full">
              Back to sign in
            </button>
          </form>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-5 p-6 sm:p-8">
            <div className="flex items-center gap-1 rounded-xl border border-bone-50/10 bg-ink-950/60 p-1" role="tablist" aria-label="Account action">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`h-10 flex-1 rounded-lg text-sm font-semibold transition-colors ${mode === 'signin' ? 'bg-bone-50 text-ink-950' : 'text-bone-300 hover:text-bone-50'}`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`h-10 flex-1 rounded-lg text-sm font-semibold transition-colors ${mode === 'signup' ? 'bg-bone-50 text-ink-950' : 'text-bone-300 hover:text-bone-50'}`}
              >
                Create account
              </button>
            </div>

            {error ? <InlineNotice tone="warning">{error}</InlineNotice> : null}

            {mode === 'signup' ? (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-bone-100">
                  Display name <span className="font-normal text-bone-500">(optional)</span>
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="nickname"
                  placeholder="What should we call you?"
                  maxLength={60}
                  className="field"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-bone-100">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
                maxLength={254}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                className="field"
              />
              {fieldErrors.email ? (
                <p id="auth-email-error" className="mt-1.5 text-xs text-persimmon-300">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <PasswordField
                id="auth-password"
                label="Password"
                value={password}
                onChange={setPassword}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                hint={mode === 'signup' ? 'Use 8–72 characters. A passphrase of a few words works well.' : undefined}
              />
              {fieldErrors.password ? (
                <p className="mt-1.5 text-xs text-persimmon-300" role="alert">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            {mode === 'signup' ? (
              <div>
                <PasswordField
                  id="auth-confirm"
                  label="Confirm password"
                  value={confirm}
                  onChange={setConfirm}
                  autoComplete="new-password"
                  placeholder="Type it once more"
                />
                {fieldErrors.confirm ? (
                  <p className="mt-1.5 text-xs text-persimmon-300" role="alert">
                    {fieldErrors.confirm}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="flex justify-end">
                <button type="button" onClick={() => switchMode('forgot')} className="link-quiet rounded-md text-[13px] font-medium underline decoration-bone-50/20 underline-offset-4">
                  Forgot password?
                </button>
              </div>
            )}

            <button type="submit" disabled={busy} className="btn btn-primary w-full">
              {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <ArrowRight size={16} strokeWidth={1.75} aria-hidden />}
              {busy ? (mode === 'signup' ? 'Creating account…' : 'Signing in…') : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>

            {mode === 'signup' ? (
              <p className="text-xs leading-relaxed text-bone-500">
                By creating an account you agree to keep AKARI’s sources and attribution intact when sharing. We’ll email a confirmation link before your account is activated.
              </p>
            ) : null}
          </form>
        )}
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-xl border border-bone-50/[0.07] bg-ink-900/60 px-4 py-3.5 text-xs leading-relaxed text-bone-400">
        <ShieldCheck size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-bone-300" aria-hidden />
        <p>
          Login is optional. Without an account your watchlist and progress live only in this browser.
          {localCount > 0
            ? ` You currently have ${localCount} guest item${localCount === 1 ? '' : 's'} — sign in and they’ll be merged into your account.`
            : ' Sign in whenever you want them to follow you to another device.'}
        </p>
      </div>

      <p className="mt-5 text-center text-sm text-bone-400">
        Just browsing?{' '}
        <Link href={nextPath === '/' ? '/' : nextPath} className="font-semibold text-bone-100 underline decoration-bone-50/25 underline-offset-4 hover:text-white">
          Continue without an account
        </Link>
      </p>

      <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-bone-500">
        <Sparkles size={13} strokeWidth={1.5} aria-hidden />
        No account is ever needed to browse or watch open films.
      </p>
    </div>
  );
}
