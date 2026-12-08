import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Children, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useScrollEdges } from '@/lib/hooks/use-scroll-edges';
import { strings } from '@/lib/strings';

interface RailProps {
  title: string;
  children: ReactNode;
  seeAllTo?: string;
}

export function Rail({ title, children, seeAllTo }: RailProps): React.JSX.Element {
  const { ref: viewport, edges } = useScrollEdges<HTMLDivElement>(Children.count(children));

  const page = (direction: -1 | 1): void => {
    const element = viewport.current;
    if (!element) return;
    const sign = getComputedStyle(element).direction === 'rtl' ? -1 : 1;
    element.scrollBy({ left: direction * sign * element.clientWidth * 0.8, behavior: 'smooth' });
  };

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const element = viewport.current;
    if (!element) return;
    const focusable = Array.from(
      element.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    );
    const index = focusable.indexOf(document.activeElement as HTMLElement);
    if (index === -1) return;
    event.preventDefault();
    const forwardKey = getComputedStyle(element).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const next = event.key === forwardKey ? index + 1 : index - 1;
    const target = focusable[next];
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  return (
    <section aria-label={title} className="mb-11">
      <header className="mb-4 flex items-center justify-between gap-4">
        <h2 className="min-w-0 text-h3 font-semibold leading-7 text-text">{title}</h2>
        <div className="flex items-center gap-3">
          {seeAllTo ? (
            <Link
              to={seeAllTo}
              className="-mx-2 inline-flex h-11 shrink-0 items-center rounded-full px-2 text-caption font-medium text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {strings.home.seeAll}
            </Link>
          ) : null}
          <div className="hidden items-center gap-2 sm:flex">
            <button
              type="button"
              aria-label={strings.home.previous}
              disabled={edges.start}
              onClick={() => page(-1)}
              className="grid size-8 place-items-center rounded-full text-faint transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover hover:text-text disabled:opacity-25"
            >
              <ChevronLeft size={17} aria-hidden="true" className="rtl:rotate-180" />
            </button>
            <button
              type="button"
              aria-label={strings.home.next}
              disabled={edges.end}
              onClick={() => page(1)}
              className="grid size-8 place-items-center rounded-full text-faint transition-colors duration-[var(--dur-fast)] hover:bg-bg-hover hover:text-text disabled:opacity-25"
            >
              <ChevronRight size={17} aria-hidden="true" className="rtl:rotate-180" />
            </button>
          </div>
        </div>
      </header>
      <div className="relative">
        <div
          ref={viewport}
          role="list"
          aria-label={title}
          onKeyDown={moveFocus}
          className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1"
        >
          {children}
        </div>
        {!edges.start ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-0 w-12 bg-gradient-to-r from-surface to-transparent rtl:bg-gradient-to-l"
          />
        ) : null}
        {!edges.end ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-0 w-12 bg-gradient-to-l from-surface to-transparent rtl:bg-gradient-to-r"
          />
        ) : null}
      </div>
    </section>
  );
}
