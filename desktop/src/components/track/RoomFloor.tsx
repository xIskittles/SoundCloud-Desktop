import React, { useEffect, useRef } from 'react';
import { usePlayingCopy } from '../../lib/alt-upload';
import { getCurrentTime, subscribe } from '../../lib/audio';
import { durLong } from '../../lib/formatters';
import type { Track } from '../../stores/player';
import { LiveWaveform } from '../music/soundwave/waveform';

export const RoomFloor = React.memo(function RoomFloor({
  track,
  isCurrent,
}: {
  track: Track;
  isCurrent: boolean;
  comments?: unknown;
  onSeek?: (seconds: number) => void;
}) {
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const playingCopy = usePlayingCopy(track.urn);
  const copy = isCurrent ? playingCopy : null;

  useEffect(() => {
    if (!isCurrent) {
      if (elapsedRef.current) elapsedRef.current.textContent = '0:00';
      return;
    }
    const paint = () => {
      if (elapsedRef.current)
        elapsedRef.current.textContent = durLong(Math.floor(getCurrentTime() * 1000));
    };
    paint();
    return subscribe(paint);
  }, [isCurrent]);

  return (
    <div className="relative w-full">
      <LiveWaveform track={track} isCurrent={isCurrent} />
      <div className="mt-2.5 flex items-center justify-between px-0.5 text-[11px] tabular-nums text-ink-40">
        <span ref={elapsedRef}>0:00</span>
        <span>{durLong((copy ?? track).duration)}</span>
      </div>
    </div>
  );
});
