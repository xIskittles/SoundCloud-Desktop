import * as Slider from '@radix-ui/react-slider';
import { Gauge } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useIsMobileLayout } from '../../../lib/mobile-layout';
import { formatRate } from '../../../lib/sound/live';
import { useWheelStep } from '../../../lib/useWheelStep';
import {
  PLAYBACK_RATE_MAX,
  PLAYBACK_RATE_MIN,
  PLAYBACK_RATE_STEP,
  usePlayerStore,
} from '../../../stores/player';

export const PlaybackRateSlider = React.memo(() => {
  const { t } = useTranslation();
  const isMobile = useIsMobileLayout();
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const setPlaybackRate = usePlayerStore((s) => s.setPlaybackRate);
  const resetPlaybackRate = usePlayerStore((s) => s.resetPlaybackRate);
  const isDefault = Math.abs(playbackRate - 1) < 0.001;
  const sliderRef = React.useRef<HTMLSpanElement>(null);
  useWheelStep(sliderRef, (direction) =>
    setPlaybackRate(playbackRate + direction * PLAYBACK_RATE_STEP),
  );

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => {
          if (!isDefault) resetPlaybackRate();
        }}
        title={isDefault ? t('player.playbackSpeed') : t('player.playbackSpeedReset')}
        aria-label={t('player.playbackSpeed')}
        className={`flex ${
          isMobile ? 'min-h-[44px] min-w-[44px] size-11' : 'size-7'
        } shrink-0 items-center justify-center rounded-full transition-colors ${
          isDefault ? 'cursor-default text-ink-45' : 'cursor-pointer text-ink hover:bg-ink/[0.08]'
        }`}
      >
        <Gauge size={14} />
      </button>
      <Slider.Root
        ref={sliderRef}
        className="group/rate relative flex h-5 flex-1 cursor-pointer select-none touch-none items-center"
        aria-label={t('player.playbackSpeed')}
        value={[playbackRate]}
        min={PLAYBACK_RATE_MIN}
        max={PLAYBACK_RATE_MAX}
        step={PLAYBACK_RATE_STEP}
        onDoubleClick={resetPlaybackRate}
        onValueChange={([v]) => setPlaybackRate(v)}
      >
        <Slider.Track className="relative h-[3px] grow rounded-full bg-ink/[0.12]">
          <Slider.Range className="absolute h-full rounded-full bg-ink/60" />
        </Slider.Track>
        <Slider.Thumb className="block h-2.5 w-2.5 rounded-full bg-[#f5f5f7] scale-0 opacity-0 transition-[transform,opacity] duration-150 group-hover/rate:scale-100 group-hover/rate:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink/70" />
      </Slider.Root>
      <button
        type="button"
        title={isDefault ? t('player.playbackSpeed') : t('player.playbackSpeedReset')}
        onClick={() => {
          if (!isDefault) resetPlaybackRate();
        }}
        className={`w-[36px] shrink-0 text-right text-[11px] font-medium tabular-nums transition-colors ${
          isDefault ? 'cursor-default text-ink-45' : 'cursor-pointer text-ink hover:text-ink-80'
        }`}
      >
        {formatRate(playbackRate)}
      </button>
    </div>
  );
});
