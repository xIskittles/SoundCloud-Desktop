import { useEffect, useRef } from 'react';
import { getCurrentTime, getDuration, seek, subscribe } from '../../lib/audio';
import { durLong, formatTime } from '../../lib/formatters';

/**
 * Обычная полоса прогресса в стиле SoundCloud: тонкая линия,
 * заливка проигранного, время по краям. Без волны и реакций.
 */
export function TrackProgress({
  isCurrent,
  durationMs,
}: {
  isCurrent: boolean;
  durationMs: number;
}) {
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const totalMs = isCurrent && getDuration() > 0 ? getDuration() * 1000 : durationMs;

  useEffect(() => {
    const total = isCurrent && getDuration() > 0 ? getDuration() * 1000 : durationMs;
    const paint = () => {
      const t = isCurrent ? getCurrentTime() * 1000 : 0;
      const frac = total > 0 ? Math.min(1, Math.max(0, t / total)) : 0;
      if (fillRef.current) fillRef.current.style.width = `${frac * 100}%`;
      if (elapsedRef.current) elapsedRef.current.textContent = durLong(Math.floor(t));
    };
    paint();
    if (!isCurrent) return;
    return subscribe(paint);
  }, [isCurrent, durationMs]);

  const seekTo = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    seek((frac * totalMs) / 1000);
  };

  return (
    <div className="mt-4">
      <div
        onClick={seekTo}
        className="group relative flex h-3 cursor-pointer items-center"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={Math.round(totalMs / 1000)}
        aria-valuenow={0}
        tabIndex={0}
      >
        <div className="absolute inset-x-0 h-[2px] rounded-full bg-ink/15" />
        <div
          ref={fillRef}
          className="absolute left-0 h-[2px] rounded-full bg-accent"
          style={{ width: '0%' }}
        >
          {/* Точка едет вместе с заливкой: hidden в покое, видна на hover/focus. */}
          <span className="absolute -right-1.5 top-1/2 hidden size-3 -translate-y-1/2 rounded-full bg-ink group-hover:block group-focus-visible:block" />
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-ink-40">
        <span ref={elapsedRef}>0:00</span>
        <span>{formatTime(totalMs)}</span>
      </div>
    </div>
  );
}
