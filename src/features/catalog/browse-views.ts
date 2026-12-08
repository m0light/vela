import type { MediaType } from '@/lib/types';
import { readBrowseState, writeBrowseState, type BrowseState } from './browse-filters';

export interface SavedBrowseView {
  id: string;
  name: string;
  /** Serialized browse filters, so a view survives option changes. */
  query: string;
}

const MAX_VIEWS = 8;
const STORAGE_PREFIX = 'vela.browse-views.';

function storageKey(type: MediaType): string {
  return `${STORAGE_PREFIX}${type}`;
}

function readRaw(type: MediaType): unknown {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(storageKey(type));
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function isSavedView(value: unknown): value is SavedBrowseView {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.query === 'string'
  );
}

function writeViews(type: MediaType, views: SavedBrowseView[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(storageKey(type), JSON.stringify(views));
  } catch {
    // A full or disabled storage must never break browsing.
  }
}

export function loadSavedViews(type: MediaType): SavedBrowseView[] {
  const raw = readRaw(type);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isSavedView).slice(0, MAX_VIEWS);
}

/** Upserts by filter signature so saving the same view twice cannot duplicate it. */
export function saveBrowseView(
  type: MediaType,
  name: string,
  state: BrowseState,
): SavedBrowseView[] {
  const query = writeBrowseState(state).toString();
  const trimmed = name.trim();
  const existing = loadSavedViews(type).filter((view) => view.query !== query);
  const view: SavedBrowseView = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: trimmed.length > 0 ? trimmed : query,
    query,
  };
  const next = [view, ...existing].slice(0, MAX_VIEWS);
  writeViews(type, next);
  return next;
}

export function removeSavedView(type: MediaType, id: string): SavedBrowseView[] {
  const next = loadSavedViews(type).filter((view) => view.id !== id);
  writeViews(type, next);
  return next;
}

export function stateFromSavedView(view: SavedBrowseView, type: MediaType): BrowseState {
  return readBrowseState(new URLSearchParams(view.query), { type });
}
