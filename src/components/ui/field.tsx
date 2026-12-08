import { createContext, useContext, useId } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export interface FieldContextValue {
  controlId: string;
  describedBy: string | undefined;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Lets Input/Select auto-wire label, hint and error without prop drilling. */
export function useFieldControl(): FieldContextValue | null {
  return useContext(FieldContext);
}

export interface FieldProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  hint?: string;
  error?: string;
  /** Override the generated id when a form schema needs a stable name. */
  id?: string;
  children: ReactNode;
}

export function Field({
  label,
  hint,
  error,
  id,
  children,
  className,
  ...rest
}: FieldProps): ReactNode {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <FieldContext.Provider
      value={{ controlId, describedBy: describedBy || undefined, invalid: Boolean(error) }}
    >
      <div className={cn('flex flex-col gap-2', className)} {...rest}>
        <label className="body-strong text-text" htmlFor={controlId}>
          {label}
        </label>
        {children}
        {hint ? (
          <p className="small text-muted" id={hintId}>
            {hint}
          </p>
        ) : null}
        {error ? (
          <p className="small text-danger" id={errorId} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
