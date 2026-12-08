import { appLocale } from '@/lib/i18n';
import { strings } from '@/lib/strings';
import { TV_NETWORKS, type BrowseSort } from './browse-options';

const numberFormatters = new Map<string, Intl.NumberFormat>();

export function formatCount(value: number): string {
  const locale = appLocale();
  let formatter = numberFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale);
    numberFormatters.set(locale, formatter);
  }
  return formatter.format(value);
}

export function catalogSortLabel(sort: BrowseSort, imdbConfigured: boolean): string {
  switch (sort) {
    case 'top':
      return imdbConfigured ? strings.browse.imdbRating : strings.browse.sortLabels.topRated;
    case 'newest':
      return strings.browse.sortLabels.newest;
    case 'oldest':
      return strings.browse.sortLabels.oldest;
    case 'grossing':
      return strings.browse.sortLabels.revenue;
    default:
      return strings.browse.sortLabels.popular;
  }
}

export function chartSortLabel(sort: BrowseSort): string {
  switch (sort) {
    case 'imdb':
      return strings.browse.chartSortLabels.imdb;
    case 'newest':
      return strings.browse.chartSortLabels.release;
    case 'votes':
      return strings.browse.chartSortLabels.votes;
    case 'title':
      return strings.browse.chartSortLabels.title;
    case 'runtime':
      return strings.browse.chartSortLabels.runtime;
    default:
      return strings.browse.chartSortLabels.ranking;
  }
}

export function languageLabel(code: string): string {
  const labels: Record<string, string> = strings.browse.languageLabels;
  return labels[code] ?? code;
}

export function countryLabel(code: string): string {
  const labels: Record<string, string> = strings.browse.countryLabels;
  return labels[code] ?? code;
}

export function runtimeLabel(minutes: number): string {
  return strings.browse.runtimeUnder.replace('{minutes}', String(minutes));
}

export function minVotesLabel(value: number): string {
  return `${formatCount(value)}+ ${strings.home.votes}`;
}

export function decadeLabel(decade: number): string {
  return strings.browse.decadeLabel.replace('{decade}', String(decade));
}

export function tvStatusLabel(value: number): string {
  switch (value) {
    case 0:
      return strings.browse.tvStatusLabels.returning;
    case 2:
      return strings.browse.tvStatusLabels.production;
    case 4:
      return strings.browse.tvStatusLabels.canceled;
    default:
      return strings.browse.tvStatusLabels.ended;
  }
}

export function tvTypeLabel(value: number): string {
  switch (value) {
    case 0:
      return strings.browse.tvTypeLabels.documentary;
    case 2:
      return strings.browse.tvTypeLabels.miniseries;
    case 3:
      return strings.browse.tvTypeLabels.reality;
    default:
      return strings.browse.tvTypeLabels.scripted;
  }
}

export function networkLabel(id: number): string {
  return TV_NETWORKS.find((network) => network.id === id)?.name ?? strings.browse.networkAny;
}
