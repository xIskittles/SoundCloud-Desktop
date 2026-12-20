import { useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getCurrentTime, getDuration, subscribe } from '../../lib/audio';
import { art } from '../../lib/formatters';
import { Heart, ListMusic, Music, Pause, Play } from '../../lib/icons';
import { setTrackLiked } from '../../lib/like-toggle';
import { useLiked } from '../../lib/likes';
import { isLocalUrn } from '../../lib/local-library';
import { useArtistDisplay, useDisplayTitle } from '../../lib/track-display';
import { type Track, usePlayerStore } from '../../stores/player';

interface MobileMiniPlayerProps {
  onOpenPlayer: () => void;
  onQueueToggle: () => void;
  queueOpen: boolean;
}

const MiniPlayerBody = React.memo(function MiniPlayerBody({
  track,
  onOpenPlayer,
  onQueueToggle,
  queueOpen,
}: {
  track: Track;
  onOpenPlayer: () => void;
  onQueueToggle: () => void;
  queueOpen: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const liked = useLiked(track.urn);
  const displayTitle = useDisplayTitle(track);
  const artistDisplay = useArtistDisplay(track);
  const artwork = art(track.artwork_url || track.user?.avatar_url, 't200x200');
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const paint = () => {
      const el = progressRef.current;
      if (!el) return;
      const total = getDuration();
      const ratio = total > 0 ? Math.max(0, Math.min(1, getCurrentTime() / total)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    };
    paint();
    return subscribe(paint);
  }, []);

  const onLikeClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      void setTrackLiked(qc, track, !liked);
    },
    [qc, track, liked],
  );

  const remote = !isLocalUrn(track.urn);

  return (
    <div
      data-ui="mobile-mini-player"
      className="fixed right-2 left-2 z-[41] overflow-hidden rounded-[16px] bg-[rgb(var(--surface))]"
      style={{
        bottom: 'calc(56px + env(safe-area-inset-bottom, 0px) + 6px)',
      }}
    >
      <div className="flex h-[58px] items-center gap-2 px-2">
        <button
          type="button"
          onClick={onOpenPlayer}
          aria-label={t('mobile.openPlayer')}
          className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[8px] text-left"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-[var(--surface-ctrl)]">
            {artwork ? (
              <img src={artwork} alt="" decoding="async" className="h-full w-full object-cover" />
            ) : (
              <Music size={18} className="text-ink-35" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-ink">
              {displayTitle}
            </p>
            <p className="mt-0.5 truncate text-[11.5px] leading-tight text-ink-55">
              {artistDisplay.primary}
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          {remote && (
            <button
              type="button"
              onClick={onLikeClick}
              aria-label={liked ? t('mobile.unlike') : t('mobile.like')}
              aria-pressed={liked}
              className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] transition-colors ${
                liked ? 'text-[var(--color-accent)]' : 'text-ink-55 hover:text-ink'
              }`}
            >
              <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            onClick={onQueueToggle}
            aria-label={t('mobile.queue')}
            aria-pressed={queueOpen}
            className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] transition-colors ${
              queueOpen ? 'text-[var(--color-accent)]' : 'text-ink-55 hover:text-ink'
            }`}
          >
            <ListMusic size={18} />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? t('track.pause') : t('track.play')}
            data-ui="play-button"
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)] transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            {isPlaying ? (
              <Pause size={17} fill="currentColor" strokeWidth={0} />
            ) : (
              <Play size={17} fill="currentColor" strokeWidth={0} className="ml-0.5" />
            )}
          </button>
        </div>
      </div>

      <div className="h-[2px] w-full overflow-hidden bg-ink/[0.12]" aria-hidden="true">
        <div
          ref={progressRef}
          className="h-full w-full origin-left bg-[var(--color-accent)]"
          style={{ transform: 'scaleX(0)', willChange: 'transform' }}
        />
      </div>
    </div>
  );
});

export const MobileMiniPlayer = React.memo(function MobileMiniPlayer(props: MobileMiniPlayerProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  if (!currentTrack) return null;
  return <MiniPlayerBody key={currentTrack.urn} track={currentTrack} {...props} />;
});
