/** Shared classes for the desktop player chrome. Keep values on the media tokens. */

export const playerIconButton =
  'grid size-9 place-items-center rounded-full text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-40';

export const playerPrimaryButton =
  'grid size-11 place-items-center rounded-full bg-media-ink text-media-surface shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink disabled:opacity-40';

export const playerTextButton =
  'inline-flex h-9 items-center gap-2 rounded-full px-3 text-small font-medium text-media-ink-muted transition-colors hover:bg-media-ink/10 hover:text-media-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink';

export const playerPopoverPanel =
  'rounded-xl border border-media-border bg-media-raised/95 p-1.5 text-media-ink shadow-[var(--shadow-pop)] backdrop-blur-xl';

export const playerMenuRow =
  'flex w-full cursor-pointer select-none items-center gap-2 rounded-md px-3 py-2 text-left text-small text-media-ink-muted outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-media-ink/10 data-[highlighted]:text-media-ink';

export const playerMenuLabel =
  'px-3 pb-1 pt-2 text-micro font-semibold uppercase tracking-[0.14em] text-media-ink-faint';
