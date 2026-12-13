import React, { useEffect, useMemo, useRef } from 'react';
import { getCurrentTime, getDuration, seek, subscribe } from '../../../lib/audio';
import { type PerfMode, usePerfMode } from '../../../lib/perf';
import { downsample, useTrackWaveform } from '../../../lib/waveform';
import type { Track } from '../../../stores/player';

const BAR_COUNT = 160;
/** Во время перетаскивания аудио-перемотка шлётся не чаще одного раза за этот интервал. */
const DRAG_SEEK_MS = 100;

/** Rendered bars per mode (drawn twice: muted + accent layer). */
function barsForMode(mode: PerfMode): number {
  if (mode === 'light') return 64;
  if (mode === 'medium') return 120;
  return BAR_COUNT;
}

/** Decorative fallback pattern used during load / when SC has no waveform. */
function fallbackBars(count: number): number[] {
  const arr = new Array<number>(count);
  for (let i = 0; i < count; i++) {
    const x = i / count;
    const base = 0.35 + 0.28 * Math.sin(x * Math.PI * 2);
    const detail = 0.18 * Math.sin(x * Math.PI * 14 + 1.3);
    arr[i] = Math.max(0.22, Math.min(0.95, base + detail));
  }
  return arr;
}

/** Пишет долю прослушанного (0..1) в DOM: заливку волны и точку-курсор. */
function paintShare(root: HTMLDivElement | null, hint: HTMLDivElement | null, share: number) {
  const pct = `${Math.min(1, Math.max(0, share)) * 100}%`;
  if (root) root.style.setProperty('--sw-progress', pct);
  if (hint) hint.style.left = pct;
}

/** Рисует позицию из аудио-движка (audio:tick). */
function paintFromAudio(root: HTMLDivElement | null, hint: HTMLDivElement | null) {
  const duration = getDuration();
  paintShare(root, hint, duration > 0 ? getCurrentTime() / duration : 0);
}

/** Доля ширины под курсором, 0..1. */
function shareAt(el: HTMLDivElement, clientX: number): number {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}

interface Props {
  /** Track whose waveform to render; null → idle/fallback pattern. */
  track: Track | null;
  /** Whether `track` is the one currently loaded in the audio engine. */
  isCurrent: boolean;
}

/**
 * Progress-bearing waveform. Bars are drawn twice (muted + accent); the accent
 * layer is clipped by `--sw-progress` which we update via DOM refs on each
 * audio tick — no React re-renders while the track plays.
 *
 * Перетаскивание: прогресс рисуется из локальной доли под курсором (без
 * ожидания audio:tick), а сам `seek()` уходит в Rust не чаще `DRAG_SEEK_MS`.
 * Нажатие и отпускание перематывают точно: клик без движения — один seek,
 * drag — throttled-перемотка и финальная точная позиция на pointerup.
 */
export const LiveWaveform = React.memo(
  function LiveWaveform({ track, isCurrent }: Props) {
    const { data: samples, isLoading } = useTrackWaveform(track);
    const { mode } = usePerfMode();
    const barCount = barsForMode(mode);

    const bars = useMemo(() => {
      if (!samples) return fallbackBars(barCount);
      return downsample(samples.values, samples.height, barCount);
    }, [samples, barCount]);

    const rootRef = useRef<HTMLDivElement>(null);
    const hintRef = useRef<HTMLDivElement>(null);
    const accentRef = useRef<HTMLDivElement>(null);
    /** Идёт перетаскивание: прогресс рисуем от курсора, а не от audio:tick. */
    const dragRef = useRef(false);
    /** Текущая доля 0..1 под курсором во время drag. */
    const dragShareRef = useRef(0);
    /** Когда последний раз отправляли seek (performance.now()). */
    const lastSeekAtRef = useRef(0);
    /** Доля последнего отправленного seek; null — ещё не перематывали. */
    const seekedShareRef = useRef<number | null>(null);

    const seekShare = (share: number) => {
      const duration = getDuration();
      if (duration > 0) seek(share * duration);
      seekedShareRef.current = share;
    };

    useEffect(() => {
      if (!isCurrent) {
        dragRef.current = false;
        if (accentRef.current) accentRef.current.style.transition = '';
        paintShare(rootRef.current, hintRef.current, 0);
        return;
      }
      const paint = () => {
        if (dragRef.current) return;
        paintFromAudio(rootRef.current, hintRef.current);
      };
      paint();
      return subscribe(paint);
    }, [isCurrent]);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      // Второй палец во время drag не перехватывает управление.
      if (!isCurrent || e.button !== 0 || dragRef.current) return;
      dragRef.current = true;
      dragShareRef.current = shareAt(e.currentTarget, e.clientX);
      seekedShareRef.current = null;
      // Штатная 120-мс анимация заливки не должна догонять курсор при drag.
      if (accentRef.current) accentRef.current.style.transition = 'none';
      paintShare(rootRef.current, hintRef.current, dragShareRef.current);
      e.currentTarget.setPointerCapture(e.pointerId);
      // Нажатие/клик перематывает сразу; дальше drag идёт под троттлингом.
      seekShare(dragShareRef.current);
      lastSeekAtRef.current = performance.now();
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current) return;
      const share = shareAt(e.currentTarget, e.clientX);
      dragShareRef.current = share;
      // Визуал — мгновенно из локальной доли, без ожидания IPC.
      paintShare(rootRef.current, hintRef.current, share);
      const now = performance.now();
      if (now - lastSeekAtRef.current >= DRAG_SEEK_MS) {
        seekShare(share);
        lastSeekAtRef.current = now;
      }
    };

    const finishDrag = (commit: boolean) => {
      if (!dragRef.current) return;
      dragRef.current = false;
      if (accentRef.current) accentRef.current.style.transition = '';
      if (commit) {
        // Финальный точный seek: последний throttled-seek мог отставать.
        if (seekedShareRef.current !== dragShareRef.current) seekShare(dragShareRef.current);
      } else {
        paintFromAudio(rootRef.current, hintRef.current);
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragRef.current) {
        dragShareRef.current = shareAt(e.currentTarget, e.clientX);
        paintShare(rootRef.current, hintRef.current, dragShareRef.current);
        finishDrag(true);
      }
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
      finishDrag(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    };

    return (
      <div
        data-ui="waveform"
        ref={rootRef}
        className={`sw-bars relative w-full h-16 touch-none ${isCurrent ? 'cursor-pointer' : 'cursor-default'}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={() => finishDrag(false)}
      >
        <div className="sw-layer-muted absolute inset-0 flex items-center gap-[2px]">
          {bars.map((v, i) => (
            <div key={i} className="sw-bar flex-1" style={{ height: `${v * 100}%` }} />
          ))}
        </div>
        <div ref={accentRef} className="sw-layer-accent absolute inset-0 flex items-center gap-[2px]">
          {bars.map((v, i) => (
            <div key={i} className="sw-bar flex-1" style={{ height: `${v * 100}%` }} />
          ))}
        </div>
        {isLoading && (
          <div
            className="absolute inset-0 pointer-events-none"
            aria-hidden
            style={{
              backgroundImage:
                'linear-gradient(90deg, transparent 0%, rgb(var(--ink) / 0.05) 50%, transparent 100%)',
              backgroundSize: '200% 100%',
              animation: 'shimmer 1.8s ease-in-out infinite',
            }}
          />
        )}
        {isCurrent && (
          <div
            ref={hintRef}
            className="absolute top-0 bottom-0 w-[2px] pointer-events-none rounded-full"
            style={{
              left: '0%',
              background: 'var(--color-accent)',
              boxShadow: '0 0 8px var(--color-accent-glow), 0 0 16px var(--color-accent-glow)',
            }}
          />
        )}
      </div>
    );
  },
  (prev, next) => prev.track?.urn === next.track?.urn && prev.isCurrent === next.isCurrent,
);
