import { knownEmbedHost, PROVIDER_DECLARATIONS } from '@/lib/playback/provider-declarations';

/**
 * Slots for the provider list. The user picks a name, never a host, so the real
 * provider is an implementation detail the UI cannot leak.
 *
 * Declaration order fixes the names: the first general provider is always
 * `Wattson`, so a slot must not move just because a provider was added later.
 * Adding one means appending to the declaration and to the matching name list.
 */
export interface ServerOption {
  /** Real provider host, or `auto`, stored in settings. */
  id: string;
  /** What the user sees. */
  label: string;
  anime: boolean;
}

/** Sentinel meaning "let the selector decide"; never a host. */
export const AUTO_SERVER = 'auto';

/**
 * Display names for the slots, in declaration order. General and anime
 * providers are named from separate lists so adding one group never renames
 * the other. A provider beyond the list keeps its numeric fallback.
 */
const GENERAL_NAMES = ['Wattson', 'Wraith', 'Pathfinder', 'Horizon', 'Lifeline'] as const;
const ANIME_NAMES = ['Sparrow', 'Valkyrie'] as const;

function buildOptions(): ServerOption[] {
  const options: ServerOption[] = [];
  let general = 0;
  let anime = 0;

  for (const provider of PROVIDER_DECLARATIONS) {
    if (!provider.native) continue;
    if (provider.group === 'anime') {
      anime += 1;
      options.push({
        id: provider.id,
        label: ANIME_NAMES[anime - 1] ?? `anime-${anime}`,
        anime: true,
      });
    } else {
      general += 1;
      options.push({
        id: provider.id,
        label: GENERAL_NAMES[general - 1] ?? `server-${general}`,
        anime: false,
      });
    }
  }

  return options;
}

/**
 * `auto` comes first because it is the default: the selector applies the anime
 * prior and (later) measured quality. Any other choice pins that provider
 * first, ahead of the plan, and still falls through if it has no stream.
 */
export const SERVER_OPTIONS: readonly ServerOption[] = [
  { id: AUTO_SERVER, label: 'auto', anime: false },
  ...buildOptions(),
];

/** Label for a stored provider id; unknown hosts never surface their name. */
export function serverLabel(id: string | null | undefined): string {
  const known = knownEmbedHost(id);
  const match = known ? SERVER_OPTIONS.find((option) => option.id === known) : null;
  return match?.label ?? AUTO_SERVER;
}

/** Canonical option id for a stored preference. */
export function serverSlot(id: string | null | undefined): string {
  if (!id || id === AUTO_SERVER) return AUTO_SERVER;
  const normalized = knownEmbedHost(id);
  // A retired or unknown host must not silently pin whatever it normalises to.
  if (!normalized) return AUTO_SERVER;
  return SERVER_OPTIONS.some((option) => option.id === normalized) ? normalized : AUTO_SERVER;
}

/** Provider to try first, or null when the selector should decide. */
export function preferredProvider(id: string | null | undefined): string | null {
  const slot = serverSlot(id);
  return slot === AUTO_SERVER ? null : slot;
}
