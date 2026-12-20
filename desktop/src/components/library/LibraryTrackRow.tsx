import React from 'react';
import { cancelPreload, preloadTrack } from '../../lib/audio';
import {
  hardStopHoverPreview,
  startHoverPreview,
  stopHoverPreview,
  useIsPreviewActive,
} from '../../lib/audioPreview';
import { art, dur, fc } from '../../lib/formatters';
import { Music, pauseWhite14, playWhite14 } from '../../lib/icons';
import { isMainScrolling, useScrollSafeHover } from '../../lib/scroll-activity';
import { sameScdMeta, sameVideos } from '../../lib/track-rating';
import { useRowPick } from '../../lib/useRowPick';
import { useTrackContextMenu } from '../../lib/useTrackContextMenu';
import { useTrackPlay } from '../../lib/useTrackPlay';
import type { Track } from '../../stores/player';
import { AddToPlaylistButton } from '../music/AddToPlaylistButton';
import { AlbumLinkButton } from '../music/AlbumLinkButton';
import { useTrackColumns } from '../music/columns/TrackColumns';
import { LikeButton } from '../music/LikeButton';
import { PlayNextButton } from '../music/PlayNextButton';
import { SaveOfflineRowButton } from '../music/SaveOfflineButton';
import { TrackRating } from '../music/TrackRating';
import { TrackTitleArtist } from '../music/TrackTitleArtist';
import { PreviewRing } from '../search/PreviewRing';

export const LibraryTrackRow = React.memo(
  function LibraryTrackRow({
    track,
    index,
    queue,
    onPlay,
    grip,
    previewOnHover = false,
    alwaysShowPlay = false,
  }: {
    track: Track;
    index: number;
    queue: Track[] | (() => Track[]);
    onPlay?: () => void;
    grip?: React.ReactNode;
    previewOnHover?: boolean;
    alwaysShowPlay?: boolean;
  }) {
    const { isThis, isThisPlaying, togglePlay, mark } = useTrackPlay(track, queue, onPlay);
    const onContextMenu = useTrackContextMenu(track);
    const columns = useTrackColumns();
    const pick = useRowPick(track);
    const previewing = useIsPreviewActive(track.urn);
    const { hovered, onEnter: onHoverEnter, onLeave: onHoverLeave } = useScrollSafeHover();

    const cover = art(track.artwork_url, 't200x200');

    return (
      <div
        {...mark}
        onContextMenu={(event) => {
          hardStopHoverPreview();
          onContextMenu(event);
        }}
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        {...pick}
        style={{ contain: 'layout style paint' }}
        className="group relative flex h-12 items-center gap-[var(--space-3)] rounded-lg px-[var(--space-3)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--state-hover)] active:bg-[var(--state-active)]"
      >
        {/* Playing — акцентный маркер у края, а не заливка всей строки (DESIGN §9.2). */}
        {isThis && (
          <span
            aria-hidden
            className="pointer-events-none absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-accent"
          />
        )}
        {grip}
        <div
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center"
          onClick={() => {
            hardStopHoverPreview();
            togglePlay();
          }}
          onMouseEnter={() => preloadTrack(track)}
          onMouseLeave={cancelPreload}
        >
          {isThisPlaying ? (
            <div className="flex size-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-accent">
              {pauseWhite14}
            </div>
          ) : alwaysShowPlay ? (
            <div className="flex size-8 items-center justify-center rounded-full bg-ink/10 text-ink-75 transition-colors hover:bg-ink/20">
              {playWhite14}
            </div>
          ) : (
            <>
              <span className="text-[length:var(--text-label)] font-medium tabular-nums text-ink-20 group-hover:hidden">
                {index + 1}
              </span>
              <div className="hidden size-8 items-center justify-center rounded-full bg-ink/10 transition-[transform,background-color] hover:scale-105 hover:bg-ink/20 group-hover:flex">
                {playWhite14}
              </div>
            </>
          )}
        </div>

        <div
          className="relative size-10 shrink-0 overflow-hidden rounded-[8px]"
          onMouseEnter={() => {
            if (previewOnHover && !isMainScrolling()) {
              preloadTrack(track);
              startHoverPreview(track);
            }
          }}
          onMouseLeave={() => {
            if (previewOnHover) {
              cancelPreload();
              stopHoverPreview();
            }
          }}
        >
          {cover ? (
            <img
              data-ui="artwork"
              src={cover}
              alt=""
              className="size-full object-cover"
              decoding="async"
            />
          ) : (
            <div className="flex size-full items-center justify-center bg-gradient-to-br from-ink/[0.05] to-transparent">
              <Music size={14} className="text-ink-20" />
            </div>
          )}
          {previewing && <PreviewRing radius={19} />}
        </div>

        <TrackTitleArtist
          track={track}
          highlight={isThis}
          size="md"
          className="flex flex-col justify-center"
        />

        <TrackRating meta={track._scd_meta} videos={track.videos} />

        {columns.plays > 0 && (
          <span
            className="shrink-0 text-right text-[length:var(--text-label)] text-ink-35 tabular-nums"
            style={{ width: columns.plays }}
          >
            {track.playback_count != null ? fc(track.playback_count) : ''}
          </span>
        )}

        {columns.likes > 0 && (
          <span
            className="shrink-0 text-right text-[length:var(--text-label)] text-ink-35 tabular-nums"
            style={{ width: columns.likes }}
          >
            {fc(track.favoritings_count ?? track.likes_count)}
          </span>
        )}

        {columns.actions > 0 && (
          <div
            className="flex shrink-0 items-center justify-end gap-0.5 opacity-0 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-focus-within:opacity-100"
            style={{ width: columns.actions }}
          >
            {hovered && (
              <>
                <LikeButton track={track} />
                <SaveOfflineRowButton track={track} />

                <AddToPlaylistButton
                  track={track}
                  size={16}
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-40 transition-colors hover:bg-[var(--state-hover)] hover:text-ink-80"
                />

                <AlbumLinkButton
                  track={track}
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-40 transition-colors hover:bg-[var(--state-hover)] hover:text-ink-80"
                />

                <PlayNextButton
                  track={track}
                  size={16}
                  className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-ink-40 transition-colors hover:bg-[var(--state-hover)] hover:text-ink-80"
                />
              </>
            )}
          </div>
        )}

        <span className="w-11 shrink-0 text-right text-[length:var(--text-label)] font-medium tabular-nums text-ink-40">
          {dur(track.duration)}
        </span>
      </div>
    );
  },
  (prev, next) =>
    prev.track.urn === next.track.urn &&
    prev.index === next.index &&
    prev.grip === next.grip &&
    prev.track.title === next.track.title &&
    prev.track.enrichment === next.track.enrichment &&
    prev.previewOnHover === next.previewOnHover &&
    prev.alwaysShowPlay === next.alwaysShowPlay &&
    sameScdMeta(prev.track._scd_meta, next.track._scd_meta) &&
    sameVideos(prev.track.videos, next.track.videos),
);
