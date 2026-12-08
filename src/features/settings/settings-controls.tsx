import { ChevronDown } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { Switch } from '@/components/ui';
import { cn } from '@/lib/utils/cn';

const SELECT_CLASS =
  'h-control-md w-full cursor-pointer appearance-none rounded-full border-0 bg-surface-soft ps-4 pe-9 text-small text-text ' +
  'transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-50';

/** Label-left, control-right row for a custom control. */
export function SettingsRow({
  title,
  hint,
  control,
  className,
}: {
  title: string;
  hint?: string | undefined;
  control: ReactNode;
  className?: string | undefined;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:py-5',
        className,
      )}
    >
      <div className="min-w-0">
        <p className="body-strong text-text">{title}</p>
        {hint ? (
          <p className="mt-1 max-w-reading text-caption leading-5 text-muted">{hint}</p>
        ) : null}
      </div>
      <div className="flex w-full shrink-0 items-center justify-end sm:w-auto">{control}</div>
    </div>
  );
}

/** Whole-row toggle; the label is a real label for the switch. */
export function SettingsToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string | undefined;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}): React.JSX.Element {
  const id = useId();

  return (
    <div className="flex items-start justify-between gap-6 py-4 sm:items-center sm:py-5">
      <label htmlFor={id} className={cn('min-w-0', disabled ? undefined : 'cursor-pointer')}>
        <span className="block body-strong text-text">{label}</span>
        {hint ? (
          <span className="mt-1 block max-w-reading text-caption leading-5 text-muted">{hint}</span>
        ) : null}
      </label>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-label={label}
        className="mt-0.5 shrink-0 sm:mt-0"
      />
    </div>
  );
}

export function SettingsSelectRow({
  label,
  hint,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string | undefined;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <SettingsRow
      title={label}
      hint={hint}
      control={
        <span className="relative w-full sm:w-56">
          <select
            aria-label={label}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            className={SELECT_CLASS}
          >
            {options.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 text-muted"
          />
        </span>
      }
    />
  );
}

export function SettingsRangeRow({
  label,
  hint,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  hint?: string | undefined;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:py-5">
      <div className="min-w-0">
        <p className="body-strong text-text">{label}</p>
        {hint ? (
          <p className="mt-1 max-w-reading text-caption leading-5 text-muted">{hint}</p>
        ) : null}
      </div>
      <div className="flex w-full items-center gap-3 sm:w-64">
        <input
          type="range"
          aria-label={label}
          aria-valuetext={`${value} ${unit}`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="range-vela min-w-0 flex-1"
        />
        <output className="w-14 shrink-0 text-right text-caption tabular-nums text-muted">
          {value} {unit}
        </output>
      </div>
    </div>
  );
}
