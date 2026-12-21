'use client';

import { ArrowUpRight, LoaderCircle, Search, X } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SuggestionItem } from '@/lib/types';
import { cn } from '@/lib/utils';

const RECENT_KEY = 'akari:recent-searches';
const QUICK_QUERIES = ['Frieren', 'Sintel', 'Cowboy Bebop', 'Sprite Fright'];

function readRecent(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function resultHref(item: Pick<SuggestionItem, 'kind' | 'id'>): string {
  return item.kind === 'anime' ? `/anime/${item.id}` : `/movie/${item.id}`;
}

export function SearchCommand() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setSuggestions([]);
    setError(null);
    setActiveIndex(-1);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (open) {
          close();
        } else {
          setRecent(readRecent());
          setOpen(true);
        }
      }
      if (event.key === 'Escape' && open) close();
    }
    function onOpenRequest() {
      setRecent(readRecent());
      setOpen(true);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('akari:open-search', onOpenRequest);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('akari:open-search', onOpenRequest);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const cleaned = query.trim();
    if (cleaned.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/suggest?q=${encodeURIComponent(cleaned)}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Search suggestions are unavailable.');
        const data = (await response.json()) as { items: SuggestionItem[] };
        setSuggestions(data.items ?? []);
        setActiveIndex((data.items ?? []).length ? 0 : -1);
      } catch (requestError) {
        if ((requestError as Error).name === 'AbortError') return;
        setSuggestions([]);
        setError('Suggestions could not be loaded. Press Enter to see all results.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const remember = useCallback((value: string) => {
    const cleaned = value.trim();
    if (!cleaned) return;
    const next = [cleaned, ...readRecent().filter((item) => item.toLowerCase() !== cleaned.toLowerCase())].slice(0, 5);
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Recent searches are a convenience, not a requirement.
    }
    setRecent(next);
  }, []);

  const goToSearch = useCallback(
    (value: string) => {
      const cleaned = value.trim();
      if (!cleaned) return;
      remember(cleaned);
      close();
      router.push(`/search?q=${encodeURIComponent(cleaned)}`);
    },
    [close, remember, router],
  );

  const openSuggestion = useCallback(
    (item: SuggestionItem) => {
      remember(query);
      close();
      router.push(resultHref(item));
    },
    [close, query, remember, router],
  );

  const rows = useMemo(() => suggestions.length + (query.trim().length >= 2 ? 1 : 0), [query, suggestions.length]);

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (rows ? (index + 1) % rows : -1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (rows ? (index - 1 + rows) % rows : -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeIndex >= 0 && activeIndex < suggestions.length) openSuggestion(suggestions[activeIndex]);
      else goToSearch(query);
    }
  }

  function onDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])'),
    ).filter((element) => element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      <button
        type="button"
        className="hidden h-10 items-center gap-2 rounded-lg border border-bone-50/10 bg-bone-50/[0.04] px-3 text-sm text-bone-300 transition-colors hover:border-bone-50/20 hover:text-bone-50 lg:flex"
        onClick={() => {
          setRecent(readRecent());
          setOpen(true);
        }}
        aria-label="Quick search. Press Command K"
      >
        <Search size={16} strokeWidth={1.5} aria-hidden />
        <span className="mr-6">Search</span>
        <kbd className="rounded border border-bone-50/10 bg-ink-900 px-1.5 py-0.5 font-sans text-[11px] text-bone-400">⌘K</kbd>
      </button>
      <button
        type="button"
        className="icon-button lg:hidden"
        aria-label="Search"
        onClick={() => {
          setRecent(readRecent());
          setOpen(true);
        }}
      >
        <Search size={19} strokeWidth={1.5} aria-hidden />
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 px-4 pt-[10vh] sm:pt-[14vh]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Search AKARI"
            className="w-full max-w-2xl animate-sheet-in overflow-hidden rounded-2xl border border-bone-50/[0.12] bg-ink-900 shadow-[0_32px_80px_rgba(0,0,0,0.55)]"
            onKeyDown={onDialogKeyDown}
          >
            <div className="flex items-center gap-3 border-b border-bone-50/10 px-4 sm:px-5">
              <Search size={19} strokeWidth={1.5} className="shrink-0 text-bone-400" aria-hidden />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKeyDown}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls="search-command-results"
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `search-option-${activeIndex}` : undefined}
                placeholder="Search anime and films"
                className="h-14 w-full bg-transparent text-base text-bone-50 outline-none placeholder:text-bone-400/80"
                autoComplete="off"
                spellCheck={false}
              />
              {loading ? <LoaderCircle size={17} className="animate-spin text-bone-400" aria-label="Loading suggestions" /> : null}
              <button type="button" className="icon-button -mr-2 h-9 w-9 shrink-0" onClick={close} aria-label="Close search">
                <X size={18} strokeWidth={1.5} aria-hidden />
              </button>
            </div>

            <div id="search-command-results" role="listbox" aria-label="Search suggestions" className="max-h-[58vh] overflow-y-auto p-2">
              {query.trim().length < 2 ? (
                <div className="p-3 sm:p-4">
                  {recent.length > 0 ? (
                    <div className="mb-5">
                      <p className="mb-2 px-1 text-xs font-medium text-bone-400">Recent searches</p>
                      <div className="flex flex-wrap gap-2">
                        {recent.map((item) => (
                          <button key={item} type="button" className="chip" onClick={() => goToSearch(item)}>
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <p className="mb-2 px-1 text-xs font-medium text-bone-400">Try searching for</p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_QUERIES.map((item) => (
                      <button key={item} type="button" className="chip" onClick={() => setQuery(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                  <p className="mt-5 px-1 text-sm leading-relaxed text-bone-400">
                    Search across the anime catalog, open-license films, and Cinemeta.
                  </p>
                </div>
              ) : (
                <>
                  {error ? <p className="px-3 py-4 text-sm text-persimmon-300">{error}</p> : null}
                  {!loading && !error && suggestions.length === 0 ? (
                    <p className="px-3 py-5 text-sm text-bone-400">
                      No instant matches for “{query.trim()}”. Press Enter to search the full catalog.
                    </p>
                  ) : null}
                  {suggestions.map((item, index) => (
                    <button
                      key={`${item.kind}:${item.id}`}
                      id={`search-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={activeIndex === index}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
                        activeIndex === index ? 'bg-bone-50/[0.07]' : 'hover:bg-bone-50/[0.04]',
                      )}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => openSuggestion(item)}
                    >
                      <span className="relative block h-14 w-10 shrink-0 overflow-hidden rounded-md bg-ink-800">
                        {item.poster ? (
                          <Image src={item.poster} alt="" fill sizes="40px" className="object-cover" />
                        ) : (
                          <span className="flex h-full items-center justify-center font-display text-lg text-bone-500">
                            {item.title.slice(0, 1)}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-bone-50">{item.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-bone-400">
                          {item.kind === 'anime' ? 'Anime' : 'Film'}
                          {item.format ? ` · ${item.format}` : ''}
                          {item.year ? ` · ${item.year}` : ''}
                        </span>
                      </span>
                      <ArrowUpRight size={16} strokeWidth={1.5} className="shrink-0 text-bone-400" aria-hidden />
                    </button>
                  ))}
                  <button
                    id={`search-option-${suggestions.length}`}
                    type="button"
                    role="option"
                    aria-selected={activeIndex === suggestions.length}
                    className={cn(
                      'mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-colors',
                      activeIndex === suggestions.length ? 'bg-bone-50/[0.07]' : 'hover:bg-bone-50/[0.04]',
                    )}
                    onMouseEnter={() => setActiveIndex(suggestions.length)}
                    onClick={() => goToSearch(query)}
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-bone-50/10 text-bone-300">
                      <Search size={16} strokeWidth={1.5} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-bone-50">See all results for “{query.trim()}”</span>
                      <span className="mt-0.5 block text-xs text-bone-400">Filter by type, genre, and year</span>
                    </span>
                    <kbd className="rounded border border-bone-50/10 px-1.5 py-0.5 text-[11px] text-bone-400">Enter</kbd>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
