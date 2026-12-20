import { estimateClockOffsetMs } from './clock';
import {
  HISTORY_SYNC_LIMIT,
  type SyncConfig,
  type SyncHistoryRow,
  type SyncLikeRow,
  type SyncPlaybackRow,
  type SyncPlaylistRow,
  type SyncQueueRow,
  type SyncRowMap,
  type SyncSnapshot,
  type SyncTableName,
  type SyncWatermarks,
} from './types';

export interface PostgresChangePayload<T extends SyncTableName = SyncTableName> {
  schema: string;
  table: T;
  commit_timestamp?: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Partial<SyncRowMap[T]>;
  old: Partial<SyncRowMap[T]>;
}

export interface SyncNudgePayload {
  table: SyncTableName;
  updatedAt: number;
  deviceId: string;
}

export interface IncomingSyncNudge {
  table?: SyncTableName;
  updated_at?: number;
  device_id?: string;
}

export interface TransportCallbacks {
  onPostgresChange?: (change: PostgresChangePayload) => void;
  onBroadcastNudge?: (nudge: IncomingSyncNudge) => void;
  onRealtimeConnected?: () => void;
  onRealtimeDisconnected?: (reason?: string) => void;
  onClockOffset?: (offsetMs: number) => void;
  onError?: (error: Error) => void;
}

export class SyncHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`Sync HTTP ${status}: ${body}`);
    this.name = 'SyncHttpError';
  }
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const INITIAL_RECONNECT_MS = 1_000;
const MAX_RECONNECT_MS = 30_000;
const REQUEST_TIMEOUT_MS = 15_000;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256HexFallback(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h, (word) => word.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fall through to pure-JS SHA-256 if subtle.digest is blocked in this context
    }
  }
  return sha256HexFallback(bytes);
}

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

function toWebSocketBase(httpBase: string): string {
  if (httpBase.startsWith('https://')) {
    return `wss://${httpBase.slice('https://'.length)}`;
  }
  if (httpBase.startsWith('http://')) {
    return `ws://${httpBase.slice('http://'.length)}`;
  }
  return httpBase;
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function isVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

export class SupabaseSyncTransport {
  private config: SyncConfig;
  private userUrn: string;
  private callbacks: TransportCallbacks;
  private ws: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private nextRef = 1;
  private joinRef: string | null = null;
  private activeTopic: string | null = null;
  private channelJoined = false;
  private connectGeneration = 0;
  private connectInFlight = false;
  private disposed = false;
  private realtimeWanted = false;

  constructor(config: SyncConfig, userUrn: string, callbacks: TransportCallbacks = {}) {
    this.config = { ...config, supabaseUrl: normalizeBaseUrl(config.supabaseUrl) };
    this.userUrn = userUrn;
    this.callbacks = callbacks;
  }

  updateConfig(config: SyncConfig, userUrn: string): void {
    const normalized = { ...config, supabaseUrl: normalizeBaseUrl(config.supabaseUrl) };
    const changed =
      normalized.supabaseUrl !== this.config.supabaseUrl ||
      normalized.supabaseAnonKey !== this.config.supabaseAnonKey ||
      normalized.syncKey !== this.config.syncKey ||
      userUrn !== this.userUrn;
    this.config = normalized;
    this.userUrn = userUrn;
    if (changed && this.realtimeWanted) {
      this.disconnectRealtime();
      this.connectRealtime();
    }
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      apikey: this.config.supabaseAnonKey,
      authorization: `Bearer ${this.config.supabaseAnonKey}`,
      'content-type': 'application/json',
      'x-sync-key': this.config.syncKey,
      ...extra,
    };
  }

  private recordDateOffset(res: Response): number | null {
    const offset = estimateClockOffsetMs(res.headers.get('date'));
    if (offset !== null) {
      this.callbacks.onClockOffset?.(offset);
    }
    return offset;
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<{ data: T; offsetMs: number | null }> {
    const base = normalizeBaseUrl(this.config.supabaseUrl);
    if (!base) {
      throw new Error('Supabase URL is empty');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${base}${path}`, {
        ...init,
        signal: controller.signal,
        headers: this.headers(init.headers as Record<string, string> | undefined),
      });
      const offsetMs = this.recordDateOffset(res);
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new SyncHttpError(res.status, body);
      }
      if (res.status === 204) {
        return { data: undefined as T, offsetMs };
      }
      const text = await res.text();
      const data = text ? (JSON.parse(text) as T) : (undefined as T);
      return { data, offsetMs };
    } finally {
      clearTimeout(timeout);
    }
  }

  async registerAccount(previousSyncKey?: string): Promise<{
    user_urn: string;
    updated_at: number;
    offsetMs: number | null;
  }> {
    const extraHeaders =
      previousSyncKey && previousSyncKey !== this.config.syncKey
        ? { 'x-sync-key': previousSyncKey }
        : undefined;
    const { data, offsetMs } = await this.request<{ user_urn: string; updated_at: number }>(
      '/rest/v1/rpc/register_sync_account',
      {
        method: 'POST',
        headers: extraHeaders,
        body: JSON.stringify({
          p_user_urn: this.userUrn,
          p_sync_key: this.config.syncKey,
        }),
      },
    );
    return { ...data, offsetMs };
  }

  async pullTable<T extends SyncTableName>(
    table: T,
    sinceMs = 0,
    options?: { limit?: number; order?: string },
  ): Promise<{ rows: SyncRowMap[T][]; offsetMs: number | null }> {
    const params = new URLSearchParams();
    params.set('select', '*');
    params.set('user_urn', `eq.${this.userUrn}`);
    if (sinceMs > 0) {
      params.set('updated_at', `gt.${sinceMs}`);
    }
    if (options?.order) {
      params.set('order', options.order);
    }
    if (options?.limit && options.limit > 0) {
      params.set('limit', String(options.limit));
    }
    const { data, offsetMs } = await this.request<SyncRowMap[T][]>(
      `/rest/v1/${table}?${params.toString()}`,
      { method: 'GET' },
    );
    return { rows: Array.isArray(data) ? data : [], offsetMs };
  }

  async pullSnapshot(watermarks: Partial<SyncWatermarks> = {}): Promise<SyncSnapshot> {
    const [likesRes, playlistsRes, historyRes, queueRes, playbackRes] = await Promise.all([
      this.pullTable('sync_likes', watermarks.sync_likes ?? 0, { order: 'updated_at.asc' }),
      this.pullTable('sync_playlists', watermarks.sync_playlists ?? 0, { order: 'updated_at.asc' }),
      this.pullTable('sync_history', watermarks.sync_history ?? 0, {
        order: 'played_at.desc',
        limit: HISTORY_SYNC_LIMIT,
      }),
      this.pullTable('sync_queue', watermarks.sync_queue ?? 0),
      this.pullTable('sync_playback', watermarks.sync_playback ?? 0),
    ]);

    const serverOffsetMs =
      playbackRes.offsetMs ??
      queueRes.offsetMs ??
      likesRes.offsetMs ??
      playlistsRes.offsetMs ??
      historyRes.offsetMs ??
      null;

    return {
      likes: likesRes.rows as SyncLikeRow[],
      playlists: playlistsRes.rows as SyncPlaylistRow[],
      history: historyRes.rows as SyncHistoryRow[],
      queue: (queueRes.rows[0] as SyncQueueRow | undefined) ?? null,
      playback: (playbackRes.rows[0] as SyncPlaybackRow | undefined) ?? null,
      serverOffsetMs,
    };
  }

  async upsertRows<T extends SyncTableName>(
    table: T,
    rows: SyncRowMap[T][],
  ): Promise<SyncRowMap[T][]> {
    if (rows.length === 0) return [];
    const { data } = await this.request<SyncRowMap[T][]>(`/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(rows),
    });
    return Array.isArray(data) ? data : [];
  }

  broadcastNudge(nudge: SyncNudgePayload): boolean {
    if (
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN ||
      !this.activeTopic ||
      !this.channelJoined
    ) {
      return false;
    }
    const ref = String(this.nextRef++);
    this.sendFrame(this.ws, this.joinRef, ref, this.activeTopic, 'broadcast', {
      type: 'broadcast',
      event: 'sync_nudge',
      payload: {
        table: nudge.table,
        updated_at: nudge.updatedAt,
        device_id: nudge.deviceId,
      },
    });
    return true;
  }

  armRealtime(): void {
    this.realtimeWanted = true;
  }

  connectRealtime(): void {
    this.realtimeWanted = true;
    if (this.disposed) return;
    if (!this.config.supabaseUrl || !this.config.syncKey || !this.userUrn) return;
    if (!isOnline() || !isVisible()) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (this.connectInFlight) return;

    this.clearReconnectTimer();
    this.connectInFlight = true;
    const gen = ++this.connectGeneration;
    const topicInput = `${this.userUrn}:${this.config.syncKey}`;

    void sha256Hex(topicInput)
      .then((channelHash) => {
        if (this.connectGeneration === gen) {
          this.connectInFlight = false;
        }
        if (this.disposed || !this.realtimeWanted || gen !== this.connectGeneration) return;
        if (!isOnline() || !isVisible()) return;
        if (
          this.ws &&
          (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
        ) {
          return;
        }

        const base = normalizeBaseUrl(this.config.supabaseUrl);
        if (!base) return;
        const wsUrl = new URL(`${toWebSocketBase(base)}/realtime/v1/websocket`);
        if (this.config.supabaseAnonKey) {
          wsUrl.searchParams.set('apikey', this.config.supabaseAnonKey);
        }
        wsUrl.searchParams.set('vsn', '2.0.0');

        const topic = `realtime:sync:${channelHash}`;
        this.activeTopic = topic;
        this.channelJoined = false;

        let socket: WebSocket;
        try {
          socket = new WebSocket(wsUrl.toString());
        } catch (err) {
          this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
          this.scheduleReconnect();
          return;
        }

        this.ws = socket;

        socket.addEventListener('open', () => {
          if (this.ws !== socket || this.disposed) {
            socket.close();
            return;
          }
          this.sendJoin(socket, topic);
          this.startHeartbeat(socket);
        });

        socket.addEventListener('message', (event) => {
          if (this.ws !== socket || this.disposed) return;
          this.handleMessage(String(event.data));
        });

        socket.addEventListener('error', () => {
          if (this.ws !== socket) return;
          this.callbacks.onError?.(new Error('Realtime WebSocket error'));
        });

        socket.addEventListener('close', (ev) => {
          if (this.ws !== socket) return;
          this.ws = null;
          this.channelJoined = false;
          this.stopHeartbeat();
          this.callbacks.onRealtimeDisconnected?.(ev.reason || `code:${ev.code}`);
          if (this.realtimeWanted && !this.disposed && isOnline() && isVisible()) {
            this.scheduleReconnect();
          }
        });
      })
      .catch((err) => {
        if (this.connectGeneration === gen) {
          this.connectInFlight = false;
        }
        this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        this.scheduleReconnect();
      });
  }

  disconnectRealtime(): void {
    this.realtimeWanted = false;
    this.connectGeneration++;
    this.connectInFlight = false;
    this.channelJoined = false;
    this.activeTopic = null;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    const socket = this.ws;
    this.ws = null;
    if (socket && socket.readyState !== WebSocket.CLOSED) {
      try {
        socket.close(1000, 'client disconnect');
      } catch {
        // ignore close errors
      }
    }
  }

  pauseRealtimeForBackground(): void {
    this.connectGeneration++;
    this.connectInFlight = false;
    this.channelJoined = false;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    const socket = this.ws;
    this.ws = null;
    if (socket && socket.readyState !== WebSocket.CLOSED) {
      try {
        socket.close(1000, 'background');
      } catch {
        // ignore close errors
      }
    }
  }

  handleEnvironmentChange(): { shouldSync: boolean } {
    if (this.disposed || !this.realtimeWanted) return { shouldSync: false };
    if (!isOnline() || !isVisible()) {
      this.pauseRealtimeForBackground();
      return { shouldSync: false };
    }
    this.connectRealtime();
    return { shouldSync: true };
  }

  dispose(): void {
    this.disposed = true;
    this.disconnectRealtime();
  }

  isRealtimeConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN && this.channelJoined;
  }

  private sendFrame(
    socket: WebSocket,
    joinRef: string | null,
    ref: string | null,
    topic: string,
    event: string,
    payload: Record<string, unknown>,
  ): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify([joinRef, ref, topic, event, payload]));
  }

  private sendJoin(socket: WebSocket, topic: string): void {
    const ref = String(this.nextRef++);
    this.joinRef = ref;
    this.channelJoined = false;
    this.sendFrame(socket, ref, ref, topic, 'phx_join', {
      config: {
        broadcast: { self: false, ack: false },
      },
    });
  }

  private startHeartbeat(socket: WebSocket): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws !== socket || socket.readyState !== WebSocket.OPEN || !isVisible()) {
        return;
      }
      const ref = String(this.nextRef++);
      this.sendFrame(socket, null, ref, 'phoenix', 'phx_heartbeat', {});
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.disposed || !this.realtimeWanted) return;
    if (!isOnline() || !isVisible()) return;
    const delay = Math.min(INITIAL_RECONNECT_MS * 2 ** this.reconnectAttempts, MAX_RECONNECT_MS);
    this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 10);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectRealtime();
    }, delay);
  }

  private closeActiveSocketAndReconnect(reason: string, emitError: boolean): void {
    this.channelJoined = false;
    this.stopHeartbeat();
    const socket = this.ws;
    this.ws = null;
    if (socket && socket.readyState !== WebSocket.CLOSED) {
      try {
        socket.close(4000, reason);
      } catch {
        // ignore close errors
      }
    }
    if (emitError) {
      this.callbacks.onError?.(new Error(reason));
    } else {
      this.callbacks.onRealtimeDisconnected?.(reason);
    }
    this.scheduleReconnect();
  }

  private handleMessage(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    let ref: string | null = null;
    let topic = '';
    let event = '';
    let payload: Record<string, unknown> = {};

    if (Array.isArray(parsed) && parsed.length >= 5) {
      ref = parsed[1] == null ? null : String(parsed[1]);
      topic = String(parsed[2] ?? '');
      event = String(parsed[3] ?? '');
      payload =
        parsed[4] && typeof parsed[4] === 'object' ? (parsed[4] as Record<string, unknown>) : {};
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      ref = obj.ref == null ? null : String(obj.ref);
      topic = String(obj.topic ?? '');
      event = String(obj.event ?? '');
      payload =
        obj.payload && typeof obj.payload === 'object'
          ? (obj.payload as Record<string, unknown>)
          : {};
    } else {
      return;
    }

    if (event === 'phx_reply' && topic === this.activeTopic && ref === this.joinRef) {
      if (payload.status === 'ok') {
        this.channelJoined = true;
        this.reconnectAttempts = 0;
        this.callbacks.onRealtimeConnected?.();
      } else {
        const reason =
          payload.response && typeof payload.response === 'object'
            ? String((payload.response as Record<string, unknown>).reason ?? 'phx_join rejected')
            : 'phx_join rejected';
        this.closeActiveSocketAndReconnect(reason, true);
      }
      return;
    }

    if (event === 'phx_error') {
      this.closeActiveSocketAndReconnect('Realtime channel error', true);
      return;
    }

    if (event === 'phx_close') {
      this.closeActiveSocketAndReconnect('Realtime channel closed', false);
      return;
    }

    if (event === 'broadcast') {
      if (topic !== this.activeTopic) return;
      if (payload.event !== 'sync_nudge') return;
      const inner =
        payload.payload && typeof payload.payload === 'object'
          ? (payload.payload as Record<string, unknown>)
          : {};
      this.callbacks.onBroadcastNudge?.({
        table: typeof inner.table === 'string' ? (inner.table as SyncTableName) : undefined,
        updated_at: typeof inner.updated_at === 'number' ? inner.updated_at : undefined,
        device_id: typeof inner.device_id === 'string' ? inner.device_id : undefined,
      });
      return;
    }

    if (event === 'postgres_changes') {
      const data = payload.data;
      if (!data || typeof data !== 'object') return;
      const change = data as PostgresChangePayload;
      if (!change.table) return;
      this.callbacks.onPostgresChange?.(change);
    }
  }
}
