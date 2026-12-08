import { appLocale } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import type { OfferType } from '@/lib/types';

export function formatRuntime(minutes: number | null | undefined): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest}${strings.title.minuteShort}`;
  if (rest === 0) return `${hours}${strings.title.hourShort}`;
  return `${hours}${strings.title.hourShort} ${rest}${strings.title.minuteShort}`;
}

export function formatVote(score: number | null | undefined): string | null {
  if (typeof score !== 'number' || !Number.isFinite(score) || score <= 0) return null;
  return `${score.toFixed(1)}${strings.title.ratingSuffix}`;
}

export function countLabel(count: number, word: string, plural = `${word}s`): string {
  return `${count} ${count === 1 ? word : plural}`;
}

export function offerTypeLabel(type: OfferType): string {
  return strings.title.offerTypes[type];
}

/**
 * TMDB returns ISO dates. `locale` should be the metadata language the user
 * picked; when it is omitted the runtime default is used rather than forcing
 * en-US on everyone.
 */
export function formatAirDate(value: string | null | undefined, locale?: string): string | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(locale ?? appLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return value;
  }
}
