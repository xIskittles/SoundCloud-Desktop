import { winsLww } from './clock';
import {
  HISTORY_SYNC_LIMIT,
  type OutboxMutation,
  type SyncHistoryRow,
  type SyncLikeRow,
  type SyncPlaybackRow,
  type SyncPlaylistRow,
  type SyncRowMap,
  type SyncTableName,
} from './types';

export function makeEntityKey<T extends SyncTableName>(
  table: T,
  row: Partial<SyncRowMap[T]>,
): string {
  switch (table) {
    case 'sync_likes':
      return `${row.user_urn ?? ''}::${(row as Partial<SyncLikeRow>).track_urn ?? ''}`;
    case 'sync_playlists':
      return `${row.user_urn ?? ''}::${(row as Partial<SyncPlaylistRow>).playlist_urn ?? ''}`;
    case 'sync_history':
      return `${row.user_urn ?? ''}::${(row as Partial<SyncHistoryRow>).entry_id ?? ''}`;
    case 'sync_queue':
      return `${row.user_urn ?? ''}::queue`;
    case 'sync_playback':
      return `${row.user_urn ?? ''}::playback`;
  }
}

export function coalesceMutation(
  outbox: ReadonlyArray<OutboxMutation>,
  next: OutboxMutation,
): OutboxMutation[] {
  const result = [...outbox];
  const idx = result.findIndex(
    (entry) => entry.table === next.table && entry.entityKey === next.entityKey,
  );

  if (idx >= 0) {
    const existing = result[idx];
    const incomingWins = winsLww(
      { updatedAt: next.row.updated_at, deviceId: next.row.device_id },
      { updatedAt: existing.row.updated_at, deviceId: existing.row.device_id },
    );

    if (existing.table === 'sync_playlists' && next.table === 'sync_playlists') {
      const existingPl = existing.row as SyncPlaylistRow;
      const nextPl = next.row as SyncPlaylistRow;
      const nextRev = Number(nextPl.revision) || 0;
      const existingRev = Number(existingPl.revision) || 0;
      if (existingPl.deleted && !nextPl.deleted) {
        if (!(nextRev > existingRev && incomingWins)) {
          return result;
        }
      } else if (!(nextRev > existingRev || (nextRev === existingRev && incomingWins))) {
        return result;
      }
    } else if (!incomingWins) {
      return result;
    }

    result.splice(idx, 1);
  }

  result.push(next);

  if (next.table === 'sync_history') {
    const historyCount = result.reduce(
      (count, m) => (m.table === 'sync_history' ? count + 1 : count),
      0,
    );
    if (historyCount > HISTORY_SYNC_LIMIT) {
      let toDrop = historyCount - HISTORY_SYNC_LIMIT;
      return result.filter((m) => {
        if (toDrop > 0 && m.table === 'sync_history') {
          toDrop--;
          return false;
        }
        return true;
      });
    }
  }

  return result;
}

export function removeSettledMutations(
  outbox: ReadonlyArray<OutboxMutation>,
  settled: ReadonlyArray<OutboxMutation>,
): OutboxMutation[] {
  if (settled.length === 0) return [...outbox];
  const settledMap = new Map<string, OutboxMutation>();
  for (const item of settled) {
    settledMap.set(`${item.table}\0${item.entityKey}`, item);
  }

  return outbox.filter((entry) => {
    const done = settledMap.get(`${entry.table}\0${entry.entityKey}`);
    if (!done) return true;
    // Keep if a newer mutation for the same entity was coalesced while flushing.
    return entry.row.updated_at > done.row.updated_at;
  });
}

export function markAttemptFailed(
  outbox: ReadonlyArray<OutboxMutation>,
  failed: ReadonlyArray<OutboxMutation>,
): OutboxMutation[] {
  if (failed.length === 0) return [...outbox];
  const failedKeys = new Set(failed.map((m) => `${m.table}\0${m.entityKey}`));
  return outbox.map((entry) =>
    failedKeys.has(`${entry.table}\0${entry.entityKey}`)
      ? { ...entry, attempts: entry.attempts + 1 }
      : entry,
  );
}

export type { SyncPlaybackRow };
