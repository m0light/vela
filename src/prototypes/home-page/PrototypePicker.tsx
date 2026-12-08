import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Cinematic } from './variants/Cinematic';
import { Editorial } from './variants/Editorial';
import { Tonight } from './variants/Tonight';

interface Variant {
  name: string;
  render: () => React.JSX.Element;
}

const VARIANTS: Variant[] = [
  { name: 'Cinematic', render: () => <Cinematic /> },
  { name: 'Editorial', render: () => <Editorial /> },
  { name: 'Tonight', render: () => <Tonight /> },
];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function readRequestedVariant(): number {
  const requested = parseInt(new URLSearchParams(window.location.search).get('v') ?? '', 10);
  return requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0;
}

export function PrototypePicker(): React.JSX.Element | null {
  const [active, setActive] = useState<number>(readRequestedVariant);
  const [mountKey, setMountKey] = useState(0);
  const [ready, setReady] = useState(false);

  const pickerRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemsRef = useRef<HTMLButtonElement[]>([]);
  const activeRef = useRef(active);
  activeRef.current = active;

  const moveHighlight = useCallback((): void => {
    const el = itemsRef.current[activeRef.current];
    const highlight = highlightRef.current;
    if (!el || !highlight) return;
    highlight.style.width = `${el.offsetWidth}px`;
    highlight.style.transform = `translateX(${el.offsetLeft}px)`;
  }, []);

  const setActiveVariant = useCallback(
    (index: number): void => {
      if (index < 0 || index >= VARIANTS.length) return;
      activeRef.current = index;
      setActive(index);
      // Always re-mount, even when re-selecting the current variant, so entrance animations re-run.
      setMountKey((key) => key + 1);

      const url = new URL(window.location.href);
      url.searchParams.set('v', String(index + 1));
      window.history.replaceState(null, '', url);
    },
    [],
  );

  const replay = useCallback((): void => {
    setMountKey((key) => key + 1);
  }, []);

  // Highlight follows active item; re-measure after render.
  useLayoutEffect(() => {
    moveHighlight();
  }, [active, moveHighlight]);

  // Enable the slide only after first paint, so load doesn't animate.
  useEffect(() => {
    let frame2 = 0;
    const frame1 = requestAnimationFrame(() => {
      frame2 = requestAnimationFrame(() => {
        setReady(true);
        moveHighlight();
      });
    });
    return () => {
      cancelAnimationFrame(frame1);
      cancelAnimationFrame(frame2);
    };
  }, [moveHighlight]);

  useEffect(() => {
    const onResize = (): void => moveHighlight();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [moveHighlight]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const num = parseInt(event.key, 10);
      if (num >= 1 && num <= VARIANTS.length) {
        setActiveVariant(num - 1);
        return;
      }
      if (event.key === 'ArrowRight') {
        setActiveVariant((activeRef.current + 1) % VARIANTS.length);
        return;
      }
      if (event.key === 'ArrowLeft') {
        setActiveVariant((activeRef.current - 1 + VARIANTS.length) % VARIANTS.length);
        return;
      }
      if (event.key === 'r' || event.key === 'R') {
        replay();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [setActiveVariant, replay]);

  const variant = VARIANTS[active];
  if (!variant) return null;

  return (
    <>
      <div className="proto-stage" key={`${active}-${mountKey}`}>
        {variant.render()}
      </div>
      <nav
        ref={pickerRef}
        className="proto-picker"
        aria-label="Prototype variants"
        data-ready={ready ? '' : undefined}
      >
        <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
        {VARIANTS.map((item, index) => (
          <button
            key={item.name}
            ref={(node) => {
              if (node) itemsRef.current[index] = node;
            }}
            type="button"
            className="proto-picker-item"
            data-active={index === active ? '' : undefined}
            aria-current={index === active ? 'true' : undefined}
            onClick={() => setActiveVariant(index)}
          >
            {item.name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button
          type="button"
          className="proto-picker-item proto-picker-replay"
          aria-label="Replay animation (R)"
          onClick={replay}
        >
          ↻
        </button>
      </nav>
    </>
  );
}
