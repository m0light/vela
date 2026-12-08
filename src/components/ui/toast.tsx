import { Toaster as SonnerToaster, toast as sonnerToast } from 'sonner';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import type { ExternalToast } from 'sonner';

/** At most three toasts are visible (UI_SPEC.md §5); each lives for four seconds. */
export const TOAST_VISIBLE_TOASTS = 3;
export const TOAST_DURATION = 4000;

export type ToasterProps = ComponentPropsWithoutRef<typeof SonnerToaster>;

export function Toaster(props: ToasterProps): ReactNode {
  return (
    <SonnerToaster
      theme="dark"
      position="bottom-right"
      closeButton
      visibleToasts={TOAST_VISIBLE_TOASTS}
      duration={TOAST_DURATION}
      {...props}
    />
  );
}

export function toastSuccess(message: string, options?: ExternalToast): string | number {
  return sonnerToast.success(message, { duration: TOAST_DURATION, ...options });
}

export function toastError(message: string, options?: ExternalToast): string | number {
  return sonnerToast.error(message, { duration: TOAST_DURATION, ...options });
}

export function toastInfo(message: string, options?: ExternalToast): string | number {
  return sonnerToast.info(message, { duration: TOAST_DURATION, ...options });
}
