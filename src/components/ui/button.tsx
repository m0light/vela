import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export const buttonVariants = cva(
  'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-[var(--dur-fast)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-inverse hover:bg-accent-hover active:bg-accent-press',
        secondary:
          'border border-border bg-surface-soft text-text hover:border-border-strong hover:bg-bg-hover',
        ghost: 'bg-transparent text-muted hover:bg-bg-hover hover:text-text',
        danger:
          'border border-danger/50 bg-danger/10 text-danger hover:border-danger hover:bg-danger/15 active:bg-danger/20',
      },
      size: {
        sm: 'h-control-md min-w-control-md px-4 text-small',
        md: 'h-control-lg min-w-control-lg px-5 text-body',
        lg: 'h-control-xl min-w-control-xl px-6 text-body',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Render the single child as the interactive element (Radix Slot). */
  asChild?: boolean;
  /** Shows a spinner, marks the button busy and prevents interaction. */
  loading?: boolean;
}

function LoadingContent({ children }: { children: ReactNode }): ReactNode {
  return (
    <>
      <span className="invisible inline-flex items-center gap-2">{children}</span>
      <LoaderCircle
        aria-hidden="true"
        className="absolute animate-spin"
        size={16}
        data-testid="button-spinner"
      />
    </>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = 'primary',
    size = 'md',
    asChild = false,
    loading = false,
    disabled,
    type,
    children,
    ...rest
  },
  ref,
) {
  const classes = cn(buttonVariants({ variant, size }), className);

  if (asChild) {
    return (
      <Slot ref={ref} className={classes} {...(loading ? { 'aria-busy': true } : {})} {...rest}>
        {children}
      </Slot>
    );
  }

  return (
    <button
      ref={ref}
      className={classes}
      type={type ?? 'button'}
      disabled={disabled || loading}
      {...(loading ? { 'aria-busy': true } : {})}
      {...rest}
    >
      {loading ? <LoadingContent>{children}</LoadingContent> : children}
    </button>
  );
});

Button.displayName = 'Button';
