import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { Bookmark, Check, ChevronDown, CircleCheck, Play, Trash2, X } from 'lucide-react';
import { Button, toastError, toastSuccess } from '@/components/ui';
import { useLibraryToggle } from '@/features/library/use-library';
import { libraryStatusLabel } from '@/features/library/status-label';
import { appLanguageDirection } from '@/lib/i18n';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { LibraryStatus } from '@/lib/db/types';
import type { MediaType } from '@/lib/types';
import { cn } from '@/lib/utils/cn';

const STATUS_OPTIONS = ['planned', 'watching', 'completed', 'dropped'] as const;

function StatusIcon({ status }: { status: LibraryStatus }): React.JSX.Element {
  switch (status) {
    case 'planned':
      return <Bookmark size={16} aria-hidden="true" />;
    case 'watching':
      return <Play size={16} aria-hidden="true" />;
    case 'completed':
      return <CircleCheck size={16} aria-hidden="true" />;
    case 'dropped':
      return <X size={16} aria-hidden="true" />;
  }
}

const itemClass =
  'flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-2 text-small text-text outline-none data-[highlighted]:bg-bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-50';

/**
 * The title-page status control. Selecting a shelf creates the library row if
 * the title was not saved yet, so "Finished" works without a separate bookmark
 * step first.
 */
export function LibraryStatusMenu({
  item,
  className,
}: {
  item: {
    id: number;
    mediaType: MediaType;
    title: string;
    posterPath: string | null;
  };
  className?: string | undefined;
}): React.JSX.Element {
  const library = useLibraryToggle(item);
  const { settings } = useSettings();
  const triggerLabel = library.status
    ? libraryStatusLabel(library.status, item.mediaType)
    : strings.library.statuses.add;

  const change = (value: string): void => {
    if (library.pending) return;
    void library
      .setStatus(value as LibraryStatus, 'user')
      .then(() => toastSuccess(strings.library.statuses.updated))
      .catch(() => toastError(strings.library.statuses.updateFailed));
  };

  const remove = (): void => {
    if (library.pending) return;
    void library
      .setStatus(null, 'user')
      .then(() => toastSuccess(strings.library.removed))
      .catch(() => toastError(strings.library.statuses.updateFailed));
  };

  return (
    <DropdownMenuPrimitive.Root dir={appLanguageDirection(settings.appLanguage)} modal={false}>
      <DropdownMenuPrimitive.Trigger asChild>
        <Button
          variant="secondary"
          loading={library.pending}
          className={cn('h-12 px-5', className)}
          title={strings.library.statuses.menuLabel}
          aria-label={`${triggerLabel}: ${item.title}`}
        >
          {library.status ? (
            <StatusIcon status={library.status} />
          ) : (
            <Bookmark size={18} aria-hidden="true" />
          )}
          {triggerLabel}
          <ChevronDown size={14} aria-hidden="true" className="text-faint" />
        </Button>
      </DropdownMenuPrimitive.Trigger>
      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          sideOffset={8}
          align="start"
          aria-label={strings.library.statuses.menuLabel}
          className="z-tooltip min-w-[220px] rounded-xl border border-border bg-surface p-1.5 shadow-pop"
        >
          <DropdownMenuPrimitive.Label className="micro px-3 pb-1.5 pt-1 text-faint">
            {strings.library.statuses.menuLabel}
          </DropdownMenuPrimitive.Label>
          <DropdownMenuPrimitive.RadioGroup value={library.status ?? ''} onValueChange={change}>
            {STATUS_OPTIONS.map((status) => (
              <DropdownMenuPrimitive.RadioItem key={status} value={status} className={itemClass}>
                <StatusIcon status={status} />
                <span className="flex-1">{libraryStatusLabel(status, item.mediaType)}</span>
                <DropdownMenuPrimitive.ItemIndicator>
                  <Check size={15} aria-hidden="true" className="text-accent" />
                </DropdownMenuPrimitive.ItemIndicator>
              </DropdownMenuPrimitive.RadioItem>
            ))}
          </DropdownMenuPrimitive.RadioGroup>
          {library.inList ? (
            <>
              <DropdownMenuPrimitive.Separator className="my-1.5 h-px bg-border" />
              <DropdownMenuPrimitive.Item
                onSelect={remove}
                className={cn(itemClass, 'text-danger data-[highlighted]:bg-danger/10')}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>{strings.library.statuses.remove}</span>
              </DropdownMenuPrimitive.Item>
            </>
          ) : null}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
