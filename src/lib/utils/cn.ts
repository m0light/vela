import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Vela's token utilities (src/styles/index.css) name both type steps and
 * colours after bare tokens (`text-small`, `text-inverse`, `text-muted`),
 * which stock tailwind-merge cannot tell apart — it collapses them into one
 * conflicting group and silently drops the earlier class (invisible primary
 * button labels). Teach the merge about the token contract instead.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display',
            'h1',
            'h2',
            'h3',
            'body',
            'body-strong',
            'small',
            'caption',
            'micro',
            'page-title',
            'hero',
          ],
        },
      ],
      'text-color': [
        {
          text: [
            'text',
            'muted',
            'faint',
            'inverse',
            'accent',
            'accent-hover',
            'accent-press',
            'accent-soft',
            'success',
            'warning',
            'danger',
            'info',
            'star',
            'media-ink',
            'media-ink-muted',
            'media-ink-faint',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
