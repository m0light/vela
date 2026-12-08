import { useEffect, useRef } from 'react';

type BackHandler = () => void;

/**
 * Overlays register while they are open; the last registration wins. This is
 * the renderer half of Android's back gesture: `MainActivity` asks
 * `window.__velaHandleBack` before it touches WebView history, so a player,
 * sheet or dialog closes before the route underneath navigates.
 *
 * The stack never leaves the renderer. Keeping it here instead of pushing
 * history entries means a back press closes the top overlay without leaving a
 * stale entry for the next forward gesture.
 */
const handlers: BackHandler[] = [];

export function pushBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index !== -1) handlers.splice(index, 1);
  };
}

/** Returns true when a mounted overlay consumed the back press. */
export function handleBack(): boolean {
  const handler = handlers[handlers.length - 1];
  if (handler === undefined) return false;
  handler();
  return true;
}

/**
 * Exposes the stack to the Android shell. `MainActivity` evaluates this global
 * synchronously and falls back to WebView history when it returns false.
 */
export function installBackHandlerBridge(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.__velaHandleBack = handleBack;
  return () => {
    if (window.__velaHandleBack === handleBack) delete window.__velaHandleBack;
  };
}

/** Runs `handler` while `active`; the latest active registration handles back. */
export function useBackHandler(active: boolean, handler: BackHandler): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => handlerRef.current());
  }, [active]);
}
