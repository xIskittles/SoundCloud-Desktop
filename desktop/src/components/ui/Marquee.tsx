import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../lib/reduced-motion';

interface Props {
  children: ReactNode;
  label: string;
  className?: string;
  durationSec?: number;
  delaySec?: number;
  gapPx?: number;
  hold?: boolean;
}

function useOverflow(label: string) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const copyRef = useRef<HTMLSpanElement>(null);
  const [metrics, setMetrics] = useState({ overflow: false, copyWidth: 0 });
  useLayoutEffect(() => {
    const root = rootRef.current;
    const copy = copyRef.current;
    if (!root || !copy) return;
    const measure = () => {
      const rootW = root.clientWidth;
      const copyW = copy.scrollWidth;
      const nextOverflow = rootW > 0 && copyW > rootW + 2;
      setMetrics((prev) =>
        prev.overflow === nextOverflow && Math.abs(prev.copyWidth - copyW) < 2
          ? prev
          : { overflow: nextOverflow, copyWidth: copyW },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(copy);
    return () => observer.disconnect();
  }, [label]);
  return { rootRef, copyRef, ...metrics };
}

export function Marquee({
  children,
  label,
  className = '',
  durationSec = 8,
  delaySec = 0,
  gapPx = 36,
  hold = true,
}: Props) {
  const { rootRef, copyRef, overflow, copyWidth } = useOverflow(label);
  const reduced = useReducedMotion();
  // Fork: в light-режиме бегущая строка не крутится.
  const moving = overflow && !reduced;
  // Постоянная комфортная скорость (~38 px/сек) вне зависимости от длины названия.
  const speedDuration = copyWidth > 0 ? (copyWidth + gapPx) / 38 : durationSec;
  const effectiveDuration = Math.max(durationSec, Math.round(speedDuration * 10) / 10);
  const style = {
    '--marquee-gap': `${gapPx}px`,
    '--marquee-duration': `${effectiveDuration}s`,
    '--marquee-delay': `${delaySec}s`,
  } as CSSProperties;

  return (
    <span
      ref={rootRef}
      data-ui="marquee"
      data-overflow={overflow}
      data-moving={moving}
      title={overflow && !moving ? label : undefined}
      className={`block min-w-0 max-w-full overflow-hidden whitespace-nowrap ${className}`}
    >
      <span
        key={label}
        data-running={moving}
        data-hold={hold}
        style={style}
        className={moving ? 'marquee-track' : 'block max-w-full overflow-hidden text-ellipsis whitespace-nowrap'}
      >
        <span
          ref={copyRef}
          className={
            moving
              ? 'inline-block shrink-0 whitespace-nowrap'
              : 'inline-block max-w-full overflow-hidden text-ellipsis align-bottom whitespace-nowrap'
          }
        >
          {children}
        </span>
        {moving && (
          <span aria-hidden inert className="inline-block shrink-0 whitespace-nowrap">
            {children}
          </span>
        )}
      </span>
    </span>
  );
}
