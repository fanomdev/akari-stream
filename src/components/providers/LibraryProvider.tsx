'use client';

import type { User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { ContentKind, HistoryEntry, ProgressEntry, WatchlistEntry } from '@/lib/types';
import { contentKey, parseProgressKey, progressKey } from '@/lib/utils';

const STORAGE_KEY = 'akari:library:v1';

interface LocalLibrary {
  watchlist: WatchlistEntry[];
  history: HistoryEntry[];
  progress: Record<string, ProgressEntry>;
}

interface ProgressInput {
  kind: ContentKind;
  id: string;
  title: string;
  poster?: string | null;
  episode?: number;
  sourceId?: string;
  sourceLabel?: string;
  position: number;
  duration: number;
}

interface LibraryContextValue {
  configured: boolean;
  authReady: boolean;
  user: User | null;
  watchlist: WatchlistEntry[];
  history: HistoryEntry[];
  progress: Record<string, ProgressEntry>;
  syncError: string | null;
  isInWatchlist: (kind: ContentKind, id: string) => boolean;
  addToWatchlist: (item: Omit<WatchlistEntry, 'key' | 'addedAt'>) => void;
  removeFromWatchlist: (kind: ContentKind, id: string) => void;
  toggleWatchlist: (item: Omit<WatchlistEntry, 'key' | 'addedAt'>) => void;
  saveProgress: (input: ProgressInput) => void;
  getProgress: (kind: ContentKind, id: string, episode?: number, sourceId?: string) => ProgressEntry | null;
  clearProgress: (kind: ContentKind, id: string, episode?: number, sourceId?: string) => void;
  forgetPlayback: (kind: ContentKind, id: string, episode?: number, sourceId?: string) => Promise<boolean>;
  clearWatchlist: () => Promise<boolean>;
  clearHistory: () => Promise<boolean>;
  clearLibrary: () => Promise<boolean>;
  refreshLibrary: () => Promise<void>;
  signOut: () => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

const EMPTY_LIBRARY: LocalLibrary = { watchlist: [], history: [], progress: {} };

function readLocal(): LocalLibrary {
  if (typeof window === 'undefined') return EMPTY_LIBRARY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_LIBRARY;
    const parsed = JSON.parse(raw) as Partial<LocalLibrary>;
    return {
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
    };
  } catch {
    return EMPTY_LIBRARY;
  }
}

function writeLocal(library: LocalLibrary): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
  } catch {
    // Storage can be unavailable in private browsing; the in-memory state still works.
  }
}

function progressKeyFromParts(kind: ContentKind, id: string, episode = 1, sourceId = 'default'): string {
  return progressKey({ kind, id }, episode, sourceId);
}

function newer(a: string | undefined, b: string | undefined): boolean {
  const left = a ? Date.parse(a) : 0;
  const right = b ? Date.parse(b) : 0;
  return (Number.isFinite(left) ? left : 0) >= (Number.isFinite(right) ? right : 0);
}

interface RemoteLibrary {
  watchlist: WatchlistEntry[];
  history: HistoryEntry[];
  progress: Record<string, ProgressEntry>;
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>({});
  const [syncError, setSyncError] = useState<string | null>(null);
  const stateRef = useRef({ watchlist, history, progress, user });
  stateRef.current = { watchlist, history, progress, user };

  const fetchRemote = useCallback(async (): Promise<RemoteLibrary | null> => {
    if (!configured || !stateRef.current.user) return null;
    const supabase = getSupabase();
    const [watchRows, historyRows, progressRows] = await Promise.all([
      supabase.from('watchlists').select('*').order('added_at', { ascending: false }),
      supabase.from('watch_history').select('*').order('updated_at', { ascending: false }).limit(100),
      supabase.from('playback_progress').select('*').order('updated_at', { ascending: false }).limit(300),
    ]);
    if (watchRows.error || historyRows.error || progressRows.error) return null;

    const watchlist: WatchlistEntry[] = (watchRows.data ?? []).map((row) => ({
      key: contentKey(row.kind as ContentKind, row.content_id as string),
      id: row.content_id as string,
      kind: row.kind as ContentKind,
      title: row.title as string,
      poster: (row.poster as string | null) ?? null,
      year: (row.year as number | null) ?? null,
      score: (row.score as number | null) ?? null,
      format: (row.format as string | null) ?? null,
      genres: (row.genres as string[] | null) ?? [],
      addedAt: row.added_at as string,
    }));

    const history: HistoryEntry[] = (historyRows.data ?? []).map((row) => ({
      key: progressKey(
        { kind: row.kind as ContentKind, id: row.content_id as string },
        (row.episode as number | null) ?? 1,
        (row.source_id as string | null) ?? 'default',
      ),
      id: row.content_id as string,
      kind: row.kind as ContentKind,
      title: row.title as string,
      poster: (row.poster as string | null) ?? null,
      episode: (row.episode as number | null) ?? 1,
      sourceId: (row.source_id as string | null) ?? 'default',
      sourceLabel: (row.source_label as string | null) ?? undefined,
      position: Number(row.position_seconds ?? 0),
      duration: Number(row.duration_seconds ?? 0),
      completed: Boolean(row.completed),
      updatedAt: row.updated_at as string,
    }));

    const progress: Record<string, ProgressEntry> = {};
    for (const row of progressRows.data ?? []) {
      const key = progressKey(
        { kind: row.kind as ContentKind, id: row.content_id as string },
        (row.episode as number | null) ?? 1,
        (row.source_id as string | null) ?? 'default',
      );
      progress[key] = {
        position: Number(row.position_seconds ?? 0),
        duration: Number(row.duration_seconds ?? 0),
        completed: Boolean(row.completed),
        updatedAt: row.updated_at as string,
      };
    }

    return { watchlist, history, progress };
  }, [configured]);

  const refreshRemote = useCallback(async () => {
    if (!configured || !stateRef.current.user) return;
    const remote = await fetchRemote();
    if (!remote) {
      setSyncError('Your library could not be loaded from Supabase. Check the database migrations and RLS policies.');
      return;
    }
    setWatchlist(remote.watchlist);
    setHistory(remote.history);
    setProgress(remote.progress);
    setSyncError(null);
  }, [configured, fetchRemote]);

  useEffect(() => {
    let active = true;
    if (!configured) {
      const local = readLocal();
      setWatchlist(local.watchlist);
      setHistory(local.history);
      setProgress(local.progress);
      setAuthReady(true);
      return;
    }

    const supabase = getSupabase();

    async function adoptSession(nextUser: User | null) {
      if (!active) return;
      stateRef.current.user = nextUser;
      setUser(nextUser);
      if (!nextUser) {
        const local = readLocal();
        setWatchlist(local.watchlist);
        setHistory(local.history);
        setProgress(local.progress);
        setSyncError(null);
        if (active) setAuthReady(true);
        return;
      }

      const local = readLocal();
      const remote = await fetchRemote();
      if (!active) return;

      if (!remote) {
        // Never upload or clear guest data when the account library could not be read first.
        setWatchlist(local.watchlist);
        setHistory(local.history);
        setProgress(local.progress);
        setSyncError('Your account library could not be loaded yet. Guest activity is still saved on this device and nothing was removed.');
        setAuthReady(true);
        return;
      }

      const remoteWatchKeys = new Set(remote.watchlist.map((entry) => entry.key));
      const mergedWatchMap = new Map(remote.watchlist.map((entry) => [entry.key, entry]));
      const watchToUpload: WatchlistEntry[] = [];
      for (const entry of local.watchlist) {
        if (remoteWatchKeys.has(entry.key)) continue;
        mergedWatchMap.set(entry.key, entry);
        watchToUpload.push(entry);
      }

      const mergedHistoryMap = new Map(remote.history.map((entry) => [entry.key, entry]));
      const historyToUpload: HistoryEntry[] = [];
      for (const entry of local.history) {
        const existing = mergedHistoryMap.get(entry.key);
        if (!existing || (!newer(existing.updatedAt, entry.updatedAt) && entry.updatedAt !== existing.updatedAt)) {
          mergedHistoryMap.set(entry.key, entry);
          historyToUpload.push(entry);
        }
      }

      const mergedProgress: Record<string, ProgressEntry> = { ...remote.progress };
      const progressToUpload: Array<{ key: string; entry: ProgressEntry }> = [];
      for (const [key, entry] of Object.entries(local.progress)) {
        const existing = mergedProgress[key];
        if (!existing || (!newer(existing.updatedAt, entry.updatedAt) && entry.updatedAt !== existing.updatedAt)) {
          mergedProgress[key] = entry;
          progressToUpload.push({ key, entry });
        }
      }
      // Keep the same bounded size as local state.
      const progressKeys = Object.keys(mergedProgress);
      if (progressKeys.length > 300) {
        progressKeys
          .sort((a, b) => (mergedProgress[a].updatedAt < mergedProgress[b].updatedAt ? -1 : 1))
          .slice(0, progressKeys.length - 300)
          .forEach((oldKey) => delete mergedProgress[oldKey]);
      }

      let failed = false;

      if (watchToUpload.length) {
        const { error } = await supabase.from('watchlists').upsert(
          watchToUpload.map((entry) => ({
            user_id: nextUser.id,
            content_id: entry.id,
            kind: entry.kind,
            title: entry.title,
            poster: entry.poster ?? null,
            year: entry.year ?? null,
            score: entry.score ?? null,
            format: entry.format ?? null,
            genres: entry.genres ?? [],
            added_at: entry.addedAt,
          })),
          { onConflict: 'user_id,content_id' },
        );
        if (error) failed = true;
      }

      if (historyToUpload.length) {
        const { error } = await supabase.from('watch_history').upsert(
          historyToUpload.map((entry) => ({
            user_id: nextUser.id,
            content_id: entry.id,
            kind: entry.kind,
            title: entry.title,
            poster: entry.poster ?? null,
            episode: entry.episode ?? 1,
            source_id: entry.sourceId ?? 'default',
            source_label: entry.sourceLabel ?? null,
            position_seconds: Math.round(entry.position),
            duration_seconds: Math.round(entry.duration),
            completed: entry.completed,
            updated_at: entry.updatedAt,
          })),
          { onConflict: 'user_id,content_id,episode,source_id' },
        );
        if (error) failed = true;
      }

      const progressRows = progressToUpload.flatMap(({ key, entry }) => {
        const parsed = parseProgressKey(key);
        if (!parsed) return [];
        return [
          {
            user_id: nextUser.id,
            content_id: parsed.id,
            kind: parsed.kind,
            episode: parsed.episode,
            source_id: parsed.sourceId,
            position_seconds: Math.round(entry.position),
            duration_seconds: Math.round(entry.duration),
            completed: entry.completed,
            updated_at: entry.updatedAt,
          },
        ];
      });
      if (progressRows.length) {
        const { error } = await supabase.from('playback_progress').upsert(progressRows, {
          onConflict: 'user_id,content_id,episode,source_id',
        });
        if (error) failed = true;
      }

      setWatchlist(
        Array.from(mergedWatchMap.values()).sort((a, b) => (a.addedAt < b.addedAt ? 1 : -1)),
      );
      setHistory(
        Array.from(mergedHistoryMap.values())
          .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
          .slice(0, 100),
      );
      setProgress(mergedProgress);

      if (failed) {
        // Keep the local copy so the next sign-in can retry the upload.
        setSyncError('Some guest activity could not be uploaded to your account. It is still saved on this device and will not be removed.');
      } else {
        writeLocal(EMPTY_LIBRARY);
        setSyncError(null);
      }
      if (active) setAuthReady(true);
    }

    supabase.auth
      .getSession()
      .then(({ data }) => adoptSession(data.session?.user ?? null))
      .catch(() => {
        if (active) {
          const local = readLocal();
          setWatchlist(local.watchlist);
          setHistory(local.history);
          setProgress(local.progress);
          setSyncError('Your session could not be restored. Guest activity is still available on this device.');
          setAuthReady(true);
        }
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      // Defer so the auth callback releases its lock before we query library tables.
      window.setTimeout(() => {
        if (active) void adoptSession(session?.user ?? null);
      }, 0);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured, fetchRemote]);

  // Guest activity is always kept on-device. Signed-in activity lives in Postgres.
  useEffect(() => {
    if (!authReady || user) return;
    writeLocal({ watchlist, history, progress });
  }, [authReady, user, watchlist, history, progress]);

  const addToWatchlist = useCallback(
    (item: Omit<WatchlistEntry, 'key' | 'addedAt'>) => {
      const key = contentKey(item.kind, item.id);
      const entry: WatchlistEntry = { ...item, key, addedAt: new Date().toISOString() };
      setWatchlist((previous) => [entry, ...previous.filter((candidate) => candidate.key !== key)]);
      const currentUser = stateRef.current.user;
      if (configured && currentUser) {
        void getSupabase()
          .from('watchlists')
          .upsert(
            {
              user_id: currentUser.id,
              content_id: entry.id,
              kind: entry.kind,
              title: entry.title,
              poster: entry.poster ?? null,
              year: entry.year ?? null,
              score: entry.score ?? null,
              format: entry.format ?? null,
              genres: entry.genres ?? [],
              added_at: entry.addedAt,
            },
            { onConflict: 'user_id,content_id' },
          )
          .then(({ error }) => {
            if (error) setSyncError('That watchlist change could not be synced. It remains saved in this tab.');
          });
      }
    },
    [configured],
  );

  const removeFromWatchlist = useCallback(
    (kind: ContentKind, id: string) => {
      const key = contentKey(kind, id);
      setWatchlist((previous) => previous.filter((entry) => entry.key !== key));
      const currentUser = stateRef.current.user;
      if (configured && currentUser) {
        void getSupabase()
          .from('watchlists')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('content_id', id)
          .then(({ error }) => {
            if (error) setSyncError('That watchlist change could not be synced.');
          });
      }
    },
    [configured],
  );

  const toggleWatchlist = useCallback(
    (item: Omit<WatchlistEntry, 'key' | 'addedAt'>) => {
      const key = contentKey(item.kind, item.id);
      if (stateRef.current.watchlist.some((entry) => entry.key === key)) {
        removeFromWatchlist(item.kind, item.id);
      } else {
        addToWatchlist(item);
      }
    },
    [addToWatchlist, removeFromWatchlist],
  );

  const saveProgress = useCallback(
    (input: ProgressInput) => {
      const episode = input.episode ?? 1;
      const sourceId = input.sourceId ?? 'default';
      const key = progressKeyFromParts(input.kind, input.id, episode, sourceId);
      const now = new Date().toISOString();
      const completed = input.duration > 0 && input.position / input.duration >= 0.95;
      const entry: ProgressEntry = {
        position: Math.max(0, Math.round(input.position)),
        duration: Math.max(0, Math.round(input.duration)),
        completed,
        updatedAt: now,
      };
      setProgress((previous) => {
        const next = { ...previous, [key]: entry };
        const keys = Object.keys(next);
        if (keys.length > 300) {
          keys
            .sort((a, b) => (next[a].updatedAt < next[b].updatedAt ? -1 : 1))
            .slice(0, keys.length - 300)
            .forEach((oldKey) => delete next[oldKey]);
        }
        return next;
      });
      setHistory((previous) => {
        const historyEntry: HistoryEntry = {
          key,
          id: input.id,
          kind: input.kind,
          title: input.title,
          poster: input.poster ?? null,
          episode,
          sourceId,
          sourceLabel: input.sourceLabel,
          position: entry.position,
          duration: entry.duration,
          completed,
          updatedAt: now,
        };
        return [historyEntry, ...previous.filter((candidate) => candidate.key !== key)].slice(0, 60);
      });

      const currentUser = stateRef.current.user;
      if (configured && currentUser) {
        const supabase = getSupabase();
        void supabase
          .from('playback_progress')
          .upsert(
            {
              user_id: currentUser.id,
              content_id: input.id,
              kind: input.kind,
              episode,
              source_id: sourceId,
              position_seconds: entry.position,
              duration_seconds: entry.duration,
              completed,
              updated_at: now,
            },
            { onConflict: 'user_id,content_id,episode,source_id' },
          )
          .then(({ error }) => {
            if (error) setSyncError('Playback progress could not be synced to your account.');
          });
        void supabase
          .from('watch_history')
          .upsert(
            {
              user_id: currentUser.id,
              content_id: input.id,
              kind: input.kind,
              title: input.title,
              poster: input.poster ?? null,
              episode,
              source_id: sourceId,
              source_label: input.sourceLabel ?? null,
              position_seconds: entry.position,
              duration_seconds: entry.duration,
              completed,
              updated_at: now,
            },
            { onConflict: 'user_id,content_id,episode,source_id' },
          )
          .then(({ error }) => {
            if (error) setSyncError('Viewing history could not be synced to your account.');
          });
      }
    },
    [configured],
  );

  const getProgress = useCallback(
    (kind: ContentKind, id: string, episode = 1, sourceId = 'default') => {
      const direct = progress[progressKeyFromParts(kind, id, episode, sourceId)];
      if (direct) return direct;
      if (sourceId === 'default') return null;
      const fallbackKey = Object.keys(progress).find((key) => key.startsWith(`${kind}:${encodeURIComponent(id)}:e${episode}:`));
      return fallbackKey ? progress[fallbackKey] : null;
    },
    [progress],
  );

  const clearProgress = useCallback(
    (kind: ContentKind, id: string, episode = 1, sourceId = 'default') => {
      const key = progressKeyFromParts(kind, id, episode, sourceId);
      setProgress((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
      const currentUser = stateRef.current.user;
      if (configured && currentUser) {
        void getSupabase()
          .from('playback_progress')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('content_id', id)
          .eq('episode', episode)
          .eq('source_id', sourceId);
      }
    },
    [configured],
  );

  const forgetPlayback = useCallback(
    async (kind: ContentKind, id: string, episode = 1, sourceId = 'default'): Promise<boolean> => {
      const key = progressKeyFromParts(kind, id, episode, sourceId);
      const currentUser = stateRef.current.user;
      if (configured && currentUser) {
        const supabase = getSupabase();
        const [historyResult, progressResult] = await Promise.all([
          supabase
            .from('watch_history')
            .delete()
            .eq('user_id', currentUser.id)
            .eq('content_id', id)
            .eq('episode', episode)
            .eq('source_id', sourceId),
          supabase
            .from('playback_progress')
            .delete()
            .eq('user_id', currentUser.id)
            .eq('content_id', id)
            .eq('episode', episode)
            .eq('source_id', sourceId),
        ]);
        if (historyResult.error || progressResult.error) {
          setSyncError('That viewing entry could not be removed from your account. Nothing was changed here — try again in a moment.');
          return false;
        }
      }
      setHistory((previous) => previous.filter((entry) => entry.key !== key));
      setProgress((previous) => {
        if (!(key in previous)) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      });
      setSyncError(null);
      return true;
    },
    [configured],
  );

  const clearWatchlist = useCallback(async (): Promise<boolean> => {
    const currentUser = stateRef.current.user;
    if (configured && currentUser) {
      const { error } = await getSupabase().from('watchlists').delete().eq('user_id', currentUser.id);
      if (error) {
        setSyncError('Your watchlist could not be cleared from your account. Nothing was changed — try again in a moment.');
        return false;
      }
    }
    setWatchlist([]);
    setSyncError(null);
    return true;
  }, [configured]);

  const clearHistory = useCallback(async (): Promise<boolean> => {
    const currentUser = stateRef.current.user;
    if (configured && currentUser) {
      const supabase = getSupabase();
      const [historyResult, progressResult] = await Promise.all([
        supabase.from('watch_history').delete().eq('user_id', currentUser.id),
        supabase.from('playback_progress').delete().eq('user_id', currentUser.id),
      ]);
      if (historyResult.error || progressResult.error) {
        setSyncError('Viewing history could not be cleared from your account. Nothing was changed — try again in a moment.');
        return false;
      }
    }
    setHistory([]);
    setProgress({});
    setSyncError(null);
    return true;
  }, [configured]);

  const clearLibrary = useCallback(async (): Promise<boolean> => {
    const currentUser = stateRef.current.user;
    if (configured && currentUser) {
      const supabase = getSupabase();
      const [watchResult, historyResult, progressResult] = await Promise.all([
        supabase.from('watchlists').delete().eq('user_id', currentUser.id),
        supabase.from('watch_history').delete().eq('user_id', currentUser.id),
        supabase.from('playback_progress').delete().eq('user_id', currentUser.id),
      ]);
      if (watchResult.error || historyResult.error || progressResult.error) {
        setSyncError('Your library could not be cleared from your account. Nothing was changed — try again in a moment.');
        return false;
      }
    }
    setWatchlist([]);
    setHistory([]);
    setProgress({});
    setSyncError(null);
    return true;
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    await getSupabase().auth.signOut();
  }, [configured]);

  const value = useMemo<LibraryContextValue>(
    () => ({
      configured,
      authReady,
      user,
      watchlist,
      history,
      progress,
      syncError,
      isInWatchlist: (kind, id) => watchlist.some((entry) => entry.kind === kind && entry.id === id),
      addToWatchlist,
      removeFromWatchlist,
      toggleWatchlist,
      saveProgress,
      getProgress,
      clearProgress,
      forgetPlayback,
      clearWatchlist,
      clearHistory,
      clearLibrary,
      refreshLibrary: refreshRemote,
      signOut,
    }),
    [
      configured,
      authReady,
      user,
      watchlist,
      history,
      progress,
      syncError,
      addToWatchlist,
      removeFromWatchlist,
      toggleWatchlist,
      saveProgress,
      getProgress,
      clearProgress,
      forgetPlayback,
      clearWatchlist,
      clearHistory,
      clearLibrary,
      refreshRemote,
      signOut,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) throw new Error('useLibrary must be used inside LibraryProvider');
  return context;
}
