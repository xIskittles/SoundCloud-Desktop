import type { QueryClient } from '@tanstack/react-query';
import type { Track } from '../stores/player';
import { api } from './api';
import { forgetOfflineLike } from './cache';
import { clearDislike } from './dislike-actions';
import { trackTasteWrite } from './events';
import { invalidateAllLikesCache } from './hooks';
import { optimisticToggleLike } from './likes';
import { rememberLikedUrn } from './offline-index';
import { ensureSyncRuntimeStarted, notifyLikeChanged } from './sync/bindings';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  queueMicrotask(() => ensureSyncRuntimeStarted());
}

export async function setTrackLiked(qc: QueryClient, track: Track, liked: boolean) {
  optimisticToggleLike(qc, track, liked);
  notifyLikeChanged(track, liked);
  invalidateAllLikesCache();
  if (liked) clearDislike(track.urn);
  try {
    await trackTasteWrite(
      api(`/likes/tracks/${encodeURIComponent(track.urn)}`, {
        method: liked ? 'POST' : 'DELETE',
      }),
    );
    void (liked ? rememberLikedUrn(track.urn, track) : forgetOfflineLike(track.urn));
  } catch {
    optimisticToggleLike(qc, track, !liked);
    notifyLikeChanged(track, !liked);
  }
}
