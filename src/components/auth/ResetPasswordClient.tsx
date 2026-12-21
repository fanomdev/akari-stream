'use client';

import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle } from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { InlineNotice } from '@/components/content/States';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { authErrorMessage } from '@/lib/auth-errors';
import { getSupabase } from '@/lib/supabase';

function NewPasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  describedBy,
  invalid,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  describedBy?: string;
  invalid?: boolean;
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
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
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
    </div>
  );
}

export function ResetPasswordClient() {
  const router = useRouter();
  const { configured, authReady, user } = useLibrary();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => {
      router.replace('/profile');
      router.refresh();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [done, router]);

  function validate(): boolean {
    const errors: { password?: string; confirm?: string } = {};
    if (password.length < 8) errors.password = 'Use at least 8 characters.';
    else if (password.length > 72) errors.password = 'Use 72 characters or fewer.';
    if (confirm !== password) errors.confirm = 'The passwords do not match.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!configured || !validate()) return;
    setBusy(true);
    try {
      const { error: updateError } = await getSupabase().auth.updateUser({ password });
      if (updateError) {
        setError(authErrorMessage(updateError.message));
        return;
      }
      setPassword('');
      setConfirm('');
      setDone(true);
    } catch (caught) {
      setError(authErrorMessage((caught as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell flex min-h-[68vh] items-center justify-center py-10 sm:py-14">
      <div className="w-full max-w-[500px] animate-fade-rise">
        <div className="panel-raised overflow-hidden">
          <div className="border-b border-bone-50/[0.07] p-6 pb-5 sm:p-8 sm:pb-6">
            <p className="eyebrow">Account recovery</p>
            <h1 className="display-title mt-2.5 text-[38px] leading-[0.95] text-bone-50 sm:text-[44px]">
              {done ? 'Password updated.' : 'Choose a new password.'}
            </h1>
            <p className="mt-3 max-w-md text-pretty text-sm leading-relaxed text-bone-400">
              {done
                ? 'You’re still signed in. Taking you to your profile…'
                : 'Pick something you haven’t used for this account before. You’ll stay signed in on this device after saving.'}
            </p>
          </div>

          {!configured ? (
            <div className="space-y-5 p-6 sm:p-8">
              <InlineNotice tone="warning">
                Accounts aren’t connected on this deployment, so there is no password to reset. AKARI works in guest mode with your library kept
                in this browser.
              </InlineNotice>
              <Link href="/" className="btn btn-primary w-full">
                Back to home
              </Link>
            </div>
          ) : done ? (
            <div className="p-6 sm:p-8" role="status" aria-live="polite">
              <div className="flex items-start gap-3 rounded-xl border border-moss-400/25 bg-moss-400/[0.07] px-4 py-3.5 text-sm leading-relaxed text-bone-100">
                <CheckCircle2 size={17} strokeWidth={1.5} className="mt-0.5 shrink-0 text-moss-300" aria-hidden />
                <p>Your password was changed. Use it next time you sign in on another device.</p>
              </div>
              <Link href="/profile" className="btn btn-primary mt-5 w-full">
                Go to profile now
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden />
              </Link>
            </div>
          ) : !authReady ? (
            <div className="p-6 sm:p-8" role="status" aria-live="polite">
              <div className="flex items-center gap-3 text-sm text-bone-400">
                <LoaderCircle size={18} className="animate-spin text-persimmon-300" aria-hidden />
                Checking your recovery link…
              </div>
            </div>
          ) : !user ? (
            <div className="space-y-5 p-6 sm:p-8">
              <InlineNotice tone="warning">
                This recovery link is invalid or has expired, or the session was opened in a different browser. Request a fresh link and open it
                in the same browser.
              </InlineNotice>
              <div className="flex flex-wrap gap-2.5">
                <Link href="/login?mode=forgot" className="btn btn-primary">
                  Request a new link
                </Link>
                <Link href="/login" className="btn btn-secondary">
                  Back to sign in
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-5 p-6 sm:p-8">
              {error ? <InlineNotice tone="warning">{error}</InlineNotice> : null}
              <div>
                <NewPasswordField
                  id="reset-password"
                  label="New password"
                  value={password}
                  onChange={setPassword}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  invalid={Boolean(fieldErrors.password)}
                  describedBy={fieldErrors.password ? 'reset-password-error' : 'reset-password-hint'}
                />
                {fieldErrors.password ? (
                  <p id="reset-password-error" className="mt-1.5 text-xs text-persimmon-300" role="alert">
                    {fieldErrors.password}
                  </p>
                ) : (
                  <p id="reset-password-hint" className="mt-1.5 text-xs text-bone-500">
                    Use 8–72 characters. A passphrase of a few words works well.
                  </p>
                )}
              </div>
              <div>
                <NewPasswordField
                  id="reset-confirm"
                  label="Confirm new password"
                  value={confirm}
                  onChange={setConfirm}
                  autoComplete="new-password"
                  placeholder="Type it once more"
                  invalid={Boolean(fieldErrors.confirm)}
                  describedBy={fieldErrors.confirm ? 'reset-confirm-error' : undefined}
                />
                {fieldErrors.confirm ? (
                  <p id="reset-confirm-error" className="mt-1.5 text-xs text-persimmon-300" role="alert">
                    {fieldErrors.confirm}
                  </p>
                ) : null}
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary w-full">
                {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <KeyRound size={16} strokeWidth={1.75} aria-hidden />}
                {busy ? 'Saving password…' : 'Save new password'}
              </button>
              <p className="text-xs leading-relaxed text-bone-500">
                Resetting here changes the password for <span className="font-medium text-bone-300">{user.email}</span>. If you didn’t request
                this, close the page and sign in as usual.
              </p>
            </form>
          )}
        </div>
        <p className="mt-5 text-center text-sm text-bone-400">
          <Link href="/login" className="link-quiet rounded-md underline decoration-bone-50/20 underline-offset-4 hover:text-bone-50">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
