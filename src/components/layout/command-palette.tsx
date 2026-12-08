import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  Clapperboard,
  House,
  Keyboard,
  Popcorn,
  Search,
  Settings,
  Sparkles,
  Tv,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { offlineCatalog } from '@/lib/api/offline/catalog';
import { qk } from '@/lib/api/query-keys';
import { searchTitles } from '@/lib/api/tmdb/endpoints';
import { useBackHandler } from '@/lib/hooks/use-back-handler';
import { useSecretStatus } from '@/lib/settings/use-secret-status';
import { useIncludeAdult } from '@/lib/settings/use-include-adult';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import { useUiStore } from '@/lib/stores/ui';
import type { MediaSummary } from '@/lib/types';
import { fuzzyScore } from '@/lib/utils/fuzzy';
import { paletteShortcutLabel } from '@/lib/utils/platform';

interface Action {
  id: string;
  label: string;
  keywords: string;
  icon: typeof House;
  run: () => void;
}

interface PaletteEntry {
  id: string;
  label: string;
  section: 'actions' | 'titles' | 'search';
  icon: typeof House;
  hint?: string;
  run: () => void;
}

const SEARCH_MIN_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_RESULT_LIMIT = 8;

function hintFor(title: MediaSummary): string {
  if (title.isSample) return strings.palette.sample;
  return title.year ?? (title.mediaType === 'tv' ? strings.title.tvShow : strings.title.movie);
}

export function CommandPalette(): React.JSX.Element {
  const open = useUiStore((state) => state.paletteOpen);
  const setOpen = useUiStore((state) => state.setPaletteOpen);
  const setShortcutsOpen = useUiStore((state) => state.setShortcutsOpen);
  const navigate = useNavigate();
  const { status, isLoading: statusLoading } = useSecretStatus();
  const { settings } = useSettings();
  const includeAdult = useIncludeAdult();
  const hasKey = status.tmdb;
  const locale = useMemo(
    () => ({ language: settings.language, country: settings.country }),
    [settings.language, settings.country],
  );

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<Action[]>(
    () => [
      {
        id: 'home',
        label: strings.shortcuts.goHome,
        keywords: 'home discover',
        icon: House,
        run: () => navigate('/'),
      },
      {
        id: 'movies',
        label: strings.shortcuts.goMovies,
        keywords: 'movies film',
        icon: Clapperboard,
        run: () => navigate('/movies'),
      },
      {
        id: 'tv',
        label: strings.shortcuts.goTv,
        keywords: 'tv shows series',
        icon: Tv,
        run: () => navigate('/tv'),
      },
      {
        id: 'anime',
        label: strings.shortcuts.goAnime,
        keywords: 'anime anilist',
        icon: Sparkles,
        run: () => navigate('/anime'),
      },
      {
        id: 'free',
        label: strings.shortcuts.goFree,
        keywords: 'free public domain archive',
        icon: Popcorn,
        run: () => navigate('/free'),
      },
      {
        id: 'list',
        label: strings.nav.myList,
        keywords: 'list watchlist library',
        icon: Bookmark,
        run: () => navigate('/library'),
      },
      {
        id: 'settings',
        label: strings.nav.settings,
        keywords: 'settings preferences',
        icon: Settings,
        run: () => navigate('/settings'),
      },
      {
        id: 'shortcuts',
        label: strings.shortcuts.shortcutsHelp,
        keywords: 'keyboard shortcuts help',
        icon: Keyboard,
        run: () => setShortcutsOpen(true),
      },
    ],
    [navigate, setShortcutsOpen],
  );

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Debounce keystrokes so we don't hit TMDB on every character.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < SEARCH_MIN_LENGTH) {
      setDebouncedQuery('');
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const search = useQuery({
    queryKey: qk.search(debouncedQuery, locale.country, locale.language, includeAdult),
    queryFn: () =>
      searchTitles(debouncedQuery, locale, 1, {
        includeAdult,
      }),
    enabled: open && hasKey && debouncedQuery.length >= SEARCH_MIN_LENGTH,
    staleTime: 60_000,
  });

  const offlineMatches = useMemo(() => {
    if (!debouncedQuery) return [];
    return offlineCatalog
      .map((title) => ({ title, score: fuzzyScore(debouncedQuery, title.title) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, SEARCH_RESULT_LIMIT)
      .map(({ title }) => title);
  }, [debouncedQuery]);

  const titles = useMemo<MediaSummary[]>(() => {
    if (!debouncedQuery || statusLoading) return [];
    if (hasKey && !search.isError) return (search.data ?? []).slice(0, SEARCH_RESULT_LIMIT);
    return offlineMatches;
  }, [debouncedQuery, statusLoading, hasKey, search.isError, search.data, offlineMatches]);

  const fallbackActive =
    Boolean(debouncedQuery) && hasKey && search.isError && offlineMatches.length > 0;

  const entries = useMemo<PaletteEntry[]>(() => {
    const rawQuery = query.trim();
    const q = rawQuery.toLowerCase();
    const searchEntry: PaletteEntry[] = rawQuery
      ? [
          {
            id: 'search-all',
            label: strings.palette.searchAll,
            section: 'search',
            icon: Search,
            hint: `“${rawQuery}”`,
            run: () => navigate(`/search?q=${encodeURIComponent(rawQuery)}`),
          },
        ]
      : [];
    const actionEntries: PaletteEntry[] = actions
      .filter((action) => !q || `${action.label} ${action.keywords}`.toLowerCase().includes(q))
      .map((action) => ({
        id: `action-${action.id}`,
        label: action.label,
        section: 'actions',
        icon: action.icon,
        run: action.run,
      }));
    const titleEntries: PaletteEntry[] = titles.map((title) => ({
      id: `title-${title.mediaType}-${title.id}`,
      label: title.title,
      section: 'titles',
      icon: title.mediaType === 'tv' ? Tv : Clapperboard,
      hint: hintFor(title),
      run: () => navigate(`/title/${title.mediaType}/${title.id}`),
    }));
    return [...searchEntry, ...titleEntries, ...actionEntries];
  }, [actions, query, titles, navigate]);

  const pending =
    statusLoading ||
    (query.trim().length >= SEARCH_MIN_LENGTH && query.trim() !== debouncedQuery) ||
    search.isFetching;

  const choose = (entry: PaletteEntry | undefined): void => {
    if (!entry) return;
    entry.run();
    setOpen(false);
  };

  useBackHandler(open, () => setOpen(false));

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-overlay bg-overlay" />
        <Dialog.Content
          aria-label={strings.nav.search}
          className="fixed left-1/2 top-[15vh] z-modal w-[min(var(--layout-dialog),92vw)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-pop focus:outline-none"
        >
          <div className="flex h-14 items-center gap-3 border-b border-border px-4">
            <Search size={18} aria-hidden="true" className="text-muted" />
            <input
              ref={inputRef}
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActiveIndex((i) => Math.min(i + 1, Math.max(entries.length - 1, 0)));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveIndex((i) => Math.max(i - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  choose(entries[activeIndex]);
                }
              }}
              placeholder={strings.palette.placeholder}
              aria-label={strings.palette.placeholder}
              role="combobox"
              aria-expanded={entries.length > 0}
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-controls="palette-results"
              aria-activedescendant={
                entries[activeIndex] ? `palette-${entries[activeIndex].id}` : undefined
              }
              className="h-full flex-1 bg-transparent text-body text-text outline-none placeholder:text-faint"
            />
            {pending ? (
              <span role="status" className="text-small text-muted">
                {strings.palette.searching}
              </span>
            ) : null}
            <kbd className="rounded border border-border px-1.5 py-0.5 text-micro text-muted">
              Esc
            </kbd>
          </div>
          {fallbackActive ? (
            <p
              role="status"
              className="border-b border-border bg-bg-elevated px-4 py-2 text-small text-warning"
            >
              {strings.palette.fallback}
            </p>
          ) : null}
          <div
            id="palette-results"
            role="listbox"
            aria-label={strings.nav.search}
            className="max-h-[50vh] overflow-y-auto p-2"
          >
            {entries.length === 0 ? (
              <p className="px-3 py-6 text-center text-small text-muted">
                {pending ? strings.states.loading : strings.palette.noResults}
              </p>
            ) : (
              entries.map((entry, index) => {
                const Icon = entry.icon;
                const showSection = index === 0 || entries[index - 1]?.section !== entry.section;
                return (
                  <Fragment key={entry.id}>
                    {showSection && entry.section !== 'search' ? (
                      <p role="presentation" className="px-3 py-2 micro text-faint">
                        {entry.section === 'titles'
                          ? strings.palette.titles
                          : strings.palette.actions}
                      </p>
                    ) : null}
                    <button
                      id={`palette-${entry.id}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      aria-label={`${
                        entry.section === 'titles'
                          ? strings.palette.titles
                          : entry.section === 'actions'
                            ? strings.palette.actions
                            : strings.nav.search
                      }: ${entry.label}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(entry)}
                      className={`flex h-control-xl w-full items-center gap-3 rounded-md px-3 text-left text-body ${
                        index === activeIndex ? 'bg-bg-hover text-text' : 'text-muted'
                      }`}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="flex-1 truncate">{entry.label}</span>
                      {entry.hint ? (
                        <span className="max-w-[45%] truncate text-small text-faint">
                          {entry.hint}
                        </span>
                      ) : index === activeIndex ? (
                        <kbd
                          aria-hidden="true"
                          className="rounded border border-border px-1.5 text-micro text-faint"
                        >
                          ↵
                        </kbd>
                      ) : null}
                    </button>
                  </Fragment>
                );
              })
            )}
          </div>
          <p className="border-t border-border px-4 py-2 text-small text-faint">
            {strings.palette.navigateHint}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ShortcutsDialog(): React.JSX.Element {
  const open = useUiStore((state) => state.shortcutsOpen);
  const setOpen = useUiStore((state) => state.setShortcutsOpen);
  const bindings: [string, string][] = [
    [paletteShortcutLabel(), strings.shortcuts.openPalette],
    ['/', strings.shortcuts.openPalette],
    ['?', strings.shortcuts.shortcutsHelp],
    ['Esc', strings.shortcuts.close],
    ['G then H', strings.shortcuts.goHome],
    ['G then M', strings.shortcuts.goMovies],
    ['G then T', strings.shortcuts.goTv],
    ['G then F', strings.shortcuts.goFree],
    ['G then L', strings.shortcuts.goLibrary],
    ['G then S', strings.shortcuts.goSettings],
  ];

  useBackHandler(open, () => setOpen(false));

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-overlay bg-overlay" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-modal w-[min(var(--layout-dialog-sm),92vw)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-6 shadow-pop focus:outline-none">
          <Dialog.Title className="text-h3 font-semibold">{strings.shortcuts.title}</Dialog.Title>
          <Dialog.Description className="mt-1 text-small text-muted">
            {strings.app.tagline}
          </Dialog.Description>
          <dl className="mt-5 space-y-2">
            {bindings.map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between border-b border-border py-2"
              >
                <dt className="text-small text-muted">{label}</dt>
                <dd>
                  <kbd className="rounded border border-border-strong px-2 py-1 text-small text-text">
                    {key}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
          <Dialog.Close className="mt-6 h-control-lg w-full rounded-full bg-accent text-body font-semibold text-inverse">
            {strings.actions.close}
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
