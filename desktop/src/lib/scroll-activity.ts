import { useCallback, useEffect, useRef, useState } from 'react';

let lastMainScrollAt = 0;

/**
 * Mark that the main scroll container just scrolled.
 * Zero React state, zero DOM attribute mutations — just a timestamp.
 */
export function markMainScrolling(): void {
  lastMainScrollAt = performance.now();
}

/**
 * Returns true while `[data-ui="main"]` is actively scrolling (or just stopped).
 * Used by list rows to avoid mounting hover-only buttons / dnd-kit hooks
 * on rows merely flying under a stationary cursor during wheel scroll.
 */
export function isMainScrolling(windowMs = 120): boolean {
  return performance.now() - lastMainScrollAt < windowMs;
}

/**
 * Instant hover when stationary (0 ms delay), deferred while the main list is
 * actively scrolling so rows passing under a stationary cursor never trigger
 * React state updates or mount heavy action buttons / dnd-kit hooks.
 */
export function useScrollSafeHover(delayMs = 120) {
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const onEnter = useCallback(() => {
    clearTimer();
    if (!isMainScrolling(delayMs)) {
      setHovered(true);
      return;
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setHovered(true);
    }, delayMs);
  }, [clearTimer, delayMs]);

  const onLeave = useCallback(() => {
    clearTimer();
    setHovered(false);
  }, [clearTimer]);

  return { hovered, onEnter, onLeave };
}
