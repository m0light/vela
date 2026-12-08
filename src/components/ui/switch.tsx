import * as SwitchPrimitive from '@radix-ui/react-switch';
import { forwardRef, useId } from 'react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface SwitchProps extends ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  /** Visible label; use `aria-label` instead for icon-only contexts. */
  label?: string;
  description?: string;
}

export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(function Switch(
  { label, description, className, id, ...rest },
  ref,
) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  const control = (
    <SwitchPrimitive.Root
      ref={ref}
      id={controlId}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-bg-hover',
        'transition-colors duration-[var(--dur-fast)] data-[state=checked]:border-transparent data-[state=checked]:bg-accent',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...rest}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block size-5 translate-x-0.5 rounded-full bg-text shadow-card',
          'transition-[transform,background-color] duration-[var(--dur-fast)] data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-inverse',
        )}
      />
    </SwitchPrimitive.Root>
  );

  if (label === undefined && description === undefined) return control;

  let hint: ReactNode = null;
  if (description !== undefined) {
    hint = <p className="small mt-1 text-muted">{description}</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        {label !== undefined ? (
          <label className="body-strong cursor-pointer text-text" htmlFor={controlId}>
            {label}
          </label>
        ) : null}
        {control}
      </div>
      {hint}
    </div>
  );
});

Switch.displayName = 'Switch';
