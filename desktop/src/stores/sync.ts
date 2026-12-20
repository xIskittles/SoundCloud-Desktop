import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isAndroid } from '../lib/platform';
import {
  emptyWatermarks,
  type OutboxMutation,
  type SyncConfig,
  type SyncConnectionStatus,
  type SyncWatermarks,
} from '../lib/sync/types';
import { tauriStorage } from '../lib/tauri-storage';

const PLAYLIST_REVISION_CAP = 500;

function generateId(bytes = 12): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(bytes);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function generateSyncKey(): string {
  return `scd_${generateId(16)}`;
}

function defaultDeviceName(): string {
  return isAndroid() ? 'Android' : 'Desktop';
}

function createDefaultConfig(): SyncConfig {
  return {
    supabaseUrl: '',
    supabaseAnonKey: '',
    syncKey: '',
    deviceId: `dev_${generateId(8)}`,
    deviceName: defaultDeviceName(),
    enabled: false,
  };
}

function sanitizeWatermarks(raw: Partial<SyncWatermarks> | undefined): SyncWatermarks {
  return {
    ...emptyWatermarks(),
    ...(raw ?? {}),
  };
}

function capRevisionMap(map: Record<string, number>): Record<string, number> {
  const entries = Object.entries(map);
  if (entries.length <= PLAYLIST_REVISION_CAP) return map;
  return Object.fromEntries(entries.slice(entries.length - PLAYLIST_REVISION_CAP));
}

export interface SyncStoreState {
  config: SyncConfig;
  activeUserUrn: string;
  watermarks: SyncWatermarks;
  watermarksByUser: Record<string, SyncWatermarks>;
  outbox: OutboxMutation[];
  registeredSyncKeyByUser: Record<string, string>;
  playlistRevisionsByUser: Record<string, Record<string, number>>;
  status: SyncConnectionStatus;
  lastSyncedAt: number | null;
  lastError: string | null;
  serverClockOffsetMs: number;
  hasHydrated: boolean;

  setConfig: (patch: Partial<SyncConfig>) => void;
  setActiveUserUrn: (userUrn: string) => void;
  ensureDeviceIdentity: () => void;
  generateNewSyncKey: () => string;
  getWatermarksForUser: (userUrn: string) => SyncWatermarks;
  setWatermarks: (watermarks: SyncWatermarks, userUrn?: string) => void;
  resetWatermarks: (userUrn?: string) => void;
  setOutbox: (outbox: OutboxMutation[]) => void;
  clearOutbox: (userUrn?: string) => void;
  getRegisteredSyncKey: (userUrn: string) => string | null;
  setRegisteredSyncKey: (userUrn: string, syncKey: string) => void;
  getPlaylistRevision: (playlistUrn: string, userUrn?: string) => number;
  setPlaylistRevision: (playlistUrn: string, revision: number, userUrn?: string) => void;
  setStatus: (status: SyncConnectionStatus) => void;
  setLastSyncedAt: (at: number | null) => void;
  setLastError: (error: string | null) => void;
  setServerClockOffsetMs: (offsetMs: number) => void;
  setHasHydrated: (hydrated: boolean) => void;
}

export const useSyncStore = create<SyncStoreState>()(
  persist(
    (set, get) => ({
      config: createDefaultConfig(),
      activeUserUrn: '',
      watermarks: emptyWatermarks(),
      watermarksByUser: {},
      outbox: [],
      registeredSyncKeyByUser: {},
      playlistRevisionsByUser: {},
      status: 'disabled',
      lastSyncedAt: null,
      lastError: null,
      serverClockOffsetMs: 0,
      hasHydrated: false,

      setConfig: (patch) =>
        set((state) => ({
          config: {
            ...state.config,
            ...patch,
          },
        })),

      setActiveUserUrn: (userUrn) =>
        set((state) => {
          if (state.activeUserUrn === userUrn) {
            return {};
          }
          const nextWatermarks = userUrn
            ? sanitizeWatermarks(state.watermarksByUser[userUrn])
            : emptyWatermarks();
          return {
            activeUserUrn: userUrn,
            watermarks: nextWatermarks,
          };
        }),

      ensureDeviceIdentity: () => {
        const current = get().config;
        if (current.deviceId && current.deviceName) return;
        set({
          config: {
            ...current,
            deviceId: current.deviceId || `dev_${generateId(8)}`,
            deviceName: current.deviceName || defaultDeviceName(),
          },
        });
      },

      generateNewSyncKey: () => {
        const key = generateSyncKey();
        set((state) => ({
          config: {
            ...state.config,
            syncKey: key,
          },
        }));
        return key;
      },

      getWatermarksForUser: (userUrn) => {
        if (!userUrn) return emptyWatermarks();
        return sanitizeWatermarks(get().watermarksByUser[userUrn]);
      },

      setWatermarks: (watermarks, userUrn) =>
        set((state) => {
          const target = userUrn ?? state.activeUserUrn;
          const clean = sanitizeWatermarks(watermarks);
          if (!target) {
            return { watermarks: clean };
          }
          return {
            watermarks: target === state.activeUserUrn ? clean : state.watermarks,
            watermarksByUser: {
              ...state.watermarksByUser,
              [target]: clean,
            },
          };
        }),

      resetWatermarks: (userUrn) =>
        set((state) => {
          const target = userUrn ?? state.activeUserUrn;
          const empty = emptyWatermarks();
          if (!target) {
            return { watermarks: empty };
          }
          const nextByUser = { ...state.watermarksByUser };
          delete nextByUser[target];
          return {
            watermarks: target === state.activeUserUrn ? empty : state.watermarks,
            watermarksByUser: nextByUser,
          };
        }),

      setOutbox: (outbox) => set({ outbox }),

      clearOutbox: (userUrn) =>
        set((state) => ({
          outbox: userUrn ? state.outbox.filter((m) => m.row.user_urn !== userUrn) : [],
        })),

      getRegisteredSyncKey: (userUrn) => {
        if (!userUrn) return null;
        return get().registeredSyncKeyByUser[userUrn] ?? null;
      },

      setRegisteredSyncKey: (userUrn, syncKey) =>
        set((state) => {
          if (!userUrn || !syncKey) return {};
          if (state.registeredSyncKeyByUser[userUrn] === syncKey) return {};
          return {
            registeredSyncKeyByUser: {
              ...state.registeredSyncKeyByUser,
              [userUrn]: syncKey,
            },
          };
        }),

      getPlaylistRevision: (playlistUrn, userUrn) => {
        const target = userUrn ?? get().activeUserUrn;
        if (!target || !playlistUrn) return 0;
        return get().playlistRevisionsByUser[target]?.[playlistUrn] ?? 0;
      },

      setPlaylistRevision: (playlistUrn, revision, userUrn) =>
        set((state) => {
          const target = userUrn ?? state.activeUserUrn;
          if (!target || !playlistUrn || !Number.isFinite(revision)) return {};
          const prevUserMap = state.playlistRevisionsByUser[target] ?? {};
          const prevRev = prevUserMap[playlistUrn] ?? 0;
          if (revision <= prevRev) return {};
          const nextUserMap = capRevisionMap({
            ...prevUserMap,
            [playlistUrn]: revision,
          });
          return {
            playlistRevisionsByUser: {
              ...state.playlistRevisionsByUser,
              [target]: nextUserMap,
            },
          };
        }),

      setStatus: (status) => set({ status }),

      setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),

      setLastError: (lastError) => set({ lastError }),

      setServerClockOffsetMs: (serverClockOffsetMs) => set({ serverClockOffsetMs }),

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
    }),
    {
      name: 'sc-sync',
      storage: createJSONStorage(() => tauriStorage),
      version: 2,
      partialize: (state) => ({
        config: state.config,
        watermarksByUser: state.watermarksByUser,
        outbox: state.outbox,
        registeredSyncKeyByUser: state.registeredSyncKeyByUser,
        playlistRevisionsByUser: state.playlistRevisionsByUser,
        lastSyncedAt: state.lastSyncedAt,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SyncStoreState>;
        const defaults = createDefaultConfig();
        const watermarksByUser: Record<string, SyncWatermarks> = {};
        if (p.watermarksByUser && typeof p.watermarksByUser === 'object') {
          for (const [urn, wm] of Object.entries(p.watermarksByUser)) {
            if (urn && wm && typeof wm === 'object') {
              watermarksByUser[urn] = sanitizeWatermarks(wm);
            }
          }
        }
        const registeredSyncKeyByUser: Record<string, string> = {};
        if (p.registeredSyncKeyByUser && typeof p.registeredSyncKeyByUser === 'object') {
          for (const [urn, key] of Object.entries(p.registeredSyncKeyByUser)) {
            if (urn && typeof key === 'string' && key) {
              registeredSyncKeyByUser[urn] = key;
            }
          }
        }
        const playlistRevisionsByUser: Record<string, Record<string, number>> = {};
        if (p.playlistRevisionsByUser && typeof p.playlistRevisionsByUser === 'object') {
          for (const [urn, map] of Object.entries(p.playlistRevisionsByUser)) {
            if (urn && map && typeof map === 'object') {
              const cleanMap: Record<string, number> = {};
              for (const [plUrn, rev] of Object.entries(map)) {
                if (plUrn && typeof rev === 'number' && Number.isFinite(rev) && rev > 0) {
                  cleanMap[plUrn] = rev;
                }
              }
              playlistRevisionsByUser[urn] = capRevisionMap(cleanMap);
            }
          }
        }
        const activeUserUrn = current.activeUserUrn;
        return {
          ...current,
          config: {
            ...defaults,
            ...(p.config ?? {}),
            deviceId: p.config?.deviceId || defaults.deviceId,
            deviceName: p.config?.deviceName || defaults.deviceName,
          },
          watermarksByUser,
          watermarks: activeUserUrn
            ? sanitizeWatermarks(watermarksByUser[activeUserUrn])
            : emptyWatermarks(),
          outbox: Array.isArray(p.outbox)
            ? p.outbox.filter((m) => m && typeof m === 'object' && m.row?.user_urn)
            : [],
          registeredSyncKeyByUser,
          playlistRevisionsByUser,
          lastSyncedAt: typeof p.lastSyncedAt === 'number' ? p.lastSyncedAt : null,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.setHasHydrated(true);
        } else {
          queueMicrotask(() => {
            useSyncStore.setState({ hasHydrated: true });
          });
        }
      },
    },
  ),
);
