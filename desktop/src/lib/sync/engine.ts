import { createSyncClock, type SyncClock, winsLww } from './clock';
import {
  coalesceMutation,
  makeEntityKey,
  markAttemptFailed,
  removeSettledMutations,
} from './outbox';
import {
  type IncomingSyncNudge,
  type PostgresChangePayload,
  SupabaseSyncTransport,
  SyncHttpError,
} from './supabase-transport';
import {
  emptyWatermarks,
  type LwwStamp,
  type OutboxMutation,
  SYNC_TABLES,
  type SyncConfig,
  type SyncConnectionStatus,
  type SyncHistoryRow,
  type SyncLikeRow,
  type SyncPlaybackRow,
  type SyncPlaylistRow,
  type SyncQueueRow,
  type SyncRowMap,
  type SyncTableName,
  type SyncWatermarks,
} from './types';

export interface SyncStorageAdapter {
  getWatermarks(): SyncWatermarks;
  setWatermarks(watermarks: SyncWatermarks): void;
  getOutbox(): OutboxMutation[];
  setOutbox(outbox: OutboxMutation[]): void;
  getServerClockOffsetMs(): number;
  setServerClockOffsetMs(offsetMs: number): void;
  getRegisteredSyncKey?(userUrn: string): string | null;
  setRegisteredSyncKey?(userUrn: string, syncKey: string): void;
  setStatus?(status: SyncConnectionStatus): void;
  setLastError?(error: string | null): void;
  setLastSyncedAt?(at: number | null): void;
}

export interface SyncApplyAdapter {
  applyLike?(row: SyncLikeRow): void | Promise<void>;
  applyPlaylist?(row: SyncPlaylistRow): void | Promise<void>;
  applyHistory?(rows: SyncHistoryRow[]): void | Promise<void>;
  applyQueue?(row: SyncQueueRow): void | Promise<void>;
  applyPlayback?(row: SyncPlaybackRow, context: { isInitialPull: boolean }): void | Promise<void>;
}

export interface SyncEngineOptions {
  config: SyncConfig;
  userUrn: string;
  storage: SyncStorageAdapter;
  apply?: SyncApplyAdapter;
  transport?: SupabaseSyncTransport;
}

interface PlaylistStamp extends LwwStamp {
  revision: number;
  deleted: boolean;
}

const PERMANENT_CLIENT_ERROR_STATUSES = new Set([400, 401, 403, 404]);

export function createMemorySyncStorage(): SyncStorageAdapter {
  let watermarks = emptyWatermarks();
  let outbox: OutboxMutation[] = [];
  let offsetMs = 0;
  const registeredKeys = new Map<string, string>();
  return {
    getWatermarks: () => ({ ...watermarks }),
    setWatermarks: (next) => {
      watermarks = { ...next };
    },
    getOutbox: () => [...outbox],
    setOutbox: (next) => {
      outbox = [...next];
    },
    getServerClockOffsetMs: () => offsetMs,
    setServerClockOffsetMs: (next) => {
      offsetMs = next;
    },
    getRegisteredSyncKey: (userUrn) => registeredKeys.get(userUrn) ?? null,
    setRegisteredSyncKey: (userUrn, syncKey) => {
      registeredKeys.set(userUrn, syncKey);
    },
  };
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

export class SyncEngine {
  private config: SyncConfig;
  private userUrn: string;
  private storage: SyncStorageAdapter;
  private apply: SyncApplyAdapter;
  private transport: SupabaseSyncTransport;
  private started = false;
  private registered = false;
  private hasCompletedInitialPull = false;
  private runEpoch = 0;
  private clock: SyncClock;
  private suppressionDepth = 0;
  private stamps = new Map<string, LwwStamp>();
  private playlistStamps = new Map<string, PlaylistStamp>();
  private syncInFlight: Promise<void> | null = null;
  private flushInFlight: Promise<boolean> | null = null;
  private flushQueued = false;
  private pullInFlight: Promise<void> | null = null;
  private pullQueued = false;
  private pullFetchStarted = false;

  private onOnlineBound = () => this.handleEnvironmentChange();
  private onOfflineBound = () => this.handleEnvironmentChange();
  private onVisibilityBound = () => this.handleEnvironmentChange();

  constructor(options: SyncEngineOptions) {
    this.config = { ...options.config };
    this.userUrn = options.userUrn;
    this.storage = options.storage;
    this.apply = options.apply ?? {};
    this.clock = createSyncClock(0, this.storage.getServerClockOffsetMs());

    this.transport =
      options.transport ??
      new SupabaseSyncTransport(this.config, this.userUrn, {
        onPostgresChange: (change) => {
          void this.handleRealtimeChange(change);
        },
        onBroadcastNudge: (nudge) => {
          void this.handleBroadcastNudge(nudge);
        },
        onRealtimeConnected: () => {
          if (!this.started) return;
          this.storage.setStatus?.('syncing');
          this.storage.setLastError?.(null);
          void this.syncNow();
        },
        onRealtimeDisconnected: () => {
          if (this.started && !isBrowserOnline()) {
            this.storage.setStatus?.('offline');
          }
        },
        onClockOffset: (offsetMs) => {
          this.clock.observeOffset(offsetMs);
          this.storage.setServerClockOffsetMs(offsetMs);
        },
        onError: (err) => {
          if (!this.started) return;
          this.storage.setLastError?.(err.message);
          this.storage.setStatus?.('error');
        },
      });
  }

  get isSuppressed(): boolean {
    return this.suppressionDepth > 0;
  }

  getTransport(): SupabaseSyncTransport {
    return this.transport;
  }

  runSuppressed<R>(fn: () => R): R {
    this.suppressionDepth++;
    try {
      return fn();
    } finally {
      this.suppressionDepth--;
    }
  }

  updateConfig(config: SyncConfig, userUrn: string): void {
    const keyChanged =
      config.supabaseUrl !== this.config.supabaseUrl ||
      config.supabaseAnonKey !== this.config.supabaseAnonKey ||
      config.syncKey !== this.config.syncKey ||
      userUrn !== this.userUrn;

    this.runEpoch++;
    this.config = { ...config };
    this.userUrn = userUrn;

    if (keyChanged) {
      this.registered = false;
      this.hasCompletedInitialPull = false;
      this.stamps.clear();
      this.playlistStamps.clear();
      this.pullQueued = false;
      this.syncInFlight = null;
      this.clock.reset(0, this.storage.getServerClockOffsetMs());
    }

    this.transport.updateConfig(this.config, this.userUrn);

    if (keyChanged && this.started) {
      void this.syncNow();
    }
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const epoch = this.runEpoch;
    this.attachEnvironmentListeners();
    this.transport.armRealtime();

    if (!isBrowserOnline()) {
      this.storage.setStatus?.('offline');
      return;
    }

    this.storage.setStatus?.('connecting');
    await this.ensureRegistered();
    if (!this.started || epoch !== this.runEpoch) return;

    this.transport.connectRealtime();
    await this.syncNow();
  }

  stop(): void {
    this.started = false;
    this.runEpoch++;
    this.pullQueued = false;
    this.flushQueued = false;
    this.syncInFlight = null;
    this.detachEnvironmentListeners();
    this.transport.dispose();
    this.storage.setStatus?.(this.config.enabled ? 'idle' : 'disabled');
  }

  async syncNow(): Promise<void> {
    if (!this.started) return;
    if (this.syncInFlight) return this.syncInFlight;

    const epoch = this.runEpoch;
    const run = (async () => {
      if (!isBrowserOnline()) {
        this.storage.setStatus?.('offline');
        return;
      }

      const okReg = await this.ensureRegistered();
      if (!okReg || !this.started || epoch !== this.runEpoch) return;

      await this.flushOutbox();
      if (!this.started || epoch !== this.runEpoch) return;

      await this.pullAndReconcile({ full: !this.hasCompletedInitialPull });
    })().finally(() => {
      if (this.syncInFlight === run) {
        this.syncInFlight = null;
      }
    });

    this.syncInFlight = run;
    return run;
  }

  enqueue<T extends SyncTableName>(
    table: T,
    fields: Omit<SyncRowMap[T], 'user_urn' | 'updated_at' | 'device_id'>,
    options?: { flush?: boolean },
  ): OutboxMutation<T> | null {
    if (this.suppressionDepth > 0 || !this.userUrn) return null;

    const updatedAt = this.clock.issue(this.storage.getServerClockOffsetMs());

    const row = {
      ...fields,
      user_urn: this.userUrn,
      updated_at: updatedAt,
      device_id: this.config.deviceId,
    } as SyncRowMap[T];

    const entityKey = makeEntityKey(table, row);
    const stampKey = `${table}\0${entityKey}`;
    this.stamps.set(stampKey, { updatedAt, deviceId: this.config.deviceId });

    if (table === 'sync_playlists') {
      const pl = row as SyncPlaylistRow;
      this.playlistStamps.set(pl.playlist_urn, {
        updatedAt,
        deviceId: this.config.deviceId,
        revision: pl.revision,
        deleted: pl.deleted,
      });
    }

    const mutation: OutboxMutation<T> = {
      table,
      entityKey,
      row,
      enqueuedAt: Date.now(),
      attempts: 0,
    };

    const nextOutbox = coalesceMutation(this.storage.getOutbox(), mutation);
    this.storage.setOutbox(nextOutbox);

    if (options?.flush !== false && this.started && isBrowserOnline()) {
      void this.flushOutbox();
    } else if (!isBrowserOnline()) {
      this.storage.setStatus?.('offline');
    }

    return mutation;
  }

  async flushOutbox(): Promise<boolean> {
    if (this.flushInFlight) {
      this.flushQueued = true;
      return this.flushInFlight;
    }

    const run = async (): Promise<boolean> => {
      let allSucceeded = true;
      do {
        this.flushQueued = false;
        const epoch = this.runEpoch;
        const targetUserUrn = this.userUrn;
        const snapshot = this.storage.getOutbox().filter((m) => m.row.user_urn === targetUserUrn);
        if (snapshot.length === 0) break;

        if (!isBrowserOnline()) {
          if (this.started && epoch === this.runEpoch) {
            this.storage.setStatus?.('offline');
          }
          allSucceeded = false;
          break;
        }

        const okReg = await this.ensureRegistered();
        if (!okReg || !this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
          allSucceeded = false;
          break;
        }

        this.storage.setStatus?.('syncing');

        for (const table of SYNC_TABLES) {
          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            return false;
          }

          const batch = snapshot.filter((m) => m.table === table);
          if (batch.length === 0) continue;

          try {
            const rows = batch.map((m) => m.row) as SyncRowMap[typeof table][];
            await this.transport.upsertRows(table, rows);

            if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
              return false;
            }

            const latestOutbox = this.storage.getOutbox();
            this.storage.setOutbox(removeSettledMutations(latestOutbox, batch));

            const wm = this.storage.getWatermarks();
            let maxUpdated = wm[table] ?? 0;
            let batchMaxUpdated = 0;
            for (const m of batch) {
              if (m.row.updated_at > maxUpdated) maxUpdated = m.row.updated_at;
              if (m.row.updated_at > batchMaxUpdated) batchMaxUpdated = m.row.updated_at;
            }
            if (maxUpdated > wm[table]) {
              this.storage.setWatermarks({ ...wm, [table]: maxUpdated });
            }
            this.storage.setLastError?.(null);
            this.storage.setLastSyncedAt?.(Date.now());

            try {
              this.transport.broadcastNudge({
                table,
                updatedAt: batchMaxUpdated || maxUpdated,
                deviceId: this.config.deviceId,
              });
            } catch {
              // Non-fatal if Realtime WS is disconnected
            }
          } catch (error) {
            if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
              return false;
            }

            const latestOutbox = this.storage.getOutbox();
            if (
              error instanceof SyncHttpError &&
              PERMANENT_CLIENT_ERROR_STATUSES.has(error.status)
            ) {
              console.warn(`[Sync] Dropping poisoned ${table} batch (HTTP ${error.status})`);
              this.storage.setOutbox(removeSettledMutations(latestOutbox, batch));
              this.handleNetworkError(error);
              allSucceeded = false;
              continue;
            }

            allSucceeded = false;
            this.storage.setOutbox(markAttemptFailed(latestOutbox, batch));
            this.handleNetworkError(error);
            if (!isBrowserOnline() || (error instanceof SyncHttpError && error.status === 503)) {
              this.storage.setStatus?.('offline');
              return false;
            }
          }
        }
      } while (this.flushQueued && this.started);

      if (
        allSucceeded &&
        this.started &&
        this.storage.getOutbox().filter((m) => m.row.user_urn === this.userUrn).length === 0
      ) {
        this.storage.setStatus?.('synced');
      }
      return allSucceeded;
    };

    const p = run().finally(() => {
      if (this.flushInFlight === p) {
        this.flushInFlight = null;
      }
    });
    this.flushInFlight = p;
    return p;
  }

  async pullAndReconcile(opts?: { full?: boolean }): Promise<void> {
    if (this.pullInFlight) {
      if (this.pullFetchStarted || opts?.full) {
        this.pullQueued = true;
      }
      return this.pullInFlight;
    }

    let forceFullNext = Boolean(opts?.full);

    const run = async (): Promise<void> => {
      do {
        this.pullQueued = false;
        this.pullFetchStarted = false;
        const epoch = this.runEpoch;
        const targetUserUrn = this.userUrn;

        if (!this.started) return;

        if (!isBrowserOnline()) {
          this.storage.setStatus?.('offline');
          return;
        }

        const okReg = await this.ensureRegistered();
        if (!okReg) return;
        if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
          if (!this.started) return;
          continue;
        }

        this.storage.setStatus?.('syncing');
        const isInitialPull = !this.hasCompletedInitialPull;
        const useFull = forceFullNext || isInitialPull;
        forceFullNext = false;

        try {
          const watermarks = useFull ? emptyWatermarks() : this.storage.getWatermarks();
          this.pullFetchStarted = true;
          const snapshot = await this.transport.pullSnapshot(watermarks);

          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            if (!this.started) return;
            continue;
          }

          if (snapshot.serverOffsetMs !== null) {
            this.clock.observeOffset(snapshot.serverOffsetMs);
            this.storage.setServerClockOffsetMs(snapshot.serverOffsetMs);
          }

          await this.applyLikes(snapshot.likes);
          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            if (!this.started) return;
            continue;
          }

          await this.applyPlaylists(snapshot.playlists);
          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            if (!this.started) return;
            continue;
          }

          await this.applyHistoryRows(snapshot.history);
          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            if (!this.started) return;
            continue;
          }

          if (snapshot.queue) {
            await this.applyQueueRow(snapshot.queue);
            if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
              if (!this.started) return;
              continue;
            }
          }

          if (snapshot.playback) {
            await this.applyPlaybackRow(snapshot.playback, isInitialPull);
            if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
              if (!this.started) return;
              continue;
            }
          }

          this.hasCompletedInitialPull = true;
          this.storage.setLastError?.(null);
          this.storage.setLastSyncedAt?.(Date.now());
          const remainingForUser = this.storage
            .getOutbox()
            .filter((m) => m.row.user_urn === targetUserUrn).length;
          this.storage.setStatus?.(remainingForUser > 0 ? 'syncing' : 'synced');
        } catch (error) {
          if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
            if (!this.started) return;
            continue;
          }
          this.handleNetworkError(error);
        }
      } while (this.pullQueued && this.started);
    };

    const p = run().finally(() => {
      if (this.pullInFlight === p) {
        this.pullInFlight = null;
        this.pullFetchStarted = false;
      }
    });
    this.pullInFlight = p;
    return p;
  }

  async handleBroadcastNudge(nudge: IncomingSyncNudge): Promise<void> {
    if (!this.started) return;
    if (nudge.device_id && nudge.device_id === this.config.deviceId) return;
    await this.pullAndReconcile({ full: !this.hasCompletedInitialPull });
  }

  async handleRealtimeChange(change: PostgresChangePayload): Promise<void> {
    if (!this.started || change.eventType === 'DELETE') return;
    const raw = change.new;
    if (!raw || typeof raw !== 'object') return;
    const userUrn = raw.user_urn;
    if (userUrn !== this.userUrn) return;
    if (raw.device_id === this.config.deviceId) return;

    switch (change.table) {
      case 'sync_likes':
        await this.applyLikes([raw as SyncLikeRow]);
        break;
      case 'sync_playlists':
        await this.applyPlaylists([raw as SyncPlaylistRow]);
        break;
      case 'sync_history':
        await this.applyHistoryRows([raw as SyncHistoryRow]);
        break;
      case 'sync_queue':
        await this.applyQueueRow(raw as SyncQueueRow);
        break;
      case 'sync_playback':
        await this.applyPlaybackRow(raw as SyncPlaybackRow, false);
        break;
    }
    this.storage.setLastSyncedAt?.(Date.now());
  }

  private async ensureRegistered(): Promise<boolean> {
    if (this.registered) return true;
    const epoch = this.runEpoch;
    const targetUserUrn = this.userUrn;
    const targetSyncKey = this.config.syncKey;
    const previousKey = this.storage.getRegisteredSyncKey?.(targetUserUrn);
    const rotationKey = previousKey && previousKey !== targetSyncKey ? previousKey : undefined;

    try {
      let res: { user_urn: string; updated_at: number; offsetMs: number | null };
      try {
        res = await this.transport.registerAccount(rotationKey);
      } catch (err) {
        if (rotationKey && err instanceof SyncHttpError && err.status === 403) {
          res = await this.transport.registerAccount();
        } else {
          throw err;
        }
      }

      if (!this.started || epoch !== this.runEpoch || this.userUrn !== targetUserUrn) {
        return false;
      }
      if (res.offsetMs !== null) {
        this.clock.observeOffset(res.offsetMs);
        this.storage.setServerClockOffsetMs(res.offsetMs);
      }
      this.storage.setRegisteredSyncKey?.(targetUserUrn, targetSyncKey);
      this.registered = true;
      return true;
    } catch (error) {
      if (this.started && epoch === this.runEpoch) {
        this.handleNetworkError(error);
      }
      return false;
    }
  }

  private handleNetworkError(error: unknown): void {
    if (!this.started) return;
    if (!isBrowserOnline() || (error instanceof SyncHttpError && error.status === 503)) {
      this.storage.setStatus?.('offline');
      this.storage.setLastError?.('Offline');
      return;
    }
    const msg = error instanceof Error ? error.message : String(error);
    this.storage.setStatus?.('error');
    this.storage.setLastError?.(msg);
  }

  private shouldAcceptRow<T extends SyncTableName>(table: T, row: SyncRowMap[T]): boolean {
    if (!row || row.user_urn !== this.userUrn) return false;
    const entityKey = makeEntityKey(table, row);
    const incoming: LwwStamp = {
      updatedAt: Number(row.updated_at) || 0,
      deviceId: String(row.device_id ?? ''),
    };

    const pending = this.storage
      .getOutbox()
      .find(
        (m) => m.row.user_urn === this.userUrn && m.table === table && m.entityKey === entityKey,
      );
    if (pending) {
      const pendingStamp: LwwStamp = {
        updatedAt: pending.row.updated_at,
        deviceId: pending.row.device_id,
      };
      if (!winsLww(incoming, pendingStamp)) {
        return false;
      }
    }

    const stampKey = `${table}\0${entityKey}`;
    const current = this.stamps.get(stampKey);
    if (current && !winsLww(incoming, current)) {
      return false;
    }

    return true;
  }

  private recordAcceptedStamp<T extends SyncTableName>(table: T, row: SyncRowMap[T]): void {
    const entityKey = makeEntityKey(table, row);
    const stampKey = `${table}\0${entityKey}`;
    const updatedAt = Number(row.updated_at) || 0;
    const deviceId = String(row.device_id ?? '');

    this.stamps.set(stampKey, { updatedAt, deviceId });
    if (deviceId === this.config.deviceId) {
      this.clock.observeIssued(updatedAt, this.storage.getServerClockOffsetMs());
    }

    const wm = this.storage.getWatermarks();
    if (updatedAt > (wm[table] ?? 0)) {
      this.storage.setWatermarks({ ...wm, [table]: updatedAt });
    }
  }

  private async applyLikes(rows: SyncLikeRow[]): Promise<void> {
    for (const row of rows) {
      if (!this.shouldAcceptRow('sync_likes', row)) continue;
      this.recordAcceptedStamp('sync_likes', row);
      if (row.device_id === this.config.deviceId && this.hasCompletedInitialPull) continue;
      await this.runSuppressedAsync(() => this.apply.applyLike?.(row));
    }
  }

  private async applyPlaylists(rows: SyncPlaylistRow[]): Promise<void> {
    for (const row of rows) {
      if (row.user_urn !== this.userUrn) continue;
      if (!this.shouldAcceptRow('sync_playlists', row)) continue;

      const known = this.playlistStamps.get(row.playlist_urn);
      const incomingStamp: LwwStamp = {
        updatedAt: Number(row.updated_at) || 0,
        deviceId: String(row.device_id ?? ''),
      };
      const incomingRev = Number(row.revision) || 0;

      if (known) {
        if (known.deleted && !row.deleted) {
          if (!(incomingRev > known.revision && winsLww(incomingStamp, known))) {
            continue;
          }
        } else if (
          !(
            incomingRev > known.revision ||
            (incomingRev === known.revision && winsLww(incomingStamp, known))
          )
        ) {
          continue;
        }
      }

      this.recordAcceptedStamp('sync_playlists', row);
      this.playlistStamps.set(row.playlist_urn, {
        updatedAt: incomingStamp.updatedAt,
        deviceId: incomingStamp.deviceId,
        revision: incomingRev,
        deleted: Boolean(row.deleted),
      });

      if (row.device_id === this.config.deviceId && this.hasCompletedInitialPull) continue;
      await this.runSuppressedAsync(() => this.apply.applyPlaylist?.(row));
    }
  }

  private async applyHistoryRows(rows: SyncHistoryRow[]): Promise<void> {
    const accepted: SyncHistoryRow[] = [];
    for (const row of rows) {
      if (!this.shouldAcceptRow('sync_history', row)) continue;
      this.recordAcceptedStamp('sync_history', row);
      if (row.device_id === this.config.deviceId && this.hasCompletedInitialPull) continue;
      accepted.push(row);
    }
    if (accepted.length > 0) {
      await this.runSuppressedAsync(() => this.apply.applyHistory?.(accepted));
    }
  }

  private async applyQueueRow(row: SyncQueueRow): Promise<void> {
    if (!this.shouldAcceptRow('sync_queue', row)) return;
    this.recordAcceptedStamp('sync_queue', row);
    if (row.device_id === this.config.deviceId && this.hasCompletedInitialPull) return;
    await this.runSuppressedAsync(() => this.apply.applyQueue?.(row));
  }

  private async applyPlaybackRow(row: SyncPlaybackRow, isInitialPull: boolean): Promise<void> {
    if (!this.shouldAcceptRow('sync_playback', row)) return;
    this.recordAcceptedStamp('sync_playback', row);
    if (row.device_id === this.config.deviceId && this.hasCompletedInitialPull) return;
    await this.runSuppressedAsync(() => this.apply.applyPlayback?.(row, { isInitialPull }));
  }

  private async runSuppressedAsync(fn: () => void | Promise<void> | undefined): Promise<void> {
    this.suppressionDepth++;
    try {
      await fn();
    } finally {
      this.suppressionDepth--;
    }
  }

  private handleEnvironmentChange(): void {
    void this.handleEnvironmentChangeAsync();
  }

  private async handleEnvironmentChangeAsync(): Promise<void> {
    if (!this.started) return;
    if (!isBrowserOnline()) {
      this.transport.handleEnvironmentChange();
      this.storage.setStatus?.('offline');
      return;
    }
    if (!this.registered) {
      const ok = await this.ensureRegistered();
      if (!ok || !this.started || !isBrowserOnline()) return;
    }
    const { shouldSync } = this.transport.handleEnvironmentChange();
    if (shouldSync && isDocumentVisible()) {
      await this.syncNow();
    }
  }

  private attachEnvironmentListeners(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnlineBound);
      window.addEventListener('offline', this.onOfflineBound);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityBound);
    }
  }

  private detachEnvironmentListeners(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnlineBound);
      window.removeEventListener('offline', this.onOfflineBound);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityBound);
    }
  }
}
