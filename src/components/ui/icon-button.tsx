import { LoaderCircle } from 'lucide-react';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';
import { buttonVariants } from './button';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  /** Icon buttons are label-less visually, so an accessible name is mandatory. */
  'aria-label': string;
  icon: ReactNode;
  variant?: 'ghost' | 'solid';
  size?: 'sm' | 'md';
  loading?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    'aria-label': ariaLabel,
    icon,
    variant = 'ghost',
    size = 'md',
    loading = false,
    className,
    disabled,
    type,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      aria-label={ariaLabel}
      disabled={disabled || loading}
      className={cn(
        buttonVariants({ variant: variant === 'solid' ? 'secondary' : 'ghost', size }),
        'px-0',
        size === 'sm' ? 'w-control-md' : 'w-control-lg',
        className,
      )}
      {...(loading ? { 'aria-busy': true } : {})}
      {...rest}
    >
      {loading ? <LoaderCircle aria-hidden="true" className="animate-spin" size={16} /> : icon}
    </button>
  );
});

IconButton.displayName = 'IconButton';
