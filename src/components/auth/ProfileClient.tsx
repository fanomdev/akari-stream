'use client';

import {
  Bookmark,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  KeyRound,
  LibraryBig,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import Link from '@/components/navigation/AppLink';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { InlineNotice } from '@/components/content/States';
import { useLibrary } from '@/components/providers/LibraryProvider';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { authErrorMessage } from '@/lib/auth-errors';
import { getSupabase } from '@/lib/supabase';
import { formatDate } from '@/lib/utils';

function getDisplayName(metadataName: unknown, email?: string | null): string {
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim();
  if (email) return email.split('@')[0];
  return 'AKARI viewer';
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-bone-100">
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

function StatCard({
  label,
  value,
  icon,
  href,
  hint,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  href?: string;
  hint?: string;
}) {
  const inner = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-bone-50/10 bg-ink-800 text-bone-300">{icon}</span>
      <span className="ml-auto text-[30px] font-semibold leading-none tabular-nums text-bone-50">{value}</span>
      <span className="col-span-2 mt-auto text-[13px] font-medium text-bone-200">{label}</span>
      {hint ? <span className="col-span-2 -mt-1.5 text-xs text-bone-500">{hint}</span> : null}
    </>
  );
  const classes = 'flex min-h-[116px] flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-bone-50/[0.08] bg-ink-900 p-4';
  if (href) {
    return (
      <Link href={href} className={`${classes} transition-colors hover:border-bone-50/20 hover:bg-ink-850`}>
        {inner}
      </Link>
    );
  }
  return <div className={classes}>{inner}</div>;
}

export function ProfileClient() {
  const router = useRouter();
  const {
    configured,
    authReady,
    user,
    watchlist,
    history,
    syncError,
    refreshLibrary,
    clearLibrary,
    signOut,
  } = useLibrary();

  const [name, setName] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [libraryMessage, setLibraryMessage] = useState<string | null>(null);

  const metadataName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '';
  const displayName = getDisplayName(user?.user_metadata?.display_name, user?.email);
  const initial = displayName.slice(0, 1).toUpperCase() || 'A';

  useEffect(() => {
    setName(metadataName);
  }, [metadataName]);

  useEffect(() => {
    if (configured && authReady && !user) {
      router.replace('/login?next=/profile');
    }
  }, [authReady, configured, router, user]);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
      router.replace('/');
      router.refresh();
    } catch (caught) {
      setSignOutError(authErrorMessage((caught as Error).message));
      setSigningOut(false);
    }
  }

  async function handleNameSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameError(null);
    setNameMessage(null);
    const trimmed = name.trim().slice(0, 60);
    if (trimmed.length === 1) {
      setNameError('Use at least 2 characters, or leave it blank to use your email name.');
      return;
    }
    setNameBusy(true);
    try {
      const { error } = await getSupabase().auth.updateUser({ data: { display_name: trimmed } });
      if (error) {
        setNameError(authErrorMessage(error.message));
        return;
      }
      setPasswordMessage(null);
      setNameMessage(trimmed ? 'Display name saved.' : 'Display name cleared — we’ll use your email name instead.');
    } catch (caught) {
      setNameError(authErrorMessage((caught as Error).message));
    } finally {
      setNameBusy(false);
    }
  }

  async function handlePasswordSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    const errors: { password?: string; confirm?: string } = {};
    if (password.length < 8) errors.password = 'Use at least 8 characters.';
    else if (password.length > 72) errors.password = 'Use 72 characters or fewer.';
    if (confirm !== password) errors.confirm = 'The passwords do not match.';
    setPasswordFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setPasswordBusy(true);
    try {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) {
        setPasswordError(authErrorMessage(error.message));
        return;
      }
      setPassword('');
      setConfirm('');
      setPasswordMessage('Password updated. Use it the next time you sign in on another device.');
    } catch (caught) {
      setPasswordError(authErrorMessage((caught as Error).message));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setRefreshNote(null);
    try {
      await refreshLibrary();
      setRefreshNote('Latest account library loaded.');
    } catch {
      setRefreshNote('Refresh failed. Check your connection and try again.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleClearLibrary(): Promise<boolean> {
    setLibraryMessage(null);
    const ok = await clearLibrary();
    if (ok) setLibraryMessage('Your watchlist, viewing history and playback progress were cleared.');
    return ok;
  }

  const inProgress = history.filter((entry) => !entry.completed && entry.position > 0).length;
  const completed = history.filter((entry) => entry.completed).length;

  return (
    <div className="shell pb-6 pt-8 sm:pt-12">
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Your account</p>
          <h1 className="display-title mt-2 text-[48px] leading-[0.9] text-bone-50 sm:text-[64px]">Your corner of the dark.</h1>
          <p className="mt-4 max-w-2xl text-pretty text-[15px] leading-relaxed text-bone-300">
            Account details, playback privacy and the library that follows you between devices.
          </p>
        </div>
        {configured && user ? (
          <button type="button" onClick={() => void handleSignOut()} disabled={signingOut} className="btn btn-secondary self-start sm:self-auto">
            {signingOut ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <LogOut size={16} strokeWidth={1.5} aria-hidden />}
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        ) : null}
      </header>

      {!configured ? (
        <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
          <section className="panel p-6 sm:p-8">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-persimmon-300">
              <UserRound size={21} strokeWidth={1.5} aria-hidden />
            </span>
            <h2 className="display-title mt-5 text-[34px] leading-none text-bone-50">Guest mode is on.</h2>
            <p className="mt-3 max-w-xl text-pretty text-sm leading-relaxed text-bone-400">
              This deployment doesn’t have a Supabase project connected yet, so accounts are unavailable. Everything else works: your watchlist,
              viewing history and playback progress are kept privately in this browser and never leave this device.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href="/watchlist" className="btn btn-primary">
                Open your library
              </Link>
              <Link href="/movies" className="btn btn-secondary">
                Browse open films
              </Link>
            </div>
          </section>
          <aside className="panel p-6">
            <p className="eyebrow">For the site owner</p>
            <h2 className="mt-2 text-lg font-semibold text-bone-50">Connect accounts when you’re ready</h2>
            <ol className="mt-4 space-y-3 text-[13px] leading-relaxed text-bone-400">
              <li>1. Add the Supabase URL and anon key to your environment variables.</li>
              <li>2. Run the SQL migrations in <code className="rounded bg-ink-950 px-1.5 py-0.5 text-bone-200">supabase/migrations</code>.</li>
              <li>3. Add <code className="rounded bg-ink-950 px-1.5 py-0.5 text-bone-200">/auth/callback</code> and <code className="rounded bg-ink-950 px-1.5 py-0.5 text-bone-200">/reset-password</code> to Supabase redirect URLs.</li>
              <li>4. Redeploy. Guest data merges into the account the first time someone signs in.</li>
            </ol>
          </aside>
        </div>
      ) : !authReady ? (
        <div className="panel flex min-h-[320px] items-center justify-center p-8" role="status" aria-live="polite">
          <div className="flex items-center gap-3 text-sm text-bone-400">
            <LoaderCircle size={19} className="animate-spin text-persimmon-300" aria-hidden />
            Checking your session…
          </div>
        </div>
      ) : !user ? (
        <div className="panel flex min-h-[320px] items-center justify-center p-8" role="status" aria-live="polite">
          <div className="flex items-center gap-3 text-sm text-bone-400">
            <LoaderCircle size={19} className="animate-spin text-persimmon-300" aria-hidden />
            Taking you to sign in…
          </div>
        </div>
      ) : (
        <>
          <div className="mb-5 space-y-3">
            {signOutError ? <InlineNotice tone="warning">{signOutError}</InlineNotice> : null}
            {syncError ? (
              <InlineNotice tone="warning">
                {syncError}{' '}
                <Link href="/watchlist" className="font-semibold text-bone-50 underline decoration-bone-50/30 underline-offset-4">
                  Open your library
                </Link>
              </InlineNotice>
            ) : null}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] lg:items-start">
            <div className="space-y-5">
              <section className="panel overflow-hidden">
                <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-7">
                  <span
                    className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-persimmon-300 to-persimmon-600 text-[34px] font-semibold text-ink-950"
                    aria-hidden
                  >
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-[26px] font-semibold leading-tight text-bone-50">{displayName}</h2>
                      {user.email_confirmed_at ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-moss-400/25 bg-moss-400/[0.07] px-2.5 py-1 text-[11px] font-medium text-moss-300">
                          <ShieldCheck size={12} strokeWidth={1.75} aria-hidden />
                          Email confirmed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-persimmon-400/25 bg-persimmon-400/[0.07] px-2.5 py-1 text-[11px] font-medium text-persimmon-300">
                          Email not confirmed
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 truncate text-sm text-bone-300">{user.email}</p>
                    {formatDate(user.created_at) ? (
                      <p className="mt-1 text-xs text-bone-500">With AKARI since {formatDate(user.created_at)}</p>
                    ) : null}
                  </div>
                </div>

                <div className="border-t border-bone-50/[0.07] p-6 sm:p-7">
                  <form onSubmit={handleNameSave} noValidate className="space-y-3">
                    <div>
                      <label htmlFor="profile-name" className="mb-1.5 block text-[13px] font-medium text-bone-100">
                        Display name
                      </label>
                      <input
                        id="profile-name"
                        type="text"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        autoComplete="nickname"
                        placeholder="How should we greet you?"
                        maxLength={60}
                        aria-describedby="profile-name-hint"
                        className="field max-w-md"
                      />
                      <p id="profile-name-hint" className="mt-1.5 text-xs text-bone-500">
                        Shown on this page and used in the greeting on your account. Leave blank to use your email name.
                      </p>
                    </div>
                    {nameError ? <InlineNotice tone="warning">{nameError}</InlineNotice> : null}
                    {nameMessage ? (
                      <p role="status" className="flex items-center gap-2 text-[13px] text-moss-300">
                        <CheckCircle2 size={15} strokeWidth={1.5} aria-hidden />
                        {nameMessage}
                      </p>
                    ) : null}
                    <button type="submit" disabled={nameBusy || name.trim() === metadataName.trim()} className="btn btn-secondary">
                      {nameBusy ? <LoaderCircle size={15} className="animate-spin" aria-hidden /> : null}
                      {nameBusy ? 'Saving…' : 'Save display name'}
                    </button>
                  </form>
                </div>
              </section>

              <section className="panel p-6 sm:p-7">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-bone-50/10 bg-ink-800 text-bone-300">
                    <KeyRound size={18} strokeWidth={1.5} aria-hidden />
                  </span>
                  <div>
                    <h2 className="text-lg font-semibold text-bone-50">Change password</h2>
                    <p className="mt-1 max-w-xl text-pretty text-[13px] leading-relaxed text-bone-400">
                      Choose a new password for <span className="text-bone-200">{user.email}</span>. You’ll stay signed in on this device.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePasswordSave} noValidate className="mt-5 space-y-4">
                  {passwordError ? <InlineNotice tone="warning">{passwordError}</InlineNotice> : null}
                  {passwordMessage ? (
                    <p role="status" className="flex items-start gap-2 text-[13px] leading-relaxed text-moss-300">
                      <CheckCircle2 size={15} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden />
                      {passwordMessage}
                    </p>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <PasswordInput
                        id="profile-new-password"
                        label="New password"
                        value={password}
                        onChange={setPassword}
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        invalid={Boolean(passwordFieldErrors.password)}
                        describedBy={passwordFieldErrors.password ? 'profile-new-password-error' : 'profile-new-password-hint'}
                      />
                      {passwordFieldErrors.password ? (
                        <p id="profile-new-password-error" className="mt-1.5 text-xs text-persimmon-300" role="alert">
                          {passwordFieldErrors.password}
                        </p>
                      ) : (
                        <p id="profile-new-password-hint" className="mt-1.5 text-xs text-bone-500">
                          8–72 characters. A short passphrase works well.
                        </p>
                      )}
                    </div>
                    <div>
                      <PasswordInput
                        id="profile-confirm-password"
                        label="Confirm new password"
                        value={confirm}
                        onChange={setConfirm}
                        autoComplete="new-password"
                        placeholder="Type it once more"
                        invalid={Boolean(passwordFieldErrors.confirm)}
                        describedBy={passwordFieldErrors.confirm ? 'profile-confirm-password-error' : undefined}
                      />
                      {passwordFieldErrors.confirm ? (
                        <p id="profile-confirm-password-error" className="mt-1.5 text-xs text-persimmon-300" role="alert">
                          {passwordFieldErrors.confirm}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <button type="submit" disabled={passwordBusy || !password || !confirm} className="btn btn-primary">
                    {passwordBusy ? <LoaderCircle size={15} className="animate-spin" aria-hidden /> : <KeyRound size={15} strokeWidth={1.5} aria-hidden />}
                    {passwordBusy ? 'Updating password…' : 'Update password'}
                  </button>
                </form>
              </section>
            </div>

            <aside className="space-y-5">
              <section className="panel p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow">At a glance</p>
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    disabled={refreshing}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-bone-300 transition-colors hover:bg-bone-50/[0.06] hover:text-bone-50 disabled:opacity-50"
                  >
                    <RefreshCw size={13} strokeWidth={1.6} className={refreshing ? 'animate-spin' : undefined} aria-hidden />
                    {refreshing ? 'Refreshing…' : 'Refresh'}
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <StatCard label="Watchlist" value={watchlist.length} icon={<Bookmark size={17} strokeWidth={1.5} aria-hidden />} href="/watchlist" />
                  <StatCard label="In progress" value={inProgress} icon={<Clock3 size={17} strokeWidth={1.5} aria-hidden />} href="/watchlist#continue-watching" />
                  <StatCard label="Finished" value={completed} icon={<CheckCircle2 size={17} strokeWidth={1.5} aria-hidden />} href="/watchlist#continue-watching" />
                  <StatCard label="Viewing entries" value={history.length} icon={<LibraryBig size={17} strokeWidth={1.5} aria-hidden />} />
                </div>
                {refreshNote ? (
                  <p role="status" className="mt-3 text-xs leading-relaxed text-bone-400">
                    {refreshNote}
                  </p>
                ) : null}
                {syncError ? (
                  <p className="mt-3 text-xs leading-relaxed text-persimmon-300">Some changes may not be synced yet. Refresh to check your account.</p>
                ) : (
                  <p className="mt-3 flex items-center gap-2 text-xs leading-relaxed text-bone-500">
                    <ShieldCheck size={13} strokeWidth={1.5} className="shrink-0 text-moss-300" aria-hidden />
                    Synced privately to your account through row-level security.
                  </p>
                )}
              </section>

              <section className="panel p-5 sm:p-6">
                <p className="eyebrow">Your library</p>
                <h2 className="mt-2 text-lg font-semibold text-bone-50">Saved for later</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-bone-400">
                  Continue watching, review your saved anime and films, or clear entries from this account.
                </p>
                <Link href="/watchlist" className="btn btn-secondary mt-4 w-full">
                  Open watchlist
                </Link>
              </section>

              <section className="rounded-2xl border border-persimmon-400/20 bg-[#140d0b] p-5 sm:p-6">
                <p className="text-[12px] font-semibold text-persimmon-300">Clear library</p>
                <h2 className="mt-2 text-lg font-semibold text-bone-50">Start with an empty shelf</h2>
                <p className="mt-1.5 text-pretty text-[13px] leading-relaxed text-bone-400">
                  Permanently removes every watchlist entry, viewing history item and saved playback position for this account
                  {configured ? ' (and in this browser). It cannot be undone.' : '. It cannot be undone.'}
                </p>
                {libraryMessage ? (
                  <p role="status" className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-moss-300">
                    <CheckCircle2 size={15} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden />
                    {libraryMessage}
                  </p>
                ) : null}
                <div className="mt-4">
                  <ConfirmButton
                    onConfirm={handleClearLibrary}
                    confirmLabel="Yes, clear everything"
                    disabled={watchlist.length + history.length === 0}
                    className="border border-persimmon-400/25 bg-persimmon-400/[0.07] text-persimmon-300 hover:border-persimmon-400/40 hover:bg-persimmon-400/[0.12] hover:text-persimmon-300"
                  >
                    <Trash2 size={14} strokeWidth={1.5} aria-hidden />
                    Clear library…
                  </ConfirmButton>
                </div>
                {watchlist.length + history.length === 0 ? (
                  <p className="mt-2.5 text-xs text-bone-500">Nothing to clear right now.</p>
                ) : null}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
