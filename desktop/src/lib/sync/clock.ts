import type { LwwStamp } from './types';

export function estimateClockOffsetMs(
  dateHeader: string | null | undefined,
  localNowMs = Date.now(),
): number | null {
  if (!dateHeader) return null;
  const serverMs = Date.parse(dateHeader);
  if (!Number.isFinite(serverMs)) return null;
  return serverMs - localNowMs;
}

export function nextSyncTimestamp(
  prevMs: number,
  offsetMs = 0,
  nowMs = Date.now(),
  prevOffsetMs?: number,
): number {
  const safeOffset = Number.isFinite(offsetMs) ? offsetMs : 0;
  const safePrev = Number.isFinite(prevMs) ? prevMs : 0;
  const adjustedPrev =
    prevOffsetMs !== undefined && Number.isFinite(prevOffsetMs) && safeOffset < prevOffsetMs
      ? Math.max(0, Math.round(safePrev + (safeOffset - prevOffsetMs)))
      : safePrev;
  const candidate = Math.round(nowMs + safeOffset);
  return Math.max(candidate, adjustedPrev + 1);
}

export interface SyncClock {
  issue(offsetMs?: number, nowMs?: number): number;
  observeOffset(nextOffsetMs: number): void;
  observeIssued(issuedMs: number, offsetMs?: number): void;
  reset(issuedMs?: number, offsetMs?: number): void;
  getLastIssuedMs(): number;
  getLastOffsetMs(): number;
}

export function createSyncClock(initialIssuedMs = 0, initialOffsetMs = 0): SyncClock {
  let lastIssuedMs = Number.isFinite(initialIssuedMs)
    ? Math.max(0, Math.round(initialIssuedMs))
    : 0;
  let lastOffsetMs = Number.isFinite(initialOffsetMs) ? Math.round(initialOffsetMs) : 0;

  const observeOffset = (nextOffsetMs: number) => {
    if (!Number.isFinite(nextOffsetMs)) return;
    const safeNext = Math.round(nextOffsetMs);
    if (safeNext < lastOffsetMs && lastIssuedMs > 0) {
      lastIssuedMs = Math.max(0, lastIssuedMs + (safeNext - lastOffsetMs));
    }
    lastOffsetMs = safeNext;
  };

  return {
    issue(offsetMs = lastOffsetMs, nowMs = Date.now()): number {
      observeOffset(offsetMs);
      const candidate = Math.round(nowMs + lastOffsetMs);
      const next = Math.max(candidate, lastIssuedMs + 1);
      lastIssuedMs = next;
      return next;
    },
    observeOffset,
    observeIssued(issuedMs: number, offsetMs = lastOffsetMs): void {
      if (Number.isFinite(offsetMs)) {
        lastOffsetMs = Math.round(offsetMs);
      }
      if (Number.isFinite(issuedMs)) {
        lastIssuedMs = Math.max(lastIssuedMs, Math.round(issuedMs));
      }
    },
    reset(issuedMs = 0, offsetMs = 0): void {
      lastIssuedMs = Number.isFinite(issuedMs) ? Math.max(0, Math.round(issuedMs)) : 0;
      lastOffsetMs = Number.isFinite(offsetMs) ? Math.round(offsetMs) : 0;
    },
    getLastIssuedMs: () => lastIssuedMs,
    getLastOffsetMs: () => lastOffsetMs,
  };
}

export function winsLww(incoming: LwwStamp, current: LwwStamp | null | undefined): boolean {
  if (!current) return true;
  if (incoming.updatedAt !== current.updatedAt) {
    return incoming.updatedAt > current.updatedAt;
  }
  return incoming.deviceId > current.deviceId;
}
