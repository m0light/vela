import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { useBackHandler } from '@/lib/hooks/use-back-handler';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';
import { IconButton } from './icon-button';

export interface DialogProps extends Omit<
  ComponentPropsWithoutRef<typeof DialogPrimitive.Root>,
  'children'
> {
  /** Always rendered as DialogTitle so the dialog has an accessible name. */
  title: string;
  /** Base direction for titles whose language is not the interface language. */
  titleDir?: 'ltr' | 'rtl' | 'auto';
  description?: string;
  variant?: 'centered' | 'sheet';
  trigger?: ReactNode;
  showCloseButton?: boolean;
  className?: string;
  children: ReactNode;
}

export function Dialog({
  title,
  titleDir,
  description,
  variant = 'centered',
  trigger,
  showCloseButton = true,
  children,
  className,
  ...rootProps
}: DialogProps): ReactNode {
  // Every controlled dialog gets Android back for free. Uncontrolled dialogs
  // have no close callback to call, so they keep their own behavior.
  useBackHandler(rootProps.open === true && rootProps.onOpenChange !== undefined, () => {
    rootProps.onOpenChange?.(false);
  });

  return (
    <DialogPrimitive.Root {...rootProps}>
      {trigger !== undefined ? (
        <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>
      ) : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-overlay bg-overlay backdrop-blur-sm',
            'transition-opacity duration-[var(--dur-base)] data-[state=closed]:opacity-0',
          )}
        />
        <DialogPrimitive.Content
          className={cn(
            'fixed z-modal border border-border bg-surface shadow-pop',
            'transition-[opacity,transform] duration-[var(--dur-base)] data-[state=closed]:opacity-0',
            variant === 'centered'
              ? 'left-1/2 top-1/2 w-[min(var(--layout-dialog),calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl max-h-[90vh] overflow-y-auto'
              : 'end-0 top-0 h-full w-[min(var(--layout-sheet),100vw)] overflow-y-auto rounded-s-xl',
            className,
          )}
          {...(description === undefined ? { 'aria-describedby': undefined } : {})}
        >
          <div className="flex items-start justify-between gap-4 p-6">
            <div className="min-w-0">
              <DialogPrimitive.Title dir={titleDir} className="h3 text-text">
                {title}
              </DialogPrimitive.Title>
              {description !== undefined ? (
                <DialogPrimitive.Description className="body mt-2 text-muted">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            {showCloseButton ? (
              <DialogPrimitive.Close asChild>
                <IconButton
                  aria-label={strings.actions.close}
                  icon={<X aria-hidden="true" size={18} />}
                  size="sm"
                />
              </DialogPrimitive.Close>
            ) : null}
          </div>
          <div className="px-6 pb-6">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const DialogClose = DialogPrimitive.Close;
