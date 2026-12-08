import { CalendarDays, ChevronDown } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { cn } from '@/lib/utils/cn';

interface FilterSelectProps {
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}

/** Compact pill select used across the browse refine bar. */
export function FilterSelect({
  label,
  icon: Icon,
  value,
  onChange,
  children,
  className,
}: FilterSelectProps): React.JSX.Element {
  return (
    <label className={cn('relative flex h-10 items-center', className)}>
      <span className="sr-only">{label}</span>
      <Icon
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute start-0 text-faint"
      />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full cursor-pointer appearance-none rounded-none border-0 border-b border-border bg-transparent ps-7 pe-7 text-small font-medium text-text outline-none transition-colors hover:border-border-strong focus-visible:border-text focus-visible:ring-0"
      >
        {children}
      </select>
      <ChevronDown
        size={13}
        aria-hidden="true"
        className="pointer-events-none absolute end-0 text-faint"
      />
    </label>
  );
}

export function YearInput({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (value: string) => void;
}): React.JSX.Element {
  return (
    <label className="relative flex h-10 w-[112px] items-center">
      <span className="sr-only">{strings.browse.year}</span>
      <CalendarDays
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute start-0 text-faint"
      />
      <input
        aria-label={strings.browse.year}
        type="number"
        min={1900}
        max={new Date().getFullYear()}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={strings.browse.any}
        className="h-10 w-full rounded-none border-0 border-b border-border bg-transparent ps-7 pe-2 text-small font-medium text-text outline-none transition-colors placeholder:text-faint hover:border-border-strong focus-visible:border-text focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
    </label>
  );
}

export function FilterChip({
  pressed,
  onClick,
  children,
  title,
  disabled = false,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  title?: string | undefined;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      {...(title === undefined ? {} : { title })}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-caption font-semibold transition-colors',
        pressed ? 'bg-text text-inverse' : 'text-muted hover:bg-bg-hover hover:text-text',
        'disabled:pointer-events-none disabled:opacity-40',
      )}
    >
      {children}
    </button>
  );
}
