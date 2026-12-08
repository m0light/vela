/**
 * CeeMax brand marks for the UI.
 *
 * The final logo files live in `brand/ceemax/final/`; these components mirror
 * the same filled geometry with `currentColor` so the mark follows the header's
 * theme (cream on the dark surface, ink on the light one). The wordmark is the
 * "eemax" half of the lockup: the symbol supplies the C, so together they read
 * CeeMax without a duplicated C.
 */

type BrandMarkProps = {
  className?: string | undefined;
};

export function BrandSymbol({ className }: BrandMarkProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M 216.86 202.56 A 116 116 0 1 1 216.86 53.44 L 177.03 86.86 A 64 64 0 1 0 177.03 169.14 Z" />
      <path d="M 104 81.8 L 104 174.2 L 184 128 Z" />
    </svg>
  );
}

export function BrandWordmark({ className }: BrandMarkProps): React.JSX.Element {
  return (
    <svg viewBox="0 0 772 132" fill="currentColor" aria-hidden="true" className={className}>
      <g transform="translate(0 1)">
        <path d="M 82.92 126.48 A 65 65 0 1 1 130 64 L 106 64 A 41 41 0 1 0 76.3 103.41 Z" />
        <path d="M 12 56 H 118 V 72 H 12 Z" />
        <path d="M 220.92 126.48 A 65 65 0 1 1 268 64 L 244 64 A 41 41 0 1 0 214.3 103.41 Z" />
        <path d="M 150 56 H 256 V 72 H 150 Z" />
        <path d="M 278 63 H 318 V 128 H 278 Z" />
        <path d="M 368 63 H 408 V 128 H 368 Z" />
        <path d="M 458 63 H 498 V 128 H 458 Z" />
        <path d="M 278 64 A 65 65 0 0 1 408 64 L 368 64 A 25 25 0 0 0 318 64 Z" />
        <path d="M 368 64 A 65 65 0 0 1 498 64 L 458 64 A 25 25 0 0 0 408 64 Z" />
        <path
          fillRule="evenodd"
          d="M 514 64 A 65 65 0 1 1 644 64 A 65 65 0 1 1 514 64 M 554 64 A 25 25 0 1 0 604 64 A 25 25 0 1 0 554 64"
        />
        <path d="M 604 0 H 644 V 128 H 604 Z" />
        <path d="M 660.52 26.63 L 740.24 126.35 L 771.48 101.37 L 691.76 1.65 Z" />
        <path d="M 740.24 1.65 L 660.52 101.37 L 691.76 126.35 L 771.48 26.63 Z" />
      </g>
    </svg>
  );
}
