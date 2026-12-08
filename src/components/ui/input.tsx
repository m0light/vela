import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';
import { useFieldControl } from './field';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Force the invalid style when not wrapped in a Field with an error. */
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    invalid,
    id,
    'aria-describedby': ariaDescribedBy,
    'aria-invalid': ariaInvalid,
    ...rest
  },
  ref,
) {
  const field = useFieldControl();
  const controlId = id ?? field?.controlId;
  const describedBy = ariaDescribedBy ?? field?.describedBy;
  const flagged =
    ariaInvalid === true ||
    ariaInvalid === 'true' ||
    (ariaInvalid === undefined && (invalid ?? field?.invalid ?? false));

  return (
    <input
      ref={ref}
      className={cn(
        'text-body h-control-lg w-full rounded-xl border border-border bg-surface-soft px-4 text-text',
        'placeholder:text-faint hover:border-border-strong',
        'transition-colors duration-[var(--dur-fast)]',
        'disabled:pointer-events-none disabled:opacity-50',
        'aria-invalid:border-danger',
        className,
      )}
      {...(controlId !== undefined ? { id: controlId } : {})}
      {...(describedBy !== undefined ? { 'aria-describedby': describedBy } : {})}
      {...(flagged ? { 'aria-invalid': true } : {})}
      {...rest}
    />
  );
});

Input.displayName = 'Input';
