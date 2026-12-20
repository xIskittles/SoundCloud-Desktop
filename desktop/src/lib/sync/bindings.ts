import { useAuthStore } from '../../stores/auth';
import { clampPlaybackRate, type Track, usePlayerStore } from '../../stores/player';
import { useSyncStore } from '../../stores/sync';
import { setSyncBaseOrigin } from '../asset-url';
import {
  getCurrentTime,
  isRemoteSyncLoad,
  isTrackLoaded,
  playAt,
  subscribe as subscribeAudio,
  subscribeLoadError,
  subscribePlaySession,
  subscribeSeek,
} from '../audio';
import type { HistoryEntry, Playlist } from '../hooks';
import { applyLikeLocally, isUrnLiked, setLikedUrn } from '../likes';
import { forgetLikedUrn, rememberLikedUrn } from '../offline-index';
import { queryClient } from '../query-client';
import { getArtistDisplay, getDisplayTitle } from '../track-display';
import { type SyncApplyAdapter, SyncEngine, type SyncStorageAdapter } from './engine';
import {
  fromTrackSummary,
  HISTORY_SYNC_LIMIT,
  isSyncConfigured,
  PERSISTED_QUEUE_BEHIND,
  PERSISTED_QUEUE_WINDOW,
  type SyncHistoryRow,
  type SyncLikeRow,
  type SyncPlaybackRow,
  type SyncPlaylistRow,
  type SyncQueueRow,
  type TrackSummary,
  toTrackSummary,
} from './types';

const PLAYBACK_PUSH_INTERVAL_MS = 4_000;
const PLAYLIST_CACHE_CAP = 300;

interface CachedPlaylistState {
  revision: number;
  title: string;
  description: string | null;
  sharing: string;
  artwork_url: string | null;
  track_urns: string[];
  tracks_json: TrackSummary[];
  deleted: boolean;
}

const playlistStateCache = new Map<string, CachedPlaylistState>();

let activeEngine: SyncEngine | null = null;
let activeRuntimeUserUrn = '';
let runtimeInitialized = false;
let cleanupBindings: (() => void) | null = null;
let cleanupRuntimeListeners: (() => void) | null = null;
let lastPlaybackPushAt = 0;

function rememberPlaylistCache(urn: string, entry: CachedPlaylistState): void {
  if (playlistStateCache.has(urn)) {
    playlistStateCache.delete(urn);
  } else if (playlistStateCache.size >= PLAYLIST_CACHE_CAP) {
    const oldest = playlistStateCache.keys().next().value;
    if (oldest !== undefined) playlistStateCache.delete(oldest);
  }
  playlistStateCache.set(urn, entry);
}

export function getCachedPlaylistTrackUrns(playlistUrn: string): string[] {
  return playlistStateCache.get(playlistUrn)?.track_urns ?? [];
}

function createStoreStorageAdapter(): SyncStorageAdapter {
  return {
    getWatermarks: () => useSyncStore.getState().watermarks,
    setWatermarks: (watermarks) => useSyncStore.getState().setWatermarks(watermarks),
    getOutbox: () => useSyncStore.getState().outbox,
    setOutbox: (outbox) => useSyncStore.getState().setOutbox(outbox),
    getServerClockOffsetMs: () => useSyncStore.getState().serverClockOffsetMs,
    setServerClockOffsetMs: (offsetMs) => useSyncStore.getState().setServerClockOffsetMs(offsetMs),
    getRegisteredSyncKey: (userUrn) => useSyncStore.getState().getRegisteredSyncKey(userUrn),
    setRegisteredSyncKey: (userUrn, syncKey) =>
      useSyncStore.getState().setRegisteredSyncKey(userUrn, syncKey),
    setStatus: (status) => useSyncStore.getState().setStatus(status),
    setLastError: (error) => useSyncStore.getState().setLastError(error),
    setLastSyncedAt: (at) => useSyncStore.getState().setLastSyncedAt(at),
  };
}

function fallbackTrackFromUrn(urn: string): Track {
  const idMatch = /(\d+)$/.exec(urn);
  const id = idMatch ? Number.parseInt(idMatch[1], 10) || 0 : 0;
  return {
    id,
    urn,
    title: urn,
    duration: 0,
    artwork_url: null,
    user: {
      id: 0,
      urn: '',
      username: '',
      avatar_url: '',
    },
  };
}

function isTrackLikedInCaches(trackUrn: string): boolean {
  if (isUrnLiked(trackUrn)) return true;
  const cachedTrack = queryClient.getQueryData<Track>(['track', trackUrn]);
  if (cachedTrack?.user_favorite) return true;
  const likedPages = queryClient.getQueriesData<{
    pages?: Array<{ collection?: Track[] }>;
  }>({ queryKey: ['me', 'likes', 'tracks'] });
  for (const [, data] of likedPages) {
    if (!data?.pages) continue;
    for (const page of data.pages) {
      if (page.collection?.some((t) => t.urn === trackUrn)) {
        return true;
      }
    }
  }
  return false;
}

function createAppApplyAdapter(): SyncApplyAdapter {
  return {
    applyLike: (row: SyncLikeRow) => {
      const track = fromTrackSummary(row.track_json) ?? fallbackTrackFromUrn(row.track_urn);
      const currentlyLiked = isTrackLikedInCaches(row.track_urn);
      if (currentlyLiked !== row.liked) {
        applyLikeLocally(queryClient, track, row.liked);
      } else if (isUrnLiked(row.track_urn) !== row.liked) {
        setLikedUrn(row.track_urn, row.liked);
      }
      void (row.liked ? rememberLikedUrn(row.track_urn, track) : forgetLikedUrn(row.track_urn));
    },

    applyPlaylist: (row: SyncPlaylistRow) => {
      const tracks = (Array.isArray(row.tracks_json) ? row.tracks_json : [])
        .map((item) => fromTrackSummary(item))
        .filter((t): t is Track => t !== null);

      rememberPlaylistCache(row.playlist_urn, {
        revision: row.revision,
        title: row.title,
        description: row.description,
        sharing: row.sharing,
        artwork_url: row.artwork_url,
        track_urns: Array.isArray(row.track_urns) ? row.track_urns : tracks.map((t) => t.urn),
        tracks_json: tracks.map(toTrackSummary),
        deleted: row.deleted,
      });
      useSyncStore.getState().setPlaylistRevision(row.playlist_urn, row.revision, row.user_urn);

      if (row.deleted) {
        queryClient.setQueriesData<{
          pages: Array<{ collection: Playlist[] }>;
          pageParams: unknown[];
        }>({ queryKey: ['me', 'playlists'] }, (old) => {
          if (!old?.pages) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              collection: page.collection.filter((p) => p.urn !== row.playlist_urn),
            })),
          };
        });
        queryClient.removeQueries({ queryKey: ['playlist', row.playlist_urn] });
        void queryClient.invalidateQueries({ queryKey: ['playlists-with'] });
        void queryClient.invalidateQueries({ queryKey: ['user'] });
        return;
      }

      const authUser = useAuthStore.getState().user;
      const existing = queryClient.getQueryData<Playlist>(['playlist', row.playlist_urn]);
      const idMatch = /(\d+)$/.exec(row.playlist_urn);
      const id = existing?.id ?? (idMatch ? Number.parseInt(idMatch[1], 10) || 0 : 0);
      const nowIso = new Date(row.updated_at || Date.now()).toISOString();
      const totalDuration = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);

      const mergedPlaylist: Playlist = {
        kind: existing?.kind ?? 'playlist',
        id,
        urn: row.playlist_urn,
        title: row.title,
        permalink_url: existing?.permalink_url,
        description: row.description,
        duration: totalDuration || existing?.duration || 0,
        artwork_url: row.artwork_url ?? tracks[0]?.artwork_url ?? existing?.artwork_url ?? null,
        genre: existing?.genre ?? '',
        tag_list: existing?.tag_list ?? '',
        track_count: tracks.length || row.track_urns.length,
        created_at: existing?.created_at ?? nowIso,
        last_modified: nowIso,
        sharing: row.sharing || existing?.sharing || 'public',
        playlist_type: existing?.playlist_type ?? '',
        tracks,
        user: existing?.user ?? {
          id: authUser?.id ?? 0,
          urn: authUser?.urn ?? row.user_urn,
          username: authUser?.username ?? '',
          avatar_url: authUser?.avatar_url ?? '',
          permalink_url: authUser?.permalink_url,
        },
      };

      queryClient.setQueryData<Playlist>(['playlist', row.playlist_urn], mergedPlaylist);

      queryClient.setQueriesData<{
        pages: Array<{ collection: Track[]; page: number; page_size: number; has_more: boolean }>;
        pageParams: unknown[];
      }>({ queryKey: ['playlist', row.playlist_urn, 'tracks'] }, (old) => {
        if (!old?.pages?.length) {
          return {
            pages: [{ collection: tracks, page: 0, page_size: 200, has_more: false }],
            pageParams: [0],
          };
        }
        const first = old.pages[0];
        return {
          pages: [{ ...first, collection: tracks, has_more: false }],
          pageParams: [old.pageParams[0] ?? 0],
        };
      });

      queryClient.setQueriesData<{
        pages: Array<{ collection: Playlist[] }>;
        pageParams: unknown[];
      }>({ queryKey: ['me', 'playlists'] }, (old) => {
        if (!old?.pages?.length) return old;
        const restPages = old.pages.map((page) => ({
          ...page,
          collection: page.collection.filter((p) => p.urn !== row.playlist_urn),
        }));
        restPages[0] = {
          ...restPages[0],
          collection: [mergedPlaylist, ...restPages[0].collection],
        };
        return { ...old, pages: restPages };
      });

      void queryClient.invalidateQueries({ queryKey: ['playlists-with'] });
    },

    applyHistory: (rows: SyncHistoryRow[]) => {
      if (rows.length === 0) return;
      const incoming: HistoryEntry[] = rows.map((row) => ({
        id: row.entry_id,
        trackUrn: row.track_urn,
        title: row.title,
        artistName: row.artist_name,
        artistUrn: row.artist_urn,
        artworkUrl: row.artwork_url,
        duration: row.duration_ms,
        playedAt: new Date(row.played_at || row.updated_at).toISOString(),
      }));

      queryClient.setQueryData<{
        pages: Array<{ collection: HistoryEntry[]; total: number }>;
        pageParams: unknown[];
      }>(['history'], (old) => {
        if (!old?.pages?.length) {
          const deduped = new Map<string, HistoryEntry>();
          for (const item of incoming) deduped.set(item.id, item);
          const sorted = [...deduped.values()]
            .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
            .slice(0, HISTORY_SYNC_LIMIT);
          return {
            pages: [{ collection: sorted, total: sorted.length }],
            pageParams: [0],
          };
        }

        const existingIds = new Set<string>();
        let existingTotal = 0;
        for (const page of old.pages) {
          if (typeof page.total === 'number') {
            existingTotal = Math.max(existingTotal, page.total);
          }
          for (const item of page.collection ?? []) {
            existingIds.add(item.id);
          }
        }

        const incomingById = new Map<string, HistoryEntry>();
        let addedCount = 0;
        for (const item of incoming) {
          if (!existingIds.has(item.id) && !incomingById.has(item.id)) {
            addedCount++;
          }
          incomingById.set(item.id, item);
        }

        const firstPageMap = new Map<string, HistoryEntry>();
        for (const item of old.pages[0]?.collection ?? []) {
          firstPageMap.set(item.id, item);
        }
        for (const item of incomingById.values()) {
          firstPageMap.set(item.id, item);
        }
        const firstPageCap = Math.max(HISTORY_SYNC_LIMIT, old.pages[0]?.collection?.length ?? 0);
        const sortedFirst = [...firstPageMap.values()]
          .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
          .slice(0, firstPageCap);

        const nextTotal = Math.max(existingTotal + addedCount, existingIds.size + addedCount);

        return {
          ...old,
          pages: old.pages.map((page, index) => {
            if (index === 0) {
              return { ...page, collection: sortedFirst, total: nextTotal };
            }
            return {
              ...page,
              collection: (page.collection ?? []).filter((item) => !incomingById.has(item.id)),
              total: nextTotal,
            };
          }),
        };
      });
    },

    applyQueue: (row: SyncQueueRow) => {
      const queue = (Array.isArray(row.queue_json) ? row.queue_json : [])
        .map((t) => fromTrackSummary(t))
        .filter((t): t is Track => t !== null);
      const originalQueue = Array.isArray(row.original_queue_json)
        ? row.original_queue_json
            .map((t) => fromTrackSummary(t))
            .filter((t): t is Track => t !== null)
        : null;
      const queueIndex =
        queue.length === 0 ? -1 : Math.max(0, Math.min(row.queue_index ?? 0, queue.length - 1));
      const repeat =
        row.repeat === 'one' || row.repeat === 'all' || row.repeat === 'off' ? row.repeat : 'off';

      usePlayerStore.setState({
        queue,
        originalQueue,
        queueIndex,
        shuffle: Boolean(row.shuffle),
        repeat,
      });
    },

    applyPlayback: (row: SyncPlaybackRow, { isInitialPull }) => {
      const player = usePlayerStore.getState();
      const rate = clampPlaybackRate(row.playback_rate ?? 1);

      if (!row.track_urn) {
        usePlayerStore.setState({
          currentTrack: null,
          isPlaying: false,
          playbackRate: rate,
        });
        return;
      }

      const fromRow = fromTrackSummary(row.track_json);
      const fromQueue = player.queue.find((t) => t.urn === row.track_urn) ?? null;
      const track = fromRow ?? fromQueue ?? fallbackTrackFromUrn(row.track_urn);

      if (player.playbackRate !== rate) {
        usePlayerStore.setState({ playbackRate: rate });
      }

      const posSec = Math.max(0, (row.position_ms || 0) / 1000);
      const shouldPlay = Boolean(row.is_playing) && !isInitialPull;

      const savedQueue = player.queue;
      const savedOriginalQueue = player.originalQueue;
      const savedShuffle = player.shuffle;
      const savedQueueOrigins = player.queueOrigins;
      const savedQueueContext = player.queueContext;
      const idxInQueue = savedQueue.findIndex((t) => t.urn === track.urn);

      playAt(track, posSec, { fromRemoteSync: true, paused: !shouldPlay });

      if (savedQueue.length > 0 && usePlayerStore.getState().currentTrack?.urn === track.urn) {
        const currentAfter = usePlayerStore.getState();
        if (currentAfter.queue !== savedQueue || currentAfter.queueContext !== savedQueueContext) {
          const nextQueue = idxInQueue >= 0 ? savedQueue : [track, ...savedQueue];
          const nextIndex = idxInQueue >= 0 ? idxInQueue : 0;
          usePlayerStore.setState({
            queue: nextQueue,
            queueIndex: nextIndex,
            originalQueue: savedOriginalQueue,
            shuffle: savedShuffle,
            queueOrigins: savedQueueOrigins,
            queueContext: savedQueueContext,
          });
        }
      }
    },
  };
}

function buildQueueRowFields(): Omit<SyncQueueRow, 'user_urn' | 'updated_at' | 'device_id'> {
  const s = usePlayerStore.getState();
  const start = Math.max(0, s.queueIndex - PERSISTED_QUEUE_BEHIND);
  const sliced = s.queue.slice(start, start + PERSISTED_QUEUE_WINDOW);
  const adjustedIndex = s.queueIndex < 0 ? s.queueIndex : Math.max(0, s.queueIndex - start);

  let originalSliced: Track[] | null = null;
  if (s.originalQueue) {
    if (s.originalQueue.length <= PERSISTED_QUEUE_WINDOW) {
      originalSliced = s.originalQueue;
    } else {
      const origIdx = s.currentTrack
        ? s.originalQueue.findIndex((t) => t.urn === s.currentTrack!.urn)
        : -1;
      if (origIdx >= 0) {
        const half = Math.floor(PERSISTED_QUEUE_WINDOW / 2);
        const origStart = Math.max(
          0,
          Math.min(origIdx - half, s.originalQueue.length - PERSISTED_QUEUE_WINDOW),
        );
        originalSliced = s.originalQueue.slice(origStart, origStart + PERSISTED_QUEUE_WINDOW);
      } else {
        originalSliced = s.originalQueue.slice(0, PERSISTED_QUEUE_WINDOW);
      }
    }
  }

  return {
    queue_json: sliced.map(toTrackSummary),
    original_queue_json: originalSliced ? originalSliced.map(toTrackSummary) : null,
    queue_index: adjustedIndex,
    shuffle: s.shuffle,
    repeat: s.repeat,
  };
}

function buildPlaybackRowFields(
  overridePosSec?: number,
): Omit<SyncPlaybackRow, 'user_urn' | 'updated_at' | 'device_id'> {
  const s = usePlayerStore.getState();
  const posSec = overridePosSec ?? getCurrentTime();
  return {
    track_urn: s.currentTrack?.urn ?? null,
    track_json: s.currentTrack ? toTrackSummary(s.currentTrack) : null,
    position_ms: Math.max(0, Math.round(posSec * 1000)),
    is_playing: s.isPlaying,
    playback_rate: s.playbackRate,
  };
}

function attachOutboundBindings(engine: SyncEngine): () => void {
  let remoteSyncFailedUrn: string | null = null;

  const unsubLoadError = subscribeLoadError((event) => {
    if (event.fromRemoteSync) {
      remoteSyncFailedUrn = event.track.urn;
    }
  });

  const unsubPlayer = usePlayerStore.subscribe((state, prev) => {
    if (engine.isSuppressed) return;

    if (
      remoteSyncFailedUrn &&
      (state.currentTrack?.urn !== remoteSyncFailedUrn || state.isPlaying)
    ) {
      remoteSyncFailedUrn = null;
    }

    const queueChanged =
      state.queue !== prev.queue ||
      state.queueIndex !== prev.queueIndex ||
      state.shuffle !== prev.shuffle ||
      state.repeat !== prev.repeat ||
      state.originalQueue !== prev.originalQueue;

    if (queueChanged) {
      engine.enqueue('sync_queue', buildQueueRowFields());
    }

    const playbackChanged =
      state.currentTrack?.urn !== prev.currentTrack?.urn ||
      state.isPlaying !== prev.isPlaying ||
      state.playbackRate !== prev.playbackRate;

    if (playbackChanged) {
      if (
        !state.isPlaying &&
        (isRemoteSyncLoad() ||
          (remoteSyncFailedUrn !== null && remoteSyncFailedUrn === state.currentTrack?.urn))
      ) {
        return;
      }
      lastPlaybackPushAt = Date.now();
      engine.enqueue('sync_playback', buildPlaybackRowFields());
    }
  });

  const unsubAudioTick = subscribeAudio(() => {
    if (engine.isSuppressed) return;
    const s = usePlayerStore.getState();
    if (!s.isPlaying || !s.currentTrack || !isTrackLoaded()) return;
    const now = Date.now();
    if (now - lastPlaybackPushAt < PLAYBACK_PUSH_INTERVAL_MS) return;
    lastPlaybackPushAt = now;
    engine.enqueue('sync_playback', buildPlaybackRowFields());
  });

  const unsubSeek = subscribeSeek((seconds) => {
    if (engine.isSuppressed) return;
    lastPlaybackPushAt = Date.now();
    engine.enqueue('sync_playback', buildPlaybackRowFields(seconds));
  });

  const unsubPlaySession = subscribePlaySession(({ track, startedAtMs }) => {
    if (engine.isSuppressed) return;
    if (!usePlayerStore.getState().isPlaying) return;

    engine.enqueue('sync_history', {
      entry_id: `${track.urn}:${startedAtMs}`,
      track_urn: track.urn,
      title: getDisplayTitle(track),
      artist_name: getArtistDisplay(track).primary || track.user?.username || '',
      artist_urn: track.user?.urn || null,
      artwork_url: track.artwork_url || null,
      duration_ms: Math.max(0, Math.round(track.duration || 0)),
      played_at: startedAtMs,
    });
  });

  const flushPlaybackSnapshot = () => {
    if (engine.isSuppressed || isRemoteSyncLoad()) return;
    const s = usePlayerStore.getState();
    if (!s.currentTrack) return;
    lastPlaybackPushAt = Date.now();
    engine.enqueue('sync_playback', buildPlaybackRowFields());
  };

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      flushPlaybackSnapshot();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flushPlaybackSnapshot);
  }

  return () => {
    unsubLoadError();
    unsubPlayer();
    unsubAudioTick();
    unsubSeek();
    unsubPlaySession();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', flushPlaybackSnapshot);
    }
  };
}

function reconcileRuntimeState(): void {
  const syncState = useSyncStore.getState();
  const userUrn = useAuthStore.getState().user?.urn ?? '';
  const { config, hasHydrated } = syncState;

  if (userUrn !== activeRuntimeUserUrn) {
    playlistStateCache.clear();
    lastPlaybackPushAt = 0;
    activeRuntimeUserUrn = userUrn;
  }
  syncState.setActiveUserUrn(userUrn);

  if (!hasHydrated || !usePlayerStore.persist.hasHydrated()) return;

  setSyncBaseOrigin(config.enabled && config.supabaseUrl ? config.supabaseUrl : null);

  if (!config.enabled || !isSyncConfigured(config) || !userUrn) {
    if (activeEngine) {
      cleanupBindings?.();
      cleanupBindings = null;
      activeEngine.stop();
      activeEngine = null;
    }
    useSyncStore.getState().setStatus(config.enabled ? 'idle' : 'disabled');
    return;
  }

  useSyncStore.getState().ensureDeviceIdentity();
  const latestConfig = useSyncStore.getState().config;

  if (!activeEngine) {
    activeEngine = new SyncEngine({
      config: latestConfig,
      userUrn,
      storage: createStoreStorageAdapter(),
      apply: createAppApplyAdapter(),
    });
    cleanupBindings = attachOutboundBindings(activeEngine);
    void activeEngine.start();
  } else {
    activeEngine.updateConfig(latestConfig, userUrn);
  }
}

export function ensureSyncRuntimeStarted(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (runtimeInitialized) return;
  runtimeInitialized = true;

  let prevConfig = useSyncStore.getState().config;
  let prevHydrated = useSyncStore.getState().hasHydrated;
  let prevUserUrn = useAuthStore.getState().user?.urn ?? '';

  const unsubSync = useSyncStore.subscribe((state) => {
    if (state.config !== prevConfig || state.hasHydrated !== prevHydrated) {
      prevConfig = state.config;
      prevHydrated = state.hasHydrated;
      reconcileRuntimeState();
    }
  });

  const unsubAuth = useAuthStore.subscribe((state) => {
    const nextUrn = state.user?.urn ?? '';
    if (nextUrn !== prevUserUrn) {
      prevUserUrn = nextUrn;
      reconcileRuntimeState();
    }
  });

  const unsubPlayerHydration = usePlayerStore.persist.onFinishHydration(() => {
    reconcileRuntimeState();
  });

  const onUnload = () => {
    stopSyncRuntime();
  };
  window.addEventListener('beforeunload', onUnload, { once: true });

  cleanupRuntimeListeners = () => {
    unsubSync();
    unsubAuth();
    unsubPlayerHydration();
    window.removeEventListener('beforeunload', onUnload);
  };

  reconcileRuntimeState();
}

export function stopSyncRuntime(): void {
  cleanupRuntimeListeners?.();
  cleanupRuntimeListeners = null;
  cleanupBindings?.();
  cleanupBindings = null;
  if (activeEngine) {
    activeEngine.stop();
    activeEngine = null;
  }
  playlistStateCache.clear();
  activeRuntimeUserUrn = '';
  lastPlaybackPushAt = 0;
  runtimeInitialized = false;
}

export function getActiveSyncEngine(): SyncEngine | null {
  return activeEngine;
}

export async function triggerManualSync(): Promise<void> {
  ensureSyncRuntimeStarted();
  if (activeEngine) {
    await activeEngine.syncNow();
  }
}

export function notifyLikeChanged(track: Track, liked: boolean): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;
  activeEngine.enqueue('sync_likes', {
    track_urn: track.urn,
    liked,
    track_json: toTrackSummary(track),
  });
}

function isTrackLike(value: unknown): value is Track {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as Track).urn === 'string' &&
      typeof (value as Track).title === 'string' &&
      'user' in value,
  );
}

function findTrackInUnknown(data: unknown, targetUrn: string, depth = 0): Track | null {
  if (!data || depth > 4) return null;
  if (isTrackLike(data)) {
    return data.urn === targetUrn ? data : null;
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findTrackInUnknown(item, targetUrn, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (data instanceof Map) {
    for (const val of data.values()) {
      const found = findTrackInUnknown(val, targetUrn, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.origin) {
      const found = findTrackInUnknown(obj.origin, targetUrn, depth + 1);
      if (found) return found;
    }
    if (obj.track) {
      const found = findTrackInUnknown(obj.track, targetUrn, depth + 1);
      if (found) return found;
    }
    if (Array.isArray(obj.pages)) {
      const found = findTrackInUnknown(obj.pages, targetUrn, depth + 1);
      if (found) return found;
    }
    if (Array.isArray(obj.collection)) {
      const found = findTrackInUnknown(obj.collection, targetUrn, depth + 1);
      if (found) return found;
    }
    if (Array.isArray(obj.tracks)) {
      const found = findTrackInUnknown(obj.tracks, targetUrn, depth + 1);
      if (found) return found;
    }
    if (Array.isArray(obj.items)) {
      const found = findTrackInUnknown(obj.items, targetUrn, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function resolveTracksFromCaches(
  urns: string[],
  seedMap: Map<string, TrackSummary>,
): Map<string, TrackSummary> {
  const missing = new Set<string>();
  for (const urn of urns) {
    if (!seedMap.has(urn)) missing.add(urn);
  }
  if (missing.size === 0) return seedMap;

  const playerState = usePlayerStore.getState();
  const candidates: Array<Track | null | undefined> = [
    playerState.currentTrack,
    ...playerState.queue,
    ...(playerState.originalQueue ?? []),
  ];
  for (const c of candidates) {
    if (c && missing.has(c.urn)) {
      seedMap.set(c.urn, toTrackSummary(c));
      missing.delete(c.urn);
    }
  }
  if (missing.size === 0) return seedMap;

  for (const urn of [...missing]) {
    const direct = queryClient.getQueryData<Track>(['track', urn]);
    if (direct && isTrackLike(direct)) {
      seedMap.set(urn, toTrackSummary(direct));
      missing.delete(urn);
    }
  }
  if (missing.size === 0) return seedMap;

  const queries = queryClient.getQueryCache().getAll();
  for (const query of queries) {
    if (missing.size === 0) break;
    const data = query.state.data;
    if (!data) continue;
    for (const urn of [...missing]) {
      const found = findTrackInUnknown(data, urn);
      if (found) {
        seedMap.set(urn, toTrackSummary(found));
        missing.delete(urn);
      }
    }
  }

  return seedMap;
}

function readPlaylistSnapshot(playlistUrn: string): CachedPlaylistState {
  const cached = playlistStateCache.get(playlistUrn);
  const queryPlaylist = queryClient.getQueryData<Playlist>(['playlist', playlistUrn]);
  const trackPages = queryClient.getQueryData<{
    pages?: Array<{ collection: Track[] }>;
  }>(['playlist', playlistUrn, 'tracks']);
  const tracksFromPages = trackPages?.pages?.flatMap((p) => p.collection ?? []) ?? [];
  const tracks = tracksFromPages.length > 0 ? tracksFromPages : (queryPlaylist?.tracks ?? []);

  const userUrn = useAuthStore.getState().user?.urn ?? '';
  const persistedRevision = useSyncStore.getState().getPlaylistRevision(playlistUrn, userUrn);
  const outboxRevision = useSyncStore.getState().outbox.reduce((max, m) => {
    if (
      m.table === 'sync_playlists' &&
      m.row.user_urn === userUrn &&
      (m.row as SyncPlaylistRow).playlist_urn === playlistUrn
    ) {
      return Math.max(max, Number((m.row as SyncPlaylistRow).revision) || 0);
    }
    return max;
  }, 0);
  const baseRevision = Math.max(cached?.revision ?? 0, persistedRevision, outboxRevision);

  if (queryPlaylist) {
    return {
      revision: baseRevision,
      title: queryPlaylist.title,
      description: queryPlaylist.description ?? null,
      sharing: queryPlaylist.sharing ?? 'public',
      artwork_url: queryPlaylist.artwork_url ?? null,
      track_urns: tracks.length > 0 ? tracks.map((t) => t.urn) : (cached?.track_urns ?? []),
      tracks_json: tracks.length > 0 ? tracks.map(toTrackSummary) : (cached?.tracks_json ?? []),
      deleted: false,
    };
  }

  return cached
    ? { ...cached, revision: baseRevision }
    : {
        revision: baseRevision,
        title: '',
        description: null,
        sharing: 'public',
        artwork_url: null,
        track_urns: [],
        tracks_json: [],
        deleted: false,
      };
}

export function notifyPlaylistEdit(
  playlistUrn: string,
  edit: { order?: string[]; add?: string; remove?: string; position?: 'start' | 'end' },
): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;

  const snap = readPlaylistSnapshot(playlistUrn);
  let nextUrns = [...snap.track_urns];
  if (Array.isArray(edit.order)) {
    nextUrns = [...edit.order];
  } else if (edit.add) {
    if (edit.position === 'start') {
      nextUrns = [edit.add, ...nextUrns.filter((u) => u !== edit.add)];
    } else if (!nextUrns.includes(edit.add)) {
      nextUrns.push(edit.add);
    }
  } else if (edit.remove) {
    nextUrns = nextUrns.filter((u) => u !== edit.remove);
  }

  const trackByUrn = resolveTracksFromCaches(
    nextUrns,
    new Map(snap.tracks_json.map((t) => [t.urn, t])),
  );

  const nextTracks = nextUrns
    .map((u) => trackByUrn.get(u))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const nextState: CachedPlaylistState = {
    ...snap,
    revision: snap.revision + 1,
    track_urns: nextUrns,
    tracks_json: nextTracks,
    deleted: false,
  };
  rememberPlaylistCache(playlistUrn, nextState);
  useSyncStore.getState().setPlaylistRevision(playlistUrn, nextState.revision);

  activeEngine.enqueue('sync_playlists', {
    playlist_urn: playlistUrn,
    title: nextState.title,
    description: nextState.description,
    sharing: nextState.sharing,
    artwork_url: nextState.artwork_url,
    track_urns: nextState.track_urns,
    tracks_json: nextState.tracks_json,
    deleted: false,
    revision: nextState.revision,
  });
}

export function notifyPlaylistDetails(
  playlistUrn: string,
  details: { title: string; description: string },
): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;
  const snap = readPlaylistSnapshot(playlistUrn);
  const nextState: CachedPlaylistState = {
    ...snap,
    revision: snap.revision + 1,
    title: details.title,
    description: details.description || null,
    deleted: false,
  };
  rememberPlaylistCache(playlistUrn, nextState);
  useSyncStore.getState().setPlaylistRevision(playlistUrn, nextState.revision);

  activeEngine.enqueue('sync_playlists', {
    playlist_urn: playlistUrn,
    title: nextState.title,
    description: nextState.description,
    sharing: nextState.sharing,
    artwork_url: nextState.artwork_url,
    track_urns: nextState.track_urns,
    tracks_json: nextState.tracks_json,
    deleted: false,
    revision: nextState.revision,
  });
}

export function notifyPlaylistSharing(playlistUrn: string, sharing: 'public' | 'private'): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;
  const snap = readPlaylistSnapshot(playlistUrn);
  const nextState: CachedPlaylistState = {
    ...snap,
    revision: snap.revision + 1,
    sharing,
    deleted: false,
  };
  rememberPlaylistCache(playlistUrn, nextState);
  useSyncStore.getState().setPlaylistRevision(playlistUrn, nextState.revision);

  activeEngine.enqueue('sync_playlists', {
    playlist_urn: playlistUrn,
    title: nextState.title,
    description: nextState.description,
    sharing: nextState.sharing,
    artwork_url: nextState.artwork_url,
    track_urns: nextState.track_urns,
    tracks_json: nextState.tracks_json,
    deleted: false,
    revision: nextState.revision,
  });
}

export function notifyPlaylistCreated(params: {
  urn: string;
  title: string;
  sharing?: 'public' | 'private';
  trackUrns?: string[];
  tracks?: Track[];
}): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;
  const prevSnap = readPlaylistSnapshot(params.urn);
  const tracks = params.tracks ?? [];
  const trackUrns = params.trackUrns ?? tracks.map((t) => t.urn);
  const seed = new Map(tracks.map((t) => [t.urn, toTrackSummary(t)]));
  const resolved = resolveTracksFromCaches(trackUrns, seed);
  const tracksJson = trackUrns
    .map((u) => resolved.get(u))
    .filter((t): t is TrackSummary => Boolean(t));

  const nextState: CachedPlaylistState = {
    revision: prevSnap.revision + 1,
    title: params.title,
    description: null,
    sharing: params.sharing ?? 'public',
    artwork_url: tracksJson[0]?.artwork_url ?? null,
    track_urns: trackUrns,
    tracks_json: tracksJson,
    deleted: false,
  };
  rememberPlaylistCache(params.urn, nextState);
  useSyncStore.getState().setPlaylistRevision(params.urn, nextState.revision);

  activeEngine.enqueue('sync_playlists', {
    playlist_urn: params.urn,
    title: nextState.title,
    description: nextState.description,
    sharing: nextState.sharing,
    artwork_url: nextState.artwork_url,
    track_urns: nextState.track_urns,
    tracks_json: nextState.tracks_json,
    deleted: false,
    revision: nextState.revision,
  });
}

export function notifyPlaylistDeleted(playlistUrn: string): void {
  ensureSyncRuntimeStarted();
  if (!activeEngine || activeEngine.isSuppressed) return;
  const snap = readPlaylistSnapshot(playlistUrn);
  const nextState: CachedPlaylistState = {
    ...snap,
    revision: snap.revision + 1,
    track_urns: [],
    tracks_json: [],
    deleted: true,
  };
  rememberPlaylistCache(playlistUrn, nextState);
  useSyncStore.getState().setPlaylistRevision(playlistUrn, nextState.revision);

  activeEngine.enqueue('sync_playlists', {
    playlist_urn: playlistUrn,
    title: nextState.title,
    description: nextState.description,
    sharing: nextState.sharing,
    artwork_url: nextState.artwork_url,
    track_urns: [],
    tracks_json: [],
    deleted: true,
    revision: nextState.revision,
  });
}
