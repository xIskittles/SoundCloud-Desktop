import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/shallow';
import { art } from '../../../lib/formatters';
import { Loader2, pauseBlack14, playBlack14 } from '../../../lib/icons';
import {
  recordClusterFeedback,
  setUrnCluster,
  useClusterFeedback,
} from '../../../lib/recsFeedback';
import { useArtistLinkItems, useDisplayTitle } from '../../../lib/track-display';
import { useAutoHide } from '../../../lib/useAutoHide';
import { useTrackContextMenu } from '../../../lib/useTrackContextMenu';
import { type Track, usePlayerStore } from '../../../stores/player';
import { ArtistNameLinks } from '../ArtistNameLinks';
import { LikeButton } from '../LikeButton';
import { TrackRating } from '../TrackRating';
import { fetchArtistQueue } from './artistQueue';
import type { ClusterNeighborDto } from './types';

interface Props {
  neighbor: ClusterNeighborDto;
  track: Track;
}

export const NeighborCard = React.memo(function NeighborCard({ neighbor, track }: Props) {
  const navigate = useNavigate();
  const displayTitle = useDisplayTitle(track);
  const artistLinks = useArtistLinkItems(track);
  const { isThis, isThisPlaying } = usePlayerStore(
    useShallow((s) => {
      const isThis = s.currentTrack?.urn === track.urn;
      return { isThis, isThisPlaying: isThis && s.isPlaying };
    }),
  );
  const showPlayingOverlay = useAutoHide(isThisPlaying);
  const onContextMenu = useTrackContextMenu(track);
  const clusterId = useClusterFeedback();
  const [resolving, setResolving] = useState(false);

  const togglePlay = React.useCallback(async () => {
    if (clusterId) {
      setUrnCluster(track.urn, clusterId);
      recordClusterFeedback(clusterId, 'click');
    }
    const { play, pause, resume } = usePlayerStore.getState();
    if (isThisPlaying) {
      pause();
      return;
    }
    if (isThis) {
      resume();
      return;
    }
    if (resolving) return;
    setResolving(true);
    try {
      play(track, await fetchArtistQueue(neighbor.artist_id, track));
    } finally {
      setResolving(false);
    }
  }, [clusterId, track, isThis, isThisPlaying, resolving, neighbor.artist_id]);
  const cover = art(track.artwork_url, 't300x300');
  const avatar = art(neighbor.avatar_url, 't120x120');

  const openArtist = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(`/artist/${encodeURIComponent(neighbor.artist_id)}`);
  };

  return (
    <div className="group relative w-full">
      <button
        type="button"
        onClick={togglePlay}
        onContextMenu={onContextMenu}
        className="relative w-full text-left rounded-xl overflow-hidden cursor-pointer bg-[var(--surface-panel)] transition-colors duration-200 hover:bg-[var(--surface-ctrl)] active:scale-[0.99]"
      >
        <div className="relative aspect-square w-full overflow-hidden">
          {cover ? (
            <img
              src={cover}
              alt={track.title}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 ease-[var(--ease-apple)] group-hover:scale-[1.04]"
            />
          ) : (
            <div className="absolute inset-0 bg-ink/[0.04]" />
          )}

          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: 'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)',
            }}
          />

          <span
            onClick={openArtist}
            role="link"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openArtist(e as unknown as React.MouseEvent);
              }
            }}
            className="absolute top-2 left-2 inline-flex items-center gap-1 max-w-[calc(100%-44px)] pl-[2px] pr-2 h-6 rounded-full text-[10px] font-semibold text-white cursor-pointer transition-colors hover:bg-black/80"
            style={{
              background: 'rgba(8, 8, 10, 0.75)',
            }}
          >
            {avatar ? (
              <img
                src={avatar}
                alt=""
                className="w-[18px] h-[18px] rounded-full object-cover"
              />
            ) : (
              <span className="w-[18px] h-[18px] rounded-full bg-white/20" />
            )}
            <span className="truncate">{neighbor.artist_name}</span>
          </span>

          <div
            className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 group-hover:opacity-100 ${
              showPlayingOverlay || resolving ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span className="w-9 h-9 rounded-full flex items-center justify-center bg-white/95 text-black">
              {resolving ? (
                <Loader2 size={14} className="text-black animate-spin" />
              ) : isThisPlaying ? (
                pauseBlack14
              ) : (
                playBlack14
              )}
            </span>
          </div>

          <div className="absolute bottom-2 left-2 flex">
            <TrackRating meta={track._scd_meta} videos={track.videos} onArt />
          </div>
        </div>

        <div className="px-2.5 py-2">
          <p className="text-[12px] font-semibold text-ink-90 truncate">{displayTitle}</p>
          <p className="text-[10.5px] text-ink-45 truncate mt-0.5">
            <ArtistNameLinks
              items={artistLinks}
              linkClassName="cursor-pointer transition-colors hover:text-ink-75"
            />
          </p>
        </div>
      </button>
      <LikeButton track={track} variant="overlay" position="top-2 right-2" />
    </div>
  );
});
