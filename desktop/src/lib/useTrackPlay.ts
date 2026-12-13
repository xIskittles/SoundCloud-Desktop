import { useCallback, useRef } from 'react';
import { type Track, usePlayerStore } from '../stores/player';

const EMPTY_MARK: Record<string, never> = {};

/**
 * Optimized hook for track play/pause.
 * Only re-renders when THIS track's play state changes, not on every global isPlaying toggle.
 */
export function useTrackPlay(track: Track, queue?: Track[] | (() => Track[]), onPlay?: () => void) {
  const isThis = usePlayerStore((s) => s.currentTrack?.urn === track.urn);
  const isThisPlaying = usePlayerStore((s) => s.currentTrack?.urn === track.urn && s.isPlaying);

  const trackRef = useRef(track);
  const queueRef = useRef(queue);
  const onPlayRef = useRef(onPlay);
  trackRef.current = track;
  queueRef.current = queue;
  onPlayRef.current = onPlay;

  const start = useCallback(() => {
    const { currentTrack, isPlaying, play, resume } = usePlayerStore.getState();
    if (currentTrack?.urn === trackRef.current.urn) {
      if (!isPlaying) resume();
      return;
    }
    const q = queueRef.current;
    const resolved = typeof q === 'function' ? q() : q;
    play(trackRef.current, resolved?.length ? resolved : [trackRef.current]);
    onPlayRef.current?.();
  }, []);

  const togglePlay = useCallback(() => {
    if (isThisPlaying) usePlayerStore.getState().pause();
    else start();
  }, [isThisPlaying, start]);

  return { isThis, isThisPlaying, togglePlay, mark: EMPTY_MARK };
}

/**
 * Check if any track from a set of URNs is currently playing.
 * Only re-renders when the result changes.
 */
export function useIsPlayingFrom(trackUrns: Set<string>) {
  return usePlayerStore(
    (s) => s.isPlaying && s.currentTrack != null && trackUrns.has(s.currentTrack.urn),
  );
}
