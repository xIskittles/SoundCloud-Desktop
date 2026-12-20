import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';

export type SyncTableName =
  | 'sync_likes'
  | 'sync_playlists'
  | 'sync_history'
  | 'sync_queue'
  | 'sync_playback';

export type SyncRow = Record<string, unknown> & {
  user_urn: string;
  updated_at?: number;
  device_id?: string;
};

export interface SyncAccount {
  user_urn: string;
  sync_key_hash: string;
  updated_at: number;
}

export interface RequestLogEntry {
  method: string;
  path: string;
  query: string;
  status: number;
  timestamp: number;
}

interface PgChangeSubscription {
  id: number;
  event: string;
  schema: string;
  table?: string;
  filter?: string;
  userUrn?: string;
}

interface ChannelSubscription {
  topic: string;
  joinRef: string | null;
  vsn: '1' | '2';
  syncKeyHash: string | null;
  broadcastSelf: boolean;
  broadcastAck: boolean;
  changes: PgChangeSubscription[];
}

export interface JoinRecord {
  topic: string;
  config: Record<string, unknown>;
}

interface WsClient {
  socket: Duplex;
  buffer: Buffer;
  closed: boolean;
  vsn: '1' | '2';
  defaultSyncKeyHash: string | null;
  channels: Map<string, ChannelSubscription>;
}

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const TABLE_PRIMARY_KEYS: Record<SyncTableName, string[]> = {
  sync_likes: ['user_urn', 'track_urn'],
  sync_playlists: ['user_urn', 'playlist_urn'],
  sync_history: ['user_urn', 'entry_id'],
  sync_queue: ['user_urn'],
  sync_playback: ['user_urn'],
};

const VALID_TABLES = new Set<string>(Object.keys(TABLE_PRIMARY_KEYS));

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function isSyncTable(name: string): name is SyncTableName {
  return VALID_TABLES.has(name);
}

function rowKey(table: SyncTableName, row: Record<string, unknown>): string {
  const cols = TABLE_PRIMARY_KEYS[table];
  return cols.map((col) => String(row[col] ?? '')).join('\u0000');
}

function headerString(headers: IncomingMessage['headers'], name: string): string | null {
  const raw = headers[name.toLowerCase()];
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && raw.length > 0) return raw[0] ?? null;
  return null;
}

function parseFilterUserUrn(filter?: string): string | undefined {
  if (!filter) return undefined;
  const match = /^user_urn=eq\.(.+)$/.exec(filter.trim());
  return match?.[1];
}

function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buffer: Buffer): {
  frames: Array<{ fin: boolean; opcode: number; payload: Buffer }>;
  remaining: Buffer;
} {
  const frames: Array<{ fin: boolean; opcode: number; payload: Buffer }> = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const first = buffer[offset];
    const second = buffer[offset + 1];
    const fin = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let payloadLen = second & 0x7f;
    let pos = offset + 2;

    if (payloadLen === 126) {
      if (pos + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(pos);
      pos += 2;
    } else if (payloadLen === 127) {
      if (pos + 8 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(pos);
      payloadLen = Number(bigLen);
      pos += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + payloadLen > buffer.length) break;

    const mask = masked ? buffer.subarray(pos, pos + 4) : null;
    pos += maskLen;

    const rawPayload = buffer.subarray(pos, pos + payloadLen);
    const payload = Buffer.allocUnsafe(payloadLen);
    if (mask) {
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = rawPayload[i] ^ mask[i % 4];
      }
    } else {
      rawPayload.copy(payload);
    }

    frames.push({ fin, opcode, payload });
    offset = pos + payloadLen;
  }

  return { frames, remaining: buffer.subarray(offset) };
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function matchesFilter(value: unknown, expr: string): boolean {
  const dot = expr.indexOf('.');
  if (dot === -1) return false;
  const op = expr.slice(0, dot);
  const rawTarget = expr.slice(dot + 1);

  if (op === 'eq') {
    if (rawTarget === 'true') return value === true;
    if (rawTarget === 'false') return value === false;
    if (typeof value === 'number') return value === Number(rawTarget);
    return String(value ?? '') === rawTarget;
  }
  if (op === 'neq') {
    return String(value ?? '') !== rawTarget;
  }
  if (op === 'gt') {
    return Number(value) > Number(rawTarget);
  }
  if (op === 'gte') {
    return Number(value) >= Number(rawTarget);
  }
  if (op === 'lt') {
    return Number(value) < Number(rawTarget);
  }
  if (op === 'lte') {
    return Number(value) <= Number(rawTarget);
  }
  if (op === 'in' && rawTarget.startsWith('(') && rawTarget.endsWith(')')) {
    const items = rawTarget
      .slice(1, -1)
      .split(',')
      .map((item) => item.trim());
    return items.includes(String(value ?? ''));
  }
  return true;
}

export class MockSyncServer {
  private server: Server | null = null;
  private portValue = 0;
  private offline = false;
  private clockOffsetMs = 0;
  private accounts = new Map<string, SyncAccount>();
  private tables = new Map<SyncTableName, Map<string, SyncRow>>([
    ['sync_likes', new Map()],
    ['sync_playlists', new Map()],
    ['sync_history', new Map()],
    ['sync_queue', new Map()],
    ['sync_playback', new Map()],
  ]);
  private wsClients = new Set<WsClient>();
  private requestLog: RequestLogEntry[] = [];
  private wsUpgradeUrls: string[] = [];
  private joinRecords: JoinRecord[] = [];
  private joinErrorSimulation: { reason: string; once: boolean } | null = null;
  private nextSubId = 1;

  get port(): number {
    return this.portValue;
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this.portValue}`;
  }

  get wsUrl(): string {
    return `ws://127.0.0.1:${this.portValue}/realtime/v1/websocket`;
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = createServer((req, res) => {
      void this.handleHttp(req, res);
    });
    this.server.on('upgrade', (req, socket) => {
      this.handleUpgrade(req, socket);
    });

    await new Promise<void>((resolve, reject) => {
      const srv = this.server!;
      const onError = (err: Error) => reject(err);
      srv.once('error', onError);
      srv.listen(0, '127.0.0.1', () => {
        srv.off('error', onError);
        const addr = srv.address();
        if (addr && typeof addr === 'object') {
          this.portValue = addr.port;
        }
        resolve();
      });
    });
  }

  async close(): Promise<void> {
    this.dropWebSockets(1001);
    const srv = this.server;
    this.server = null;
    this.portValue = 0;
    if (!srv) return;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
    });
  }

  setOffline(offline: boolean): void {
    this.offline = offline;
    if (offline) {
      this.dropWebSockets(1013);
    }
  }

  isOffline(): boolean {
    return this.offline;
  }

  dropWebSockets(code = 1012): void {
    for (const client of this.wsClients) {
      this.closeWsClient(client, code);
    }
    this.wsClients.clear();
  }

  setClockOffsetMs(offsetMs: number): void {
    this.clockOffsetMs = offsetMs;
  }

  getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  serverNowMs(): number {
    return Date.now() + this.clockOffsetMs;
  }

  getAccount(userUrn: string): SyncAccount | undefined {
    return this.accounts.get(userUrn);
  }

  getTableRows(table: SyncTableName, userUrn?: string): SyncRow[] {
    const map = this.tables.get(table);
    if (!map) return [];
    const rows = [...map.values()].map((row) => structuredClone(row));
    return userUrn ? rows.filter((row) => row.user_urn === userUrn) : rows;
  }

  getRequestLog(): RequestLogEntry[] {
    return [...this.requestLog];
  }

  clearRequestLog(): void {
    this.requestLog.length = 0;
  }

  getActiveWebSocketCount(): number {
    return this.wsClients.size;
  }

  getWsUpgradeUrls(): string[] {
    return [...this.wsUpgradeUrls];
  }

  getJoinRecords(): JoinRecord[] {
    return structuredClone(this.joinRecords);
  }

  setSimulateJoinError(reason: string | null, options?: { once?: boolean }): void {
    this.joinErrorSimulation = reason ? { reason, once: Boolean(options?.once) } : null;
  }

  resetData(): void {
    this.accounts.clear();
    for (const table of this.tables.values()) {
      table.clear();
    }
    this.requestLog.length = 0;
    this.wsUpgradeUrls.length = 0;
    this.joinRecords.length = 0;
    this.joinErrorSimulation = null;
  }

  private sendJson(
    res: ServerResponse,
    req: IncomingMessage,
    status: number,
    body: unknown,
    extraHeaders?: Record<string, string>,
  ): void {
    const parsed = new URL(req.url ?? '/', this.baseUrl);
    this.requestLog.push({
      method: req.method ?? 'GET',
      path: parsed.pathname,
      query: parsed.search,
      status,
      timestamp: this.serverNowMs(),
    });
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      Date: new Date(this.serverNowMs()).toUTCString(),
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, prefer, x-sync-key',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      ...extraHeaders,
    });
    res.end(payload);
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') {
      this.sendJson(res, req, 204, undefined);
      return;
    }

    if (this.offline) {
      this.sendJson(res, req, 503, { message: 'Simulated offline' });
      return;
    }

    const url = new URL(req.url ?? '/', this.baseUrl);
    const pathname = url.pathname;

    if (pathname === '/rest/v1/rpc/register_sync_account' && req.method === 'POST') {
      await this.handleRegisterAccount(req, res);
      return;
    }

    const tableMatch = /^\/rest\/v1\/([a-z_]+)$/.exec(pathname);
    if (!tableMatch || !isSyncTable(tableMatch[1])) {
      this.sendJson(res, req, 404, { message: `Unknown endpoint: ${pathname}` });
      return;
    }

    const table = tableMatch[1];
    if (req.method === 'GET') {
      this.handleTableGet(table, url, req, res);
      return;
    }
    if (req.method === 'POST') {
      await this.handleTablePost(table, url, req, res);
      return;
    }
    if (req.method === 'PATCH') {
      await this.handleTablePatch(table, url, req, res);
      return;
    }
    if (req.method === 'DELETE') {
      this.handleTableDelete(table, url, req, res);
      return;
    }

    this.sendJson(res, req, 405, { message: `Method not allowed: ${req.method}` });
  }

  private async handleRegisterAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let parsed: Record<string, unknown>;
    try {
      const text = await readBody(req);
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      this.sendJson(res, req, 400, { message: 'Invalid JSON body' });
      return;
    }

    const userUrn =
      typeof parsed.p_user_urn === 'string'
        ? parsed.p_user_urn
        : typeof parsed.user_urn === 'string'
          ? parsed.user_urn
          : '';
    const syncKey =
      typeof parsed.p_sync_key === 'string'
        ? parsed.p_sync_key
        : typeof parsed.sync_key === 'string'
          ? parsed.sync_key
          : '';

    if (!userUrn || !syncKey) {
      this.sendJson(res, req, 400, { message: 'p_user_urn and p_sync_key are required' });
      return;
    }

    const nextHash = sha256Hex(syncKey);
    const existing = this.accounts.get(userUrn);
    if (existing) {
      const headerKey = headerString(req.headers, 'x-sync-key');
      const headerMatches = headerKey ? sha256Hex(headerKey) === existing.sync_key_hash : false;
      if (existing.sync_key_hash !== nextHash && !headerMatches) {
        this.sendJson(res, req, 403, { message: 'Sync account already claimed with another key' });
        return;
      }
    }

    const account: SyncAccount = {
      user_urn: userUrn,
      sync_key_hash: nextHash,
      updated_at: this.serverNowMs(),
    };
    this.accounts.set(userUrn, account);
    this.sendJson(res, req, 200, { user_urn: userUrn, updated_at: account.updated_at });
  }

  private verifyRlsForUser(
    userUrn: string,
    syncKey: string | null,
  ): { ok: true; hash: string } | { ok: false; status: number; message: string } {
    if (!syncKey) {
      return { ok: false, status: 401, message: 'Missing x-sync-key header' };
    }
    const account = this.accounts.get(userUrn);
    if (!account) {
      return { ok: false, status: 403, message: `Sync account not registered for ${userUrn}` };
    }
    const providedHash = sha256Hex(syncKey);
    if (providedHash !== account.sync_key_hash) {
      return { ok: false, status: 403, message: 'RLS violation: invalid x-sync-key' };
    }
    return { ok: true, hash: providedHash };
  }

  private handleTableGet(
    table: SyncTableName,
    url: URL,
    req: IncomingMessage,
    res: ServerResponse,
  ): void {
    const syncKey = headerString(req.headers, 'x-sync-key');
    if (!syncKey) {
      this.sendJson(res, req, 401, { message: 'Missing x-sync-key header' });
      return;
    }
    const providedHash = sha256Hex(syncKey);

    const userEq = url.searchParams.get('user_urn');
    if (userEq?.startsWith('eq.')) {
      const targetUser = userEq.slice(3);
      const rls = this.verifyRlsForUser(targetUser, syncKey);
      if (!rls.ok) {
        this.sendJson(res, req, rls.status, { message: rls.message });
        return;
      }
    }

    const store = this.tables.get(table)!;
    const filters: Array<[string, string]> = [];
    for (const [key, val] of url.searchParams.entries()) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') continue;
      filters.push([key, val]);
    }

    let rows = [...store.values()].filter((row) => {
      const account = this.accounts.get(row.user_urn);
      if (!account || account.sync_key_hash !== providedHash) return false;
      return filters.every(([col, expr]) => matchesFilter(row[col], expr));
    });

    const orderParam = url.searchParams.get('order');
    if (orderParam) {
      const [col, dir = 'asc'] = orderParam.split('.');
      const factor = dir.toLowerCase() === 'desc' ? -1 : 1;
      rows.sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (av === bv) return 0;
        if (typeof av === 'number' && typeof bv === 'number') {
          return av < bv ? -factor : factor;
        }
        return String(av ?? '') < String(bv ?? '') ? -factor : factor;
      });
    }

    const offsetParam = url.searchParams.get('offset');
    if (offsetParam) {
      const off = Math.max(0, Number.parseInt(offsetParam, 10) || 0);
      rows = rows.slice(off);
    }

    const limitParam = url.searchParams.get('limit');
    if (limitParam) {
      const lim = Math.max(0, Number.parseInt(limitParam, 10) || 0);
      rows = rows.slice(0, lim);
    }

    const selectParam = url.searchParams.get('select');
    const result =
      selectParam && selectParam !== '*'
        ? rows.map((row) => {
            const cols = selectParam.split(',').map((c) => c.trim());
            const projected: Record<string, unknown> = {};
            for (const col of cols) {
              if (col in row) projected[col] = structuredClone(row[col]);
            }
            return projected;
          })
        : rows.map((row) => structuredClone(row));

    this.sendJson(res, req, 200, result);
  }

  private async handleTablePost(
    table: SyncTableName,
    url: URL,
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    let parsed: unknown;
    try {
      const text = await readBody(req);
      parsed = text ? JSON.parse(text) : [];
    } catch {
      this.sendJson(res, req, 400, { message: 'Invalid JSON body' });
      return;
    }

    const items = Array.isArray(parsed) ? parsed : [parsed];
    const syncKey = headerString(req.headers, 'x-sync-key');
    const prefer = headerString(req.headers, 'prefer') ?? '';
    const mergeDuplicates =
      prefer.includes('resolution=merge-duplicates') || url.searchParams.has('on_conflict');

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        this.sendJson(res, req, 400, { message: 'Row must be an object' });
        return;
      }
      const row = item as Record<string, unknown>;
      const userUrn = typeof row.user_urn === 'string' ? row.user_urn : '';
      if (!userUrn) {
        this.sendJson(res, req, 400, { message: 'user_urn is required' });
        return;
      }
      const rls = this.verifyRlsForUser(userUrn, syncKey);
      if (!rls.ok) {
        this.sendJson(res, req, rls.status, { message: rls.message });
        return;
      }
      for (const pk of TABLE_PRIMARY_KEYS[table]) {
        if (row[pk] === undefined || row[pk] === null || row[pk] === '') {
          this.sendJson(res, req, 400, { message: `Primary key column ${pk} is required` });
          return;
        }
      }
    }

    const store = this.tables.get(table)!;
    const saved: SyncRow[] = [];
    const changes: Array<{
      eventType: 'INSERT' | 'UPDATE';
      newRow: SyncRow;
      oldRow: SyncRow | null;
    }> = [];

    for (const rawItem of items) {
      const row = structuredClone(rawItem) as SyncRow;
      if (row.updated_at === undefined) {
        row.updated_at = this.serverNowMs();
      }
      const key = rowKey(table, row);
      const existing = store.get(key);
      if (existing && !mergeDuplicates) {
        this.sendJson(res, req, 409, { message: `Duplicate key on ${table}` });
        return;
      }
      store.set(key, row);
      saved.push(structuredClone(row));
      changes.push({
        eventType: existing ? 'UPDATE' : 'INSERT',
        newRow: structuredClone(row),
        oldRow: existing ? structuredClone(existing) : null,
      });
    }

    for (const change of changes) {
      this.broadcastChange(table, change.eventType, change.newRow, change.oldRow);
    }

    const wantMinimal = prefer.includes('return=minimal');
    this.sendJson(res, req, 201, wantMinimal ? undefined : saved);
  }

  private async handleTablePatch(
    table: SyncTableName,
    url: URL,
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const syncKey = headerString(req.headers, 'x-sync-key');
    if (!syncKey) {
      this.sendJson(res, req, 401, { message: 'Missing x-sync-key header' });
      return;
    }

    let patch: Record<string, unknown>;
    try {
      const text = await readBody(req);
      patch = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      this.sendJson(res, req, 400, { message: 'Invalid JSON body' });
      return;
    }

    const providedHash = sha256Hex(syncKey);
    const filters: Array<[string, string]> = [];
    for (const [key, val] of url.searchParams.entries()) {
      if (key === 'select') continue;
      filters.push([key, val]);
    }

    const store = this.tables.get(table)!;
    const updated: SyncRow[] = [];

    for (const [k, existing] of store.entries()) {
      const account = this.accounts.get(existing.user_urn);
      if (!account || account.sync_key_hash !== providedHash) continue;
      if (!filters.every(([col, expr]) => matchesFilter(existing[col], expr))) continue;

      const nextRow: SyncRow = {
        ...structuredClone(existing),
        ...structuredClone(patch),
      };
      if (patch.updated_at === undefined) {
        nextRow.updated_at = this.serverNowMs();
      }
      store.set(k, nextRow);
      updated.push(structuredClone(nextRow));
      this.broadcastChange(table, 'UPDATE', nextRow, existing);
    }

    this.sendJson(res, req, 200, updated);
  }

  private handleTableDelete(
    table: SyncTableName,
    url: URL,
    req: IncomingMessage,
    res: ServerResponse,
  ): void {
    const syncKey = headerString(req.headers, 'x-sync-key');
    if (!syncKey) {
      this.sendJson(res, req, 401, { message: 'Missing x-sync-key header' });
      return;
    }

    const providedHash = sha256Hex(syncKey);
    const filters: Array<[string, string]> = [];
    for (const [key, val] of url.searchParams.entries()) {
      if (key === 'select') continue;
      filters.push([key, val]);
    }

    const store = this.tables.get(table)!;
    const removed: SyncRow[] = [];

    for (const [k, existing] of [...store.entries()]) {
      const account = this.accounts.get(existing.user_urn);
      if (!account || account.sync_key_hash !== providedHash) continue;
      if (!filters.every(([col, expr]) => matchesFilter(existing[col], expr))) continue;

      store.delete(k);
      removed.push(structuredClone(existing));
      this.broadcastChange(table, 'DELETE', null, existing);
    }

    this.sendJson(res, req, 200, removed);
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex): void {
    const url = new URL(req.url ?? '/', this.baseUrl);
    this.wsUpgradeUrls.push(`${url.pathname}${url.search}`);
    if (this.offline || !url.pathname.startsWith('/realtime/v1/websocket')) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    if (url.searchParams.has('x-sync-key') || url.searchParams.has('sync_key')) {
      socket.write(
        'HTTP/1.1 400 Bad Request\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nx-sync-key must not appear in WebSocket URL query params\r\n',
      );
      socket.destroy();
      return;
    }

    const key = headerString(req.headers, 'sec-websocket-key');
    if (!key) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = createHash('sha1').update(`${key}${WS_GUID}`, 'utf8').digest('base64');

    const vsnParam = url.searchParams.get('vsn') ?? '';
    const vsn: '1' | '2' = vsnParam.startsWith('2') ? '2' : '1';
    const rawSyncKey = headerString(req.headers, 'x-sync-key');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '',
        '',
      ].join('\r\n'),
    );

    const client: WsClient = {
      socket,
      buffer: Buffer.alloc(0),
      closed: false,
      vsn,
      defaultSyncKeyHash: rawSyncKey ? sha256Hex(rawSyncKey) : null,
      channels: new Map(),
    };

    this.wsClients.add(client);

    socket.on('data', (chunk: Buffer) => {
      if (client.closed) return;
      client.buffer = Buffer.concat([client.buffer, chunk]);
      const { frames, remaining } = decodeWsFrames(client.buffer);
      client.buffer = remaining;

      for (const frame of frames) {
        if (frame.opcode === 0x8) {
          this.closeWsClient(client, 1000);
          return;
        }
        if (frame.opcode === 0x9) {
          this.sendWsFrame(client, 0x0a, frame.payload);
          continue;
        }
        if (frame.opcode === 0x1 || frame.opcode === 0x0) {
          this.handleWsText(client, frame.payload.toString('utf8'));
        }
      }
    });

    const cleanup = () => {
      client.closed = true;
      this.wsClients.delete(client);
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  private sendWsFrame(client: WsClient, opcode: number, payload: Buffer): void {
    if (client.closed || client.socket.destroyed) return;
    try {
      client.socket.write(encodeWsFrame(opcode, payload));
    } catch {
      client.closed = true;
      this.wsClients.delete(client);
    }
  }

  private closeWsClient(client: WsClient, code: number): void {
    if (client.closed) return;
    client.closed = true;
    const buf = Buffer.alloc(2);
    buf.writeUInt16BE(code, 0);
    if (!client.socket.destroyed) {
      try {
        client.socket.write(encodeWsFrame(0x8, buf));
      } catch {
        // ignore write errors during teardown
      }
      client.socket.end();
      client.socket.destroy();
    }
    this.wsClients.delete(client);
  }

  private sendPhoenixMessage(
    client: WsClient,
    vsn: '1' | '2',
    joinRef: string | null,
    ref: string | null,
    topic: string,
    event: string,
    payload: Record<string, unknown>,
  ): void {
    const wire =
      vsn === '2'
        ? JSON.stringify([joinRef, ref, topic, event, payload])
        : JSON.stringify({ join_ref: joinRef, ref, topic, event, payload });
    this.sendWsFrame(client, 0x1, Buffer.from(wire, 'utf8'));
  }

  private handleWsText(client: WsClient, text: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    let joinRef: string | null = null;
    let ref: string | null = null;
    let topic = '';
    let event = '';
    let payload: Record<string, unknown> = {};
    let msgVsn: '1' | '2' = client.vsn;

    if (Array.isArray(msg) && msg.length >= 5) {
      msgVsn = '2';
      joinRef = msg[0] == null ? null : String(msg[0]);
      ref = msg[1] == null ? null : String(msg[1]);
      topic = String(msg[2] ?? '');
      event = String(msg[3] ?? '');
      payload = msg[4] && typeof msg[4] === 'object' ? (msg[4] as Record<string, unknown>) : {};
    } else if (msg && typeof msg === 'object') {
      msgVsn = '1';
      const obj = msg as Record<string, unknown>;
      joinRef = obj.join_ref == null ? null : String(obj.join_ref);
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

    if (event === 'phx_heartbeat') {
      this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
        status: 'ok',
        response: {},
      });
      return;
    }

    if (event === 'phx_leave') {
      client.channels.delete(topic);
      this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
        status: 'ok',
        response: {},
      });
      return;
    }

    if (event === 'broadcast') {
      const senderChannel = client.channels.get(topic);
      if (!senderChannel) return;
      if (senderChannel.broadcastAck && ref) {
        this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
          status: 'ok',
          response: {},
        });
      }
      for (const peer of this.wsClients) {
        if (peer.closed) continue;
        if (peer === client && !senderChannel.broadcastSelf) continue;
        const peerChannel = peer.channels.get(topic);
        if (!peerChannel) continue;
        this.sendPhoenixMessage(
          peer,
          peerChannel.vsn,
          peerChannel.joinRef,
          null,
          topic,
          'broadcast',
          structuredClone(payload),
        );
      }
      return;
    }

    if (event === 'phx_join') {
      const config =
        payload.config && typeof payload.config === 'object'
          ? (payload.config as Record<string, unknown>)
          : {};
      this.joinRecords.push({ topic, config: structuredClone(config) });

      if (this.joinErrorSimulation) {
        const { reason, once } = this.joinErrorSimulation;
        if (once) this.joinErrorSimulation = null;
        this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
          status: 'error',
          response: { reason },
        });
        return;
      }

      const broadcastCfg =
        config.broadcast && typeof config.broadcast === 'object'
          ? (config.broadcast as Record<string, unknown>)
          : {};
      const broadcastSelf = broadcastCfg.self === true;
      const broadcastAck = broadcastCfg.ack === true;

      const rawHeaders =
        payload.headers && typeof payload.headers === 'object'
          ? (payload.headers as Record<string, unknown>)
          : {};
      const providedKey =
        (typeof payload.sync_key === 'string' && payload.sync_key) ||
        (typeof payload.access_token === 'string' && payload.access_token) ||
        (typeof rawHeaders['x-sync-key'] === 'string' && rawHeaders['x-sync-key']) ||
        (typeof rawHeaders['X-Sync-Key'] === 'string' && rawHeaders['X-Sync-Key']) ||
        null;

      const syncKeyHash = providedKey ? sha256Hex(providedKey) : client.defaultSyncKeyHash;
      const rawPgChanges = Array.isArray(config.postgres_changes) ? config.postgres_changes : [];

      const changes: PgChangeSubscription[] = [];
      for (const entry of rawPgChanges) {
        if (!entry || typeof entry !== 'object') continue;
        const item = entry as Record<string, unknown>;
        const filter = typeof item.filter === 'string' ? item.filter : undefined;
        const userUrn = parseFilterUserUrn(filter);
        if (userUrn) {
          const account = this.accounts.get(userUrn);
          if (!account || !syncKeyHash || account.sync_key_hash !== syncKeyHash) {
            this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
              status: 'error',
              response: { reason: 'unauthorized: invalid x-sync-key for user_urn' },
            });
            return;
          }
        }
        changes.push({
          id: this.nextSubId++,
          event: typeof item.event === 'string' ? item.event : '*',
          schema: typeof item.schema === 'string' ? item.schema : 'public',
          table: typeof item.table === 'string' ? item.table : undefined,
          filter,
          userUrn,
        });
      }

      client.channels.set(topic, {
        topic,
        joinRef,
        vsn: msgVsn,
        syncKeyHash,
        broadcastSelf,
        broadcastAck,
        changes,
      });

      this.sendPhoenixMessage(client, msgVsn, joinRef, ref, topic, 'phx_reply', {
        status: 'ok',
        response: {
          postgres_changes: changes.map((c) => ({
            id: c.id,
            event: c.event,
            schema: c.schema,
            table: c.table,
            filter: c.filter,
          })),
        },
      });
    }
  }

  private broadcastChange(
    table: SyncTableName,
    eventType: 'INSERT' | 'UPDATE' | 'DELETE',
    newRow: SyncRow | null,
    oldRow: SyncRow | null,
  ): void {
    const targetRow = newRow ?? oldRow;
    if (!targetRow) return;
    const account = this.accounts.get(targetRow.user_urn);
    if (!account) return;

    for (const client of this.wsClients) {
      if (client.closed) continue;
      for (const channel of client.channels.values()) {
        if (!channel.syncKeyHash || channel.syncKeyHash !== account.sync_key_hash) {
          continue;
        }
        const matchingIds: number[] = [];
        for (const sub of channel.changes) {
          if (sub.schema !== 'public') continue;
          if (sub.table && sub.table !== table) continue;
          if (sub.event !== '*' && sub.event.toUpperCase() !== eventType) continue;
          if (sub.userUrn && sub.userUrn !== targetRow.user_urn) continue;
          matchingIds.push(sub.id);
        }

        if (matchingIds.length === 0) continue;

        this.sendPhoenixMessage(
          client,
          channel.vsn,
          channel.joinRef,
          null,
          channel.topic,
          'postgres_changes',
          {
            ids: matchingIds,
            data: {
              schema: 'public',
              table,
              commit_timestamp: new Date(this.serverNowMs()).toISOString(),
              eventType,
              new: newRow ? structuredClone(newRow) : {},
              old: oldRow ? structuredClone(oldRow) : {},
              errors: null,
            },
          },
        );
      }
    }
  }
}
