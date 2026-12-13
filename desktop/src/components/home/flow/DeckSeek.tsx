import { useSyncExternalStore } from 'react';
import { getCurrentTime, getDuration, subscribe } from '../../../lib/audio';
import { formatTime } from '../../../lib/formatters';
import { WaveSeek } from '../../layout/player/WaveSeek';

export function DeckTime() {
  const now = useSyncExternalStore(subscribe, () => Math.floor(getCurrentTime()));
  const total = useSyncExternalStore(subscribe, getDuration);
  return (
    <span className="deck-time flex items-baseline gap-1.5 whitespace-nowrap text-[clamp(15px,1vw,17px)] font-medium tabular-nums tracking-[-0.02em] text-ink">
      {formatTime(now)}
      <span className="text-ink-50">/</span>
      {formatTime(total)}
    </span>
  );
}

function Time() {
  const now = useSyncExternalStore(subscribe, () => Math.floor(getCurrentTime()));
  const total = useSyncExternalStore(subscribe, getDuration);
  return (
    <span className="pointer-events-none absolute inset-0 z-[2] grid place-items-center">
      <span className="deck-time flex items-baseline gap-1.5 rounded-[10px] border px-[9px] py-1 text-[clamp(17px,1.1vw,20px)] font-medium tabular-nums tracking-[-0.02em] text-ink">
        {formatTime(now)}
        <span className="text-ink-50">/</span>
        {formatTime(total)}
      </span>
    </span>
  );
}

/**
 * Перемотка деки. В «таблетке» (withTime=false) время рисуется отдельно — рядом
 * с кнопками лайка и звука, а здесь остаётся только полоса.
 */
export function DeckSeek({ withTime = true }: { withTime?: boolean }) {
  return (
    <div data-ui="deck-seek" className="min-w-0 w-full">
      <WaveSeek capsule>{withTime ? <Time /> : null}</WaveSeek>
    </div>
  );
}

/**
 * Время по краям полосы (Studio deck): отдельные части, чтобы разметка была
 * [00:12] ———●——— [02:10] в ОДНУ строку с полосой. Фиксированная ширина
 * (ch-единицы + tabular-nums) — цифры не прыгают при смене трека.
 */
function formatSlotTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ss = s.toString().padStart(2, '0');
  return h > 0 ? `${h}:${m.toString().padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * Время по краям полосы (Studio deck): [0:00] ———●——— [25:28] в одну строку.
 * Слот шириной по самому длинному значению текущего трека (ch + 20px паддинга),
 * поэтому при проигрывании цифры не дёргаются; формат h:mm:ss только для >1 часа.
 */
function TimePart({ part }: { part: 'now' | 'total' }) {
  const now = useSyncExternalStore(subscribe, () => Math.floor(getCurrentTime()));
  const total = useSyncExternalStore(subscribe, getDuration);
  const chars = Math.max(formatSlotTime(0).length, formatSlotTime(total).length);
  return (
    <span
      data-ui={part === 'now' ? 'deck-time-now' : 'deck-time-total'}
      className="deck-time-pill shrink-0 px-[10px] text-center text-[length:var(--text-caption)] font-medium leading-none tabular-nums text-ink-50"
      style={{ minWidth: `calc(${chars}ch + 20px)`, flex: '0 0 auto' }}
    >
      {formatSlotTime(part === 'now' ? now : total)}
    </span>
  );
}

export function DeckTimeNow() {
  return <TimePart part="now" />;
}

export function DeckTimeTotal() {
  return <TimePart part="total" />;
}
