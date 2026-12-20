import type { Track } from '../../stores/player';

export const SYNC_TABLES = [
  'sync_likes',
  'sync_playlists',
  'sync_history',
  'sync_queue',
  'sync_playback',
] as const;

export type SyncTableName = (typeof SYNC_TABLES)[number];

export const PERSISTED_QUEUE_BEHIND = 30;
export const PERSISTED_QUEUE_WINDOW = 300;
export const HISTORY_SYNC_LIMIT = 200;

export interface TrackSummary {
  id: number;
  urn: string;
  title: string;
  duration: number;
  artwork_url: string | null;
  user: {
    id: number;
    urn: string;
    username: string;
    avatar_url: string;
  };
}

export function toTrackSummary(track: Track): TrackSummary {
  return {
    id: Number.isFinite(track.id) ? track.id : 0,
    urn: track.urn,
    title: track.title || '',
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    artwork_url: track.artwork_url ?? null,
    user: {
      id: Number.isFinite(track.user?.id) ? track.user.id : 0,
      urn: track.user?.urn ?? '',
      username: track.user?.username ?? '',
      avatar_url: track.user?.avatar_url ?? '',
    },
  };
}

export function fromTrackSummary(
  summary: TrackSummary | Partial<TrackSummary> | null | undefined,
): Track | null {
  if (!summary || typeof summary.urn !== 'string' || !summary.urn) return null;
  return {
    id: typeof summary.id === 'number' ? summary.id : 0,
    urn: summary.urn,
    title: typeof summary.title === 'string' ? summary.title : '',
    duration: typeof summary.duration === 'number' ? summary.duration : 0,
    artwork_url: summary.artwork_url ?? null,
    user: {
      id: typeof summary.user?.id === 'number' ? summary.user.id : 0,
      urn: typeof summary.user?.urn === 'string' ? summary.user.urn : '',
      username: typeof summary.user?.username === 'string' ? summary.user.username : '',
      avatar_url: typeof summary.user?.avatar_url === 'string' ? summary.user.avatar_url : '',
    },
  };
}

export interface SyncBaseRow {
  user_urn: string;
  updated_at: number;
  device_id: string;
}

export interface SyncLikeRow extends SyncBaseRow {
  track_urn: string;
  liked: boolean;
  track_json: TrackSummary | null;
}

export interface SyncPlaylistRow extends SyncBaseRow {
  playlist_urn: string;
  title: string;
  description: string | null;
  sharing: string;
  artwork_url: string | null;
  track_urns: string[];
  tracks_json: TrackSummary[];
  deleted: boolean;
  revision: number;
}

export interface SyncHistoryRow extends SyncBaseRow {
  entry_id: string;
  track_urn: string;
  title: string;
  artist_name: string;
  artist_urn: string | null;
  artwork_url: string | null;
  duration_ms: number;
  played_at: number;
}

export interface SyncQueueRow extends SyncBaseRow {
  queue_json: TrackSummary[];
  original_queue_json: TrackSummary[] | null;
  queue_index: number;
  shuffle: boolean;
  repeat: 'off' | 'one' | 'all';
}

export interface SyncPlaybackRow extends SyncBaseRow {
  track_urn: string | null;
  track_json: TrackSummary | null;
  position_ms: number;
  is_playing: boolean;
  playback_rate: number;
}

export interface SyncRowMap {
  sync_likes: SyncLikeRow;
  sync_playlists: SyncPlaylistRow;
  sync_history: SyncHistoryRow;
  sync_queue: SyncQueueRow;
  sync_playback: SyncPlaybackRow;
}

export type AnySyncRow = SyncRowMap[SyncTableName];

export interface OutboxMutation<T extends SyncTableName = SyncTableName> {
  table: T;
  entityKey: string;
  row: SyncRowMap[T];
  enqueuedAt: number;
  attempts: number;
}

export type SyncWatermarks = Record<SyncTableName, number>;

export function emptyWatermarks(): SyncWatermarks {
  return {
    sync_likes: 0,
    sync_playlists: 0,
    sync_history: 0,
    sync_queue: 0,
    sync_playback: 0,
  };
}

export interface SyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  syncKey: string;
  deviceId: string;
  deviceName: string;
  enabled: boolean;
}

export type SyncConnectionStatus =
  | 'disabled'
  | 'idle'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'error';

export interface SyncSnapshot {
  likes: SyncLikeRow[];
  playlists: SyncPlaylistRow[];
  history: SyncHistoryRow[];
  queue: SyncQueueRow | null;
  playback: SyncPlaybackRow | null;
  serverOffsetMs: number | null;
}

export interface LwwStamp {
  updatedAt: number;
  deviceId: string;
}

export function isSyncConfigured(
  config: Pick<SyncConfig, 'supabaseUrl' | 'supabaseAnonKey' | 'syncKey'>,
): boolean {
  return Boolean(
    config.supabaseUrl.trim() && config.supabaseAnonKey.trim() && config.syncKey.trim(),
  );
}
