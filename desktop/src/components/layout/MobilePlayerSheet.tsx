import { useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { getCurrentTime, getDuration, handlePrev, seek, subscribe } from '../../lib/audio';
import { art, formatTime } from '../../lib/formatters';
import {
  ChevronDown,
  Heart,
  ListMusic,
  ListPlus,
  MessageCircle,
  MicVocal,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from '../../lib/icons';
import { setTrackLiked } from '../../lib/like-toggle';
import { useLiked } from '../../lib/likes';
import { isLocalUrn } from '../../lib/local-library';
import { useScheme } from '../../lib/scheme';
import { useArtistLinkItems, useDisplayTitle } from '../../lib/track-display';
import { useAddToPlaylistRequest } from '../../stores/add-to-playlist';
import { useLyricsStore } from '../../stores/lyrics';
import { type Track, usePlayerStore } from '../../stores/player';
import { ArtistNameLinks } from '../music/ArtistNameLinks';
import { LyricsBackdrop, useArtworkColor } from '../music/lyrics/LyricsBackdrop';

interface MobilePlayerSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenQueue: () => void;
}

const SheetBody = React.memo(function SheetBody({
  track,
  onClose,
  onOpenQueue,
}: {
  track: Track;
  onClose: () => void;
  onOpenQueue: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const scheme = useScheme();
  const artwork500 = art(track.artwork_url || track.user?.avatar_url, 't500x500');
  const artworkColor = useArtworkColor(track.artwork_url ?? track.user?.avatar_url ?? null);
  const displayTitle = useDisplayTitle(track);
  const artistLinks = useArtistLinkItems(track);
  const liked = useLiked(track.urn);
  const requestAddToPlaylist = useAddToPlaylistRequest((s) => s.request);
  const openLyricsPanel = useLyricsStore((s) => s.openPanel);

  const { isPlaying, shuffle, repeat, togglePlay, next, toggleShuffle, toggleRepeat } =
    usePlayerStore(
      useShallow((s) => ({
        isPlaying: s.isPlaying,
        shuffle: s.shuffle,
        repeat: s.repeat,
        togglePlay: s.togglePlay,
        next: s.next,
        toggleShuffle: s.toggleShuffle,
        toggleRepeat: s.toggleRepeat,
      })),
    );

  const duration = useSyncExternalStore(subscribe, () => Math.floor(getDuration()));

  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartYRef = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);

  const seekTrackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const scrubbingRef = useRef(false);
  const scrubTimeRef = useRef(0);

  const paintSeek = useCallback((seconds: number) => {
    const total = getDuration();
    const ratio = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${ratio})`;
    if (thumbRef.current) thumbRef.current.style.left = `${ratio * 100}%`;
    if (elapsedRef.current) elapsedRef.current.textContent = formatTime(seconds);
    if (seekTrackRef.current) {
      seekTrackRef.current.setAttribute('aria-valuenow', String(Math.round(seconds)));
    }
  }, []);

  useEffect(() => {
    paintSeek(getCurrentTime());
    return subscribe(() => {
      if (scrubbingRef.current) return;
      paintSeek(getCurrentTime());
    });
  }, [paintSeek]);

  const timeFromClientX = (clientX: number) => {
    const rect = seekTrackRef.current?.getBoundingClientRect();
    const total = getDuration();
    if (!rect || rect.width <= 0 || total <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * total;
  };

  const onSeekDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (getDuration() <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    const secs = timeFromClientX(e.clientX);
    scrubTimeRef.current = secs;
    paintSeek(secs);
  };

  const onSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    const secs = timeFromClientX(e.clientX);
    scrubTimeRef.current = secs;
    paintSeek(secs);
  };

  const finishSeek = (commit: boolean) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    if (commit) seek(scrubTimeRef.current);
    else paintSeek(getCurrentTime());
  };

  const onSheetDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartYRef.current = e.clientY;
    dragOffsetRef.current = 0;
    if (sheetRef.current) sheetRef.current.style.transition = 'none';
  };

  const onSheetDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || !sheetRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartYRef.current);
    dragOffsetRef.current = dy;
    sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
  };

  const onSheetDragEnd = () => {
    if (dragStartYRef.current === null) return;
    const dy = dragOffsetRef.current;
    dragStartYRef.current = null;
    dragOffsetRef.current = 0;
    if (dy > 96) {
      onClose();
      return;
    }
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)';
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const remote = !isLocalUrn(track.urn);

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('player.nowPlaying')}
      data-ui="mobile-player-sheet"
      className="fixed inset-0 z-[65] flex flex-col overflow-hidden bg-[rgb(var(--paper))]"
      style={{
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <LyricsBackdrop artworkSrc={scheme === 'white' ? null : artwork500} color={artworkColor} />

      <div
        className="relative z-10 shrink-0 touch-none select-none pt-2"
        onPointerDown={onSheetDragStart}
        onPointerMove={onSheetDragMove}
        onPointerUp={onSheetDragEnd}
        onPointerCancel={onSheetDragEnd}
      >
        <div
          className="mx-auto mb-1 h-1 w-9 rounded-full bg-ink/20"
          aria-hidden="true"
          title={t('mobile.swipeDownHint')}
        />
        <div className="flex h-12 items-center justify-between px-3">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('mobile.closePlayer')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink-75 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
          >
            <ChevronDown size={22} />
          </button>
          <span className="min-w-0 truncate px-2 text-[12px] font-semibold tracking-wide text-ink-60 uppercase">
            {t('player.nowPlaying')}
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQueue();
            }}
            aria-label={t('mobile.queue')}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink-75 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
          >
            <ListMusic size={19} />
          </button>
        </div>
      </div>

      <div
        className="relative z-10 flex min-h-0 flex-1 flex-col justify-between px-5 pt-2 pb-5"
        style={{ isolation: 'isolate' }}
      >
        <div className="flex min-h-0 flex-1 items-center justify-center py-2">
          <div className="aspect-square w-full max-w-[min(320px,78vw,38dvh)] overflow-hidden rounded-[12px] bg-[rgb(var(--surface))]">
            {artwork500 ? (
              <img
                src={artwork500}
                alt={displayTitle}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-ink-25">
                <Music size={56} />
              </div>
            )}
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[360px] flex-col gap-4">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (isLocalUrn(track.urn)) {
                    navigate('/offline', { state: { section: 'local' } });
                  } else {
                    navigate(`/track/${encodeURIComponent(track.urn)}`);
                  }
                }}
                className="block w-full min-w-0 cursor-pointer truncate text-left text-[18px] font-bold tracking-[-0.02em] text-ink"
              >
                {displayTitle}
              </button>
              <div
                className="mt-0.5 min-w-0 truncate text-[13.5px] font-medium text-ink-60"
                onClick={() => onClose()}
              >
                <ArtistNameLinks
                  items={artistLinks}
                  linkClassName="hover:text-ink transition-colors"
                />
              </div>
            </div>
            {remote && (
              <button
                type="button"
                onClick={() => void setTrackLiked(qc, track, !liked)}
                aria-label={liked ? t('mobile.unlike') : t('mobile.like')}
                aria-pressed={liked}
                className={`flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  liked ? 'text-[var(--color-accent)]' : 'text-ink-60 hover:text-ink'
                }`}
              >
                <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <div
              ref={seekTrackRef}
              role="slider"
              tabIndex={0}
              data-ui="mobile-seek"
              aria-label={t('player.seek')}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={Math.round(getCurrentTime())}
              onPointerDown={onSeekDown}
              onPointerMove={onSeekMove}
              onPointerUp={() => finishSeek(true)}
              onPointerCancel={() => finishSeek(false)}
              onLostPointerCapture={() => finishSeek(false)}
              className="relative flex h-9 w-full cursor-pointer touch-none items-center select-none"
            >
              <div className="relative h-1.5 w-full rounded-full bg-ink/[0.16]">
                <div
                  ref={fillRef}
                  className="h-full w-full origin-left rounded-full bg-[var(--color-accent)]"
                  style={{ transform: 'scaleX(0)', willChange: 'transform' }}
                />
                <span
                  ref={thumbRef}
                  className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--color-accent)]"
                  style={{ left: '0%' }}
                />
              </div>
            </div>
            <div className="flex items-center justify-between text-[12px] font-medium text-ink-55 tabular-nums">
              <span ref={elapsedRef}>0:00</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label={t('player.shuffle')}
              aria-pressed={shuffle}
              className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full transition-colors ${
                shuffle ? 'text-[var(--color-accent)]' : 'text-ink-55 hover:text-ink'
              }`}
            >
              <Shuffle size={18} />
            </button>
            <button
              type="button"
              onClick={handlePrev}
              aria-label={t('player.previous')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-[var(--surface-ctrl)]"
            >
              <SkipBack size={22} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? t('track.pause') : t('track.play')}
              data-ui="play-button"
              className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-contrast)] transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              {isPlaying ? (
                <Pause size={22} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={22} fill="currentColor" strokeWidth={0} className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={next}
              aria-label={t('player.next')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full text-ink transition-colors hover:bg-[var(--surface-ctrl)]"
            >
              <SkipForward size={22} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={toggleRepeat}
              aria-label={t('player.repeat')}
              aria-pressed={repeat !== 'off'}
              className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full transition-colors ${
                repeat !== 'off' ? 'text-[var(--color-accent)]' : 'text-ink-55 hover:text-ink'
              }`}
            >
              {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
          </div>

          <div className="flex items-center justify-around rounded-[16px] bg-[rgb(var(--surface))] p-1.5">
            {remote && (
              <button
                type="button"
                onClick={() => requestAddToPlaylist(track)}
                aria-label={t('playlist.addToPlaylist')}
                className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] text-ink-65 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
              >
                <ListPlus size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                openLyricsPanel({ tab: 'lyrics', rightPanelOpen: true });
              }}
              aria-label={t('mobile.lyrics')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] text-ink-65 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
            >
              <MicVocal size={18} />
            </button>
            {remote && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openLyricsPanel({ tab: 'comments', rightPanelOpen: true });
                }}
                aria-label={t('track.comments')}
                className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] text-ink-65 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
              >
                <MessageCircle size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQueue();
              }}
              aria-label={t('mobile.queue')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] text-ink-65 transition-colors hover:bg-[var(--surface-ctrl)] hover:text-ink"
            >
              <ListMusic size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export const MobilePlayerSheet = React.memo(function MobilePlayerSheet({
  open,
  onClose,
  onOpenQueue,
}: MobilePlayerSheetProps) {
  const track = usePlayerStore((s) => s.currentTrack);
  if (!open || !track) return null;
  return <SheetBody key={track.urn} track={track} onClose={onClose} onOpenQueue={onOpenQueue} />;
});
