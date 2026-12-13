import * as Slider from '@radix-ui/react-slider';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import { volume1Icon16, volume2Icon16, volumeXIcon16 } from '../../lib/icons';
import { useWheelStep } from '../../lib/useWheelStep';
import { clampVolume, VOLUME_MAX, VOLUME_SNAP_POINTS } from '../../lib/volume';
import { usePlayerStore } from '../../stores/player';
import { playerBtn } from './player/button-class';
import { useVolumeDrag } from './useVolumeDrag';

const VOLUME_TICKS = VOLUME_SNAP_POINTS.filter((point) => point < VOLUME_MAX);

function stepVolume(direction: 1 | -1) {
  const { volume, setVolume } = usePlayerStore.getState();
  setVolume(clampVolume(volume + direction));
}

export function VolumeArea({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  useWheelStep(ref, stepVolume);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

const VolumeTip = React.memo(
  ({ volume, fine, vertical }: { volume: number; fine: boolean; vertical: boolean }) => {
    const { t } = useTranslation();
    return (
      <span
        className={`pointer-events-none absolute z-10 flex items-center gap-1 whitespace-nowrap rounded-lg border bg-surface/96 px-1.5 py-0.5 text-[10px] font-medium tabular-nums shadow-[0_8px_24px_rgb(var(--shade)/calc(0.5*var(--shade-alpha)))] ${
          vertical
            ? 'left-full top-1/2 ml-2.5 -translate-y-1/2'
            : 'bottom-full left-1/2 mb-2.5 -translate-x-1/2'
        } ${fine ? 'border-accent/40 text-accent' : 'border-ink/[0.10]'} ${
          volume > 100 ? 'text-bad' : fine ? '' : 'text-ink-85'
        }`}
      >
        {volume}%
        {fine && (
          <span className="text-[9px] font-normal uppercase tracking-wide text-accent/80">
            {t('player.volumeFine')}
          </span>
        )}
      </span>
    );
  },
);

export const VolumeSlider = React.memo(
  ({
    className = '',
    orientation = 'horizontal',
  }: {
    className?: string;
    orientation?: 'horizontal' | 'vertical';
  }) => {
    const { t } = useTranslation();
    const { volume, resetVolume } = usePlayerStore(
      useShallow((s) => ({ volume: s.volume, resetVolume: s.resetVolume })),
    );
    const vertical = orientation === 'vertical';
    const { rootRef, dragging, fine, onValueChange, rootHandlers } = useVolumeDrag(vertical);
    const isOver100 = volume > 100;

    return (
      <div className={`relative ${className}`}>
        <Slider.Root
          ref={rootRef}
          aria-label={t('player.volume')}
          data-ui="volume"
          onDoubleClick={resetVolume}
          className={`relative flex items-center cursor-pointer group select-none touch-none ${
            vertical ? 'flex-col h-full w-5' : 'h-5 w-full'
          }`}
          orientation={orientation}
          value={[volume]}
          max={VOLUME_MAX}
          step={1}
          title={dragging ? undefined : `${t('player.volumeHint')}\n${t('player.volumeResetHint')}`}
          onValueChange={onValueChange}
          {...rootHandlers}
          onKeyDown={(e) => {
            if (
              e.key === 'ArrowLeft' ||
              e.key === 'ArrowRight' ||
              e.key === 'ArrowUp' ||
              e.key === 'ArrowDown'
            ) {
              e.preventDefault();
            }
          }}
        >
          <Slider.Track
            className={`relative grow rounded-full bg-ink/[0.08] ${
              vertical ? 'w-[3px]' : 'h-[3px]'
            }`}
          >
            <Slider.Range
              className={`absolute rounded-full ${vertical ? 'w-full' : 'h-full'} ${
                isOver100 ? 'bg-amber-400/80' : 'bg-ink/60'
              }`}
            />
          </Slider.Track>
          <Slider.Thumb
            className={`relative block w-2.5 h-2.5 rounded-full transition-[transform,opacity] duration-150 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              dragging
                ? 'scale-100 opacity-100'
                : 'scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100'
            } ${fine ? 'ring-2 ring-accent/50' : ''} ${isOver100 ? 'bg-amber-400' : 'bg-ink'}`}
          >
            {dragging && <VolumeTip volume={volume} fine={fine} vertical={vertical} />}
          </Slider.Thumb>
        </Slider.Root>
        {VOLUME_TICKS.map((point) => {
          const offset = `${(point / VOLUME_MAX) * 100}%`;
          return (
            <div
              key={point}
              style={vertical ? { bottom: offset } : { left: offset }}
              className={`absolute pointer-events-none ${point === 100 ? 'bg-ink/20' : 'bg-ink/10'} ${
                vertical
                  ? 'left-1/2 -translate-x-1/2 translate-y-1/2 h-px w-[3px]'
                  : 'top-1/2 -translate-y-1/2 -translate-x-1/2 h-[3px] w-px'
              }`}
            />
          );
        })}
      </div>
    );
  },
);

export const ControlVolumeBtn = React.memo(
  ({ size = 'default' }: { size?: 'default' | 'sm' | 'player' }) => {
    const { volume, volumeBeforeMute, setVolume } = usePlayerStore(
      useShallow((s) => ({
        volume: s.volume,
        volumeBeforeMute: s.volumeBeforeMute,
        setVolume: s.setVolume,
      })),
    );
    const { t } = useTranslation();
    const s = size === 'sm' ? 'w-9 h-9' : 'w-10 h-10';
    return (
      <button
        type="button"
        onClick={() => setVolume(volume > 0 ? 0 : volumeBeforeMute)}
        title={t('player.volume')}
        aria-label={t('player.volume')}
        className={
          size === 'player'
            ? playerBtn(volume === 0)
            : `${s} rounded-full flex items-center justify-center transition-[color,background-color,transform] duration-150 ease-[var(--ease-apple)] cursor-pointer hover:bg-ink/[0.04] ${
                volume === 0 ? 'text-accent' : 'text-ink-40 hover:text-ink-70'
              }`
        }
      >
        {volume === 0 ? volumeXIcon16 : volume < 50 ? volume1Icon16 : volume2Icon16}
      </button>
    );
  },
);

export const VolumeLabel = React.memo(({ className = 'text-right' }: { className?: string }) => {
  const { t } = useTranslation();
  const { volume, setVolume } = usePlayerStore(
    useShallow((s) => ({ volume: s.volume, setVolume: s.setVolume })),
  );
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(String(volume));
  const tone = volume > 100 ? 'text-bad/70 hover:text-bad' : 'text-ink-40 hover:text-ink-70';

  React.useEffect(() => {
    setDraft(String(volume));
  }, [volume]);

  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    if (Number.isFinite(parsed)) setVolume(clampVolume(parsed));
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        min={0}
        max={VOLUME_MAX}
        step={1}
        inputMode="numeric"
        aria-label={t('player.volumePercent')}
        value={draft}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            setDraft(String(volume));
            setEditing(false);
          }
        }}
        className={`h-4 w-[34px] shrink-0 bg-transparent text-center text-[length:var(--text-caption)] tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${tone}`}
      />
    );
  }

  return (
    <button
      type="button"
      title={t('player.volumeType')}
      aria-label={t('player.volumeType')}
      onClick={() => {
        setDraft(String(volume));
        setEditing(true);
      }}
      className={`text-[length:var(--text-caption)] tabular-nums w-[34px] shrink-0 cursor-text transition-colors ${className} ${tone}`}
    >
      {volume}%
    </button>
  );
});

/**
 * t220: СЂСѓС‡РЅРѕР№ РІРµСЂС‚РёРєР°Р»СЊРЅС‹Р№ СЃР»Р°Р№РґРµСЂ РґР»СЏ РїРѕРїРѕРІРµСЂР° РіСЂРѕРјРєРѕСЃС‚Рё.
 * Radix-СЂР°Р·РјРµС‚РєР° РЅРµ РїРѕРґРґР°РІР°Р»Р°СЃСЊ РЅР°С€РёРј CSS-СЃРµР»РµРєС‚РѕСЂР°Рј, РїРѕСЌС‚РѕРјСѓ СЂРёСЃСѓРµРј СЃР°РјРё:
 * С‚СЂРµРє + Р·Р°Р»РёРІРєР° (РІСЃРµРіРґР°) + thumb (С‚РѕР»СЊРєРѕ hover/focus/РґСЂР°Рі).
 */
const VerticalVolumeSlider = React.memo(() => {
  const { t } = useTranslation();
  const { volume, setVolume, resetVolume } = usePlayerStore(
    useShallow((s) => ({ volume: s.volume, setVolume: s.setVolume, resetVolume: s.resetVolume })),
  );
  const [dragging, setDragging] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  // t226: С€РєР°Р»Р° СЂР°СЃСЃС‡РёС‚Р°РЅР° РЅР° VOLUME_MAX (200%), РєР°Рє Сѓ РіРѕСЂРёР·РѕРЅС‚Р°Р»СЊРЅРѕРіРѕ СЃР»Р°Р№РґРµСЂР°.
  const pct = Math.max(0, Math.min(100, (volume / VOLUME_MAX) * 100));
  const isOver100 = volume > 100;

  const applyFromEvent = (clientY: number) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const share = 1 - (clientY - rect.top) / rect.height;
    setVolume(clampVolume(Math.round(share * VOLUME_MAX)));
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={t('player.volume')}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={VOLUME_MAX}
      aria-valuenow={Math.round(pct)}
      data-ui="vol-slider"
      data-dragging={dragging ? 'true' : undefined}
      title={`${t('player.volumeHint')}\n${t('player.volumeResetHint')}`}
      className="group relative h-[110px] w-5 cursor-pointer touch-none select-none outline-none"
      onDoubleClick={resetVolume}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        applyFromEvent(event.clientY);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) applyFromEvent(event.clientY);
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        setDragging(false);
      }}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 5 : 1;
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
          event.preventDefault();
          setVolume(clampVolume(volume + step));
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
          event.preventDefault();
          setVolume(clampVolume(volume - step));
        } else if (event.key === 'Home') {
          event.preventDefault();
          setVolume(0);
        } else if (event.key === 'End') {
          event.preventDefault();
          setVolume(VOLUME_MAX);
        }
      }}
    >
      {/* трек */}
      <span className="pointer-events-none absolute inset-y-0 left-1/2 w-[4px] -translate-x-1/2 rounded-full bg-white/[0.14]" />
      {/* насечки — 50/100/150% */}
      {[
        { at: 25, point: 50 },
        { at: 50, point: 100 },
        { at: 75, point: 150 },
      ].map(({ at, point }) => (
        <span
          key={point}
          aria-hidden
          className={`pointer-events-none absolute left-1/2 w-[4px] -translate-x-1/2 rounded-full ${
            point === 100 ? 'h-[2px] bg-white/30' : 'h-px bg-white/15'
          }`}
          style={{ bottom: `${at}%`, zIndex: 1 }}
        />
      ))}
      {/* заливка уровня */}
      <span
        className={`pointer-events-none absolute bottom-0 left-1/2 w-[4px] -translate-x-1/2 rounded-full ${isOver100 ? 'bg-amber-400/90' : 'bg-[#f5f5f7]'}`}
        style={{ height: `${pct}%`, zIndex: 2 }}
      />
      {/* ползунок */}
      <span
        className={`pointer-events-none absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full transition-[opacity,transform] duration-150 ${
          isOver100 ? 'bg-amber-400' : 'bg-white'
        } ${dragging ? 'scale-100 opacity-100' : 'scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100'}`}
        style={{ bottom: `${pct}%`, zIndex: 3 }}
      />
    </div>
  );
});

export const VolumeFlyout = React.memo(() => (
  <VolumeArea className="npb-vol">
    <ControlVolumeBtn size="player" />
    <div className="npb-vol-pop">
      <div className="npb-vol-card flex flex-col items-center gap-2.5 rounded-[18px] border border-white/[0.08] bg-[rgb(16_16_20/0.92)] px-2.5 py-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.07),0_16px_40px_rgb(0_0_0/0.55)]">
        <VolumeLabel className="text-center font-semibold !text-white/75" />
        <VerticalVolumeSlider />
      </div>
    </div>
  </VolumeArea>
));
