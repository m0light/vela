import type { PlaybackPhase } from '@/lib/playback/session';
import { AUTO_SERVER, serverLabel, serverSlot } from '@/lib/playback/server-labels';
import { strings } from '@/lib/strings';

/**
 * What the player should call the source it is using.
 *
 * A pinned slot is what the viewer chose, so the header names it immediately;
 * a playing fallback lane is reported in the detail. Under Auto the header
 * names the lane that actually resolved, or says it is choosing one.
 */

export type SourceState = 'playing' | 'connecting' | 'failed';

export interface SourceDisplay {
  label: string;
  detail: string | null;
  state: SourceState;
}

export interface SourceDisplayInput {
  phase: PlaybackPhase;
  laneProvider: string | null;
  preferredServer: string;
}

export function sourceDisplay(input: SourceDisplayInput): SourceDisplay {
  const slot = serverSlot(input.preferredServer);
  const pinned = slot === AUTO_SERVER ? null : serverLabel(slot);
  const playing = input.laneProvider ? serverLabel(input.laneProvider) : null;

  if (input.phase === 'fallback') {
    return pinned
      ? { label: pinned, detail: strings.title.sourceUnavailable, state: 'failed' }
      : { label: strings.title.noSourceWorked, detail: null, state: 'failed' };
  }

  if (pinned) {
    if (input.phase === 'playing') {
      return {
        label: pinned,
        detail:
          playing && playing !== pinned
            ? strings.title.playingFrom.replace('{server}', playing)
            : null,
        state: 'playing',
      };
    }
    return {
      label: pinned,
      detail: strings.title.sourceConnecting.replace('{server}', pinned),
      state: 'connecting',
    };
  }

  if (playing) {
    return {
      label: playing,
      detail: null,
      state: input.phase === 'playing' ? 'playing' : 'connecting',
    };
  }

  return { label: strings.title.sourceChoosing, detail: null, state: 'connecting' };
}
