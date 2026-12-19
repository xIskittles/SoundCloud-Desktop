import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { type AppIconId, DEFAULT_APP_ICON } from '../lib/app-icons';
import { normalizeAudioCacheLimit, normalizeImageCacheLimit } from '../lib/cache-limit';
import type { CrossfadeCurve } from '../lib/crossfade-curve';
import { EQ_CUSTOM_PRESET_LIMIT, EQ_PRESET_NAME_MAX, type EqCustomPreset } from '../lib/equalizer';
import {
  DEFAULT_GLOBAL_HOTKEYS,
  type GlobalHotkeyAction,
  type GlobalHotkeyMap,
} from '../lib/hotkeys/actions';
import type { InterfaceFont } from '../lib/interface-font';
import {
  deckFromPlayer,
  EMPTY_LAYOUT,
  type LayoutEntry,
  type LayoutScope,
  type LayoutState,
  type StationId,
} from '../lib/layout';
import { layoutsFromRiver } from '../lib/legacy/river';
import { soundFromButtons } from '../lib/legacy/sound-buttons';
import type { PerfMode } from '../lib/perf';
import type { PlaylistPlace } from '../lib/playlist-edits';
import type { SchemeChoice } from '../lib/scheme';
import { tauriStorage } from '../lib/tauri-storage';
import type { TrackSort } from '../lib/track-sort';
import { VIDEO_KINDS } from '../lib/video-pick';
import type { VideoKind } from './player';

export type ThemePreset =
  | 'dark'
  | 'soundcloud'
  | 'spotify'
  | 'ocean'
  | 'forest'
  | 'crimson'
  | 'custom';
export type StartupPage = 'home' | 'search' | 'library' | 'settings';
export type HomeShelfTab =
  | 'liked'
  | 'superliked'
  | 'releases'
  | 'artists'
  | 'playlists'
  | 'history';
export type HomeAside = 'next' | 'wave';
export type CloseAction = 'tray' | 'quit';
export type DiscordRpcMode = 'track' | 'artist' | 'activity';
export type StreamQuality = 'auto' | 'sq' | 'hq' | 'uq';
export type SkipStuckAfterSec = 0 | 10 | 20 | 30 | 60;
export type SearchPlayback = 'similar' | 'results';
export type RoomCrossfade = 'mine' | 'room';
export type RoomAccess = 'private' | 'public';
export type VideoPlace = 'cover' | 'background';
export const CROSSFADE_MAX_SEC = 12;
export type TrackColumnId = 'plays' | 'likes' | 'size' | 'time';
export const TRACK_COLUMN_DEFAULTS: Record<TrackColumnId, number> = {
  plays: 64,
  likes: 56,
  size: 88,
  time: 64,
};
export const TRACK_COLUMN_MIN = 40;
export const TRACK_COLUMN_MAX = 160;
export const MINI_PLAYER_OPACITY_MIN = 0.1;
export const miniPlayerStockOpacity = (mode: PerfMode) => (mode === 'light' ? 0.92 : 0.55);
export type DiscordRpcStatus = 'app' | 'track' | 'artist';
export type ObsTheme = 'card' | 'minimal' | 'vinyl';
export type YmImportOrder = 'newest' | 'oldest';
export type LyricsHighlight = 'word' | 'line';
export type WallpaperRotationOrder = 'sequence' | 'shuffle';
export interface SidebarPinnedPlaylist {
  urn: string;
  title: string;
  artworkUrl: string | null;
}

export interface SidebarPinnedArtist {
  id: string;
  name: string;
  avatarUrl: string | null;
  path: string;
}

export interface ThemePresetDef {
  accent: string;
  bg: string;
  /** [accent, bg, card] for preview swatch */
  preview: [string, string, string];
}

export const THEME_PRESETS: Record<Exclude<ThemePreset, 'custom'>, ThemePresetDef> = {
  dark: {
    accent: '#f5f5f7',
    bg: '#08080a',
    preview: ['#f5f5f7', '#08080a', '#141416'],
  },
  soundcloud: {
    accent: '#ff5500',
    bg: '#08080a',
    preview: ['#ff5500', '#08080a', '#141416'],
  },
  spotify: {
    accent: '#1db954',
    bg: '#08080a',
    preview: ['#1db954', '#08080a', '#141416'],
  },
  ocean: {
    accent: '#38bdf8',
    bg: '#080c12',
    preview: ['#38bdf8', '#080c12', '#131b26'],
  },
  forest: {
    accent: '#34d399',
    bg: '#070d0a',
    preview: ['#34d399', '#070d0a', '#121f19'],
  },
  crimson: {
    accent: '#f43f5e',
    bg: '#0d080a',
    preview: ['#f43f5e', '#0d080a', '#211318'],
  },
};

export interface SettingsState {
  scheme: SchemeChoice;
  accentColor: string;
  bgPrimary: string;
  themePreset: ThemePreset;
  perfMode: PerfMode;
  perfModeUserSet: boolean;
  perfProbed: boolean;
  backgroundImage: string;
  backgroundOpacity: number;
  backgroundDim: number;
  backgroundBlur: number;
  /** Форк: размытая обложка текущего трека как фон деки на Главной. */
  homeCoverBackdrop: boolean;
  wallpaperRotation: boolean;
  wallpaperRotationNames: string[];
  wallpaperRotationMinutes: number;
  wallpaperRotationOrder: WallpaperRotationOrder;
  audioCacheLimitMB: number;
  imageCacheLimitMB: number;
  hoverPreload: boolean;
  hoverPreviewDuringPlayback: boolean;
  language: string;
  eqEnabled: boolean;
  eqGains: number[];
  eqPreset: string;
  eqPreamp: number | null;
  eqCustomPresets: EqCustomPreset[];
  normalizeVolume: boolean;
  skipSilence: boolean;
  streamQuality: StreamQuality;
  skipStuckAfterSec: SkipStuckAfterSec;
  crossfadeSec: number;
  crossfadeCurve: CrossfadeCurve;
  roomCrossfade: RoomCrossfade;
  roomAccess: RoomAccess;
  autoplay: boolean;
  playAltUploads: boolean;
  searchPlayback: SearchPlayback;
  sidebarCollapsed: boolean;
  floatingComments: boolean;
  startupPage: StartupPage;
  closeAction: CloseAction;
  uiScale: number;
  appIcon: AppIconId;
  miniPlayerOpacity: number | null;
  miniPlayerSolid: boolean;
  trackColumns: Partial<Record<TrackColumnId, number>>;
  pinnedPlaylists: SidebarPinnedPlaylist[];
  pinnedArtists: SidebarPinnedArtist[];
  discordRpcEnabled: boolean;
  discordRpcMode: DiscordRpcMode;
  discordRpcStatus: DiscordRpcStatus;
  discordRpcShowButton: boolean;
  discordRpcHidePaused: boolean;
  discordRpcLyrics: boolean;
  scrobbleEnabled: boolean;
  scrobbleNowPlaying: boolean;
  sendErrorReports: boolean;
  obsEnabled: boolean;
  obsServer: boolean;
  obsPort: number;
  obsTheme: ObsTheme;
  obsProgress: boolean;
  obsHidePaused: boolean;
  obsTxt: boolean;
  obsTxtPath: string;
  obsTemplate: string;
  soundwaveLanguages: string[];
  soundwaveGenres: string[];
  soundwaveMode: 'similar' | 'diverse';
  soundwaveHideLiked: boolean;
  soundwaveHideListened: boolean;
  blockedKeywords: string[];
  lyricsVisualizer: boolean;
  videoEnabled: boolean;
  videoUserSet: boolean;
  videoOrder: VideoKind[];
  videoPlace: VideoPlace;
  videoCoverOpacity: number;
  videoOff: VideoKind[];
  videoCacheLimitMB: number;
  lyricsHighlight: LyricsHighlight;
  artistWaveCollapsed: boolean;
  wallhavenApiKey: string;
  globalHotkeysEnabled: boolean;
  globalHotkeys: GlobalHotkeyMap;
  ymImportOrder: YmImportOrder;
  likesSort: TrackSort;
  playlistSorts: Record<string, TrackSort>;
  playlistPlace: PlaylistPlace;
  showErrorToasts: boolean;
  releaseNotifications: boolean;
  interfaceFont: InterfaceFont;
  customFontName: string;
  customFontFile: string;
  coverTint: boolean;
  coverAccent: boolean;
  customCss: string;
  customCssEnabled: boolean;
  layouts: LayoutState;
  liveBackground: boolean;
  deckCoverOpacity: number;
  homeShelfTab: HomeShelfTab;
  homeShelfOpen: boolean;
  homeAside: HomeAside;
  homeStation: StationId;
  setAccentColor: (color: string) => void;
  setBgPrimary: (bg: string) => void;
  setThemePreset: (id: ThemePreset) => void;
  setScheme: (scheme: SchemeChoice) => void;
  setPerfMode: (mode: PerfMode) => void;
  setBackgroundImage: (url: string) => void;
  setBackgroundOpacity: (opacity: number) => void;
  setBackgroundDim: (dim: number) => void;
  setBackgroundBlur: (blur: number) => void;
  setHomeCoverBackdrop: (v: boolean) => void;
  setWallpaperRotation: (v: boolean) => void;
  setWallpaperRotationNames: (names: string[]) => void;
  setWallpaperRotationMinutes: (minutes: number) => void;
  setWallpaperRotationOrder: (order: WallpaperRotationOrder) => void;
  setAudioCacheLimitMB: (limit: number) => void;
  setImageCacheLimitMB: (limit: number) => void;
  setHoverPreload: (enabled: boolean) => void;
  setHoverPreviewDuringPlayback: (enabled: boolean) => void;
  setLanguage: (lang: string) => void;
  setEqEnabled: (enabled: boolean) => void;
  setEqGains: (gains: number[]) => void;
  setEqPreset: (preset: string) => void;
  setEqBand: (index: number, gain: number) => void;
  setEqPreamp: (preamp: number | null) => void;
  saveEqCustomPreset: (name: string) => void;
  deleteEqCustomPreset: (id: string) => void;
  setNormalizeVolume: (enabled: boolean) => void;
  setSkipSilence: (enabled: boolean) => void;
  setStreamQuality: (quality: StreamQuality) => void;
  setSkipStuckAfterSec: (seconds: SkipStuckAfterSec) => void;
  setCrossfadeSec: (seconds: number) => void;
  setCrossfadeCurve: (curve: CrossfadeCurve) => void;
  setRoomCrossfade: (mode: RoomCrossfade) => void;
  setRoomAccess: (access: RoomAccess) => void;
  setAutoplay: (enabled: boolean) => void;
  setPlayAltUploads: (enabled: boolean) => void;
  setSearchPlayback: (mode: SearchPlayback) => void;
  toggleSidebar: () => void;
  setFloatingComments: (v: boolean) => void;
  setStartupPage: (page: StartupPage) => void;
  setCloseAction: (action: CloseAction) => void;
  setUiScale: (scale: number) => void;
  setAppIcon: (icon: AppIconId) => void;
  setMiniPlayerOpacity: (opacity: number) => void;
  setMiniPlayerSolid: (solid: boolean) => void;
  setTrackColumn: (id: TrackColumnId, width: number | null) => void;
  pinPlaylist: (playlist: SidebarPinnedPlaylist) => void;
  unpinPlaylist: (urn: string) => void;
  renamePinnedPlaylist: (urn: string, title: string) => void;
  pinArtist: (artist: SidebarPinnedArtist) => void;
  unpinArtist: (id: string) => void;
  refreshPinnedArtist: (artist: SidebarPinnedArtist) => void;
  reorderPinnedPlaylists: (urns: string[]) => void;
  setDiscordRpcEnabled: (enabled: boolean) => void;
  setDiscordRpcMode: (mode: DiscordRpcMode) => void;
  setDiscordRpcStatus: (status: DiscordRpcStatus) => void;
  setDiscordRpcShowButton: (show: boolean) => void;
  setDiscordRpcHidePaused: (hide: boolean) => void;
  setDiscordRpcLyrics: (enabled: boolean) => void;
  setScrobbleEnabled: (enabled: boolean) => void;
  setScrobbleNowPlaying: (enabled: boolean) => void;
  setSendErrorReports: (enabled: boolean) => void;
  setObsEnabled: (enabled: boolean) => void;
  setObsServer: (enabled: boolean) => void;
  setObsPort: (port: number) => void;
  setObsTheme: (theme: ObsTheme) => void;
  setObsProgress: (enabled: boolean) => void;
  setObsHidePaused: (enabled: boolean) => void;
  setObsTxt: (enabled: boolean) => void;
  setObsTxtPath: (path: string) => void;
  setObsTemplate: (template: string) => void;
  setSoundwaveLanguages: (langs: string[]) => void;
  setSoundwaveGenres: (genres: string[]) => void;
  setSoundwaveMode: (mode: 'similar' | 'diverse') => void;
  setSoundwaveHideLiked: (v: boolean) => void;
  setSoundwaveHideListened: (v: boolean) => void;
  setBlockedKeywords: (keywords: string[]) => void;
  setLyricsVisualizer: (v: boolean) => void;
  setVideoEnabled: (v: boolean) => void;
  setVideoOrder: (order: VideoKind[]) => void;
  setVideoKindOn: (kind: VideoKind, on: boolean) => void;
  setVideoCacheLimitMB: (mb: number) => void;
  setVideoPlace: (place: VideoPlace) => void;
  setVideoCoverOpacity: (opacity: number) => void;
  setLyricsHighlight: (v: LyricsHighlight) => void;
  setArtistWaveCollapsed: (v: boolean) => void;
  setWallhavenApiKey: (key: string) => void;
  setGlobalHotkeysEnabled: (enabled: boolean) => void;
  setGlobalHotkey: (action: GlobalHotkeyAction, accelerator: string) => void;
  resetGlobalHotkeys: () => void;
  setYmImportOrder: (order: YmImportOrder) => void;
  setLikesSort: (sort: TrackSort) => void;
  setPlaylistSort: (urn: string, sort: TrackSort) => void;
  setPlaylistPlace: (place: PlaylistPlace) => void;
  setShowErrorToasts: (v: boolean) => void;
  setReleaseNotifications: (v: boolean) => void;
  setInterfaceFont: (font: InterfaceFont) => void;
  setCustomFontName: (name: string) => void;
  setCustomFontFile: (file: string) => void;
  setCoverTint: (v: boolean) => void;
  setCoverAccent: (v: boolean) => void;
  setCustomCss: (css: string) => void;
  setCustomCssEnabled: (v: boolean) => void;
  setLayout: (scope: LayoutScope, entries: LayoutEntry[]) => void;
  resetLayout: (scope: LayoutScope) => void;
  setLiveBackground: (v: boolean) => void;
  setDeckCoverOpacity: (opacity: number) => void;
  setHomeShelfTab: (tab: HomeShelfTab) => void;
  setHomeShelfOpen: (open: boolean) => void;
  setHomeAside: (aside: HomeAside) => void;
  setHomeStation: (station: StationId) => void;
  resetTheme: () => void;
}

const DEFAULT_EQ_GAINS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const DEFAULTS = {
  scheme: 'dark' as SchemeChoice,
  accentColor: '#f5f5f7',
  bgPrimary: '#08080a',
  themePreset: 'dark' as ThemePreset,
  perfMode: 'beauty' as PerfMode,
  perfModeUserSet: false,
  perfProbed: false,
  backgroundImage: '',
  backgroundOpacity: 0.15,
  backgroundDim: 0,
  backgroundBlur: 0,
  homeCoverBackdrop: true,
  wallpaperRotation: false,
  wallpaperRotationNames: [] as string[],
  wallpaperRotationMinutes: 15,
  wallpaperRotationOrder: 'sequence' as WallpaperRotationOrder,
  audioCacheLimitMB: 1024,
  imageCacheLimitMB: 1024,
  hoverPreload: true,
  hoverPreviewDuringPlayback: false,
  language: navigator.language?.split('-')[0] || 'en',
  eqEnabled: false,
  eqGains: DEFAULT_EQ_GAINS,
  eqPreset: 'flat',
  eqPreamp: null as number | null,
  eqCustomPresets: [] as EqCustomPreset[],
  normalizeVolume: true,
  skipSilence: false,
  streamQuality: 'auto' as StreamQuality,
  skipStuckAfterSec: 0 as SkipStuckAfterSec,
  crossfadeSec: 0,
  crossfadeCurve: 'equal_power' as CrossfadeCurve,
  roomCrossfade: 'room' as RoomCrossfade,
  roomAccess: 'private' as RoomAccess,
  autoplay: true,
  playAltUploads: true,
  searchPlayback: 'results' as SearchPlayback,
  sidebarCollapsed: false,
  floatingComments: true,
  startupPage: 'home' as StartupPage,
  closeAction: 'tray' as CloseAction,
  uiScale: 100,
  appIcon: DEFAULT_APP_ICON,
  miniPlayerOpacity: null as number | null,
  miniPlayerSolid: false,
  trackColumns: {} as Partial<Record<TrackColumnId, number>>,
  pinnedPlaylists: [] as SidebarPinnedPlaylist[],
  pinnedArtists: [] as SidebarPinnedArtist[],
  discordRpcEnabled: true,
  discordRpcMode: 'track' as DiscordRpcMode,
  discordRpcStatus: 'track' as DiscordRpcStatus,
  discordRpcShowButton: true,
  discordRpcHidePaused: false,
  discordRpcLyrics: false,
  scrobbleEnabled: true,
  scrobbleNowPlaying: true,
  sendErrorReports: false,
  obsEnabled: false,
  obsServer: true,
  obsPort: 48555,
  obsTheme: 'card' as ObsTheme,
  obsProgress: true,
  obsHidePaused: false,
  obsTxt: false,
  obsTxtPath: '',
  obsTemplate: '{artist} - {title}',
  soundwaveLanguages: [] as string[],
  soundwaveGenres: [] as string[],
  soundwaveMode: 'similar' as 'similar' | 'diverse',
  soundwaveHideLiked: false,
  soundwaveHideListened: true,
  blockedKeywords: [] as string[],
  lyricsVisualizer: false,
  videoEnabled: true,
  videoUserSet: false,
  videoOrder: VIDEO_KINDS,
  videoPlace: 'background' as VideoPlace,
  videoCoverOpacity: 1,
  videoOff: [] as VideoKind[],
  videoCacheLimitMB: 1024,
  lyricsHighlight: 'word' as LyricsHighlight,
  artistWaveCollapsed: false,
  wallhavenApiKey: '',
  globalHotkeysEnabled: false,
  globalHotkeys: DEFAULT_GLOBAL_HOTKEYS,
  ymImportOrder: 'newest' as YmImportOrder,
  likesSort: 'default' as TrackSort,
  playlistSorts: {} as Record<string, TrackSort>,
  playlistPlace: 'end' as PlaylistPlace,
  showErrorToasts: true,
  releaseNotifications: false,
  interfaceFont: 'inter' as InterfaceFont,
  customFontName: '',
  customFontFile: '',
  coverTint: false,
  coverAccent: false,
  customCss: '',
  customCssEnabled: true,
  layouts: EMPTY_LAYOUT,
  liveBackground: false,
  deckCoverOpacity: 1,
  homeShelfTab: 'liked' as HomeShelfTab,
  homeShelfOpen: true,
  homeAside: 'next' as HomeAside,
  homeStation: 'wave' as StationId,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setAccentColor: (accentColor) => set({ accentColor, themePreset: 'custom' }),
      setBgPrimary: (bgPrimary) => set({ bgPrimary, themePreset: 'custom' }),
      setThemePreset: (id) => {
        if (id === 'custom') {
          set({ themePreset: 'custom' });
        } else {
          const preset = THEME_PRESETS[id];
          set({ themePreset: id, accentColor: preset.accent, bgPrimary: preset.bg });
        }
      },
      setScheme: (scheme) => set({ scheme }),
      setPerfMode: (perfMode) => set({ perfMode, perfModeUserSet: true }),
      setBackgroundImage: (backgroundImage) => set({ backgroundImage }),
      setBackgroundOpacity: (backgroundOpacity) => set({ backgroundOpacity }),
      setBackgroundDim: (backgroundDim) => set({ backgroundDim }),
      setBackgroundBlur: (backgroundBlur) => set({ backgroundBlur }),
      setHomeCoverBackdrop: (homeCoverBackdrop) => set({ homeCoverBackdrop }),
      setWallpaperRotation: (wallpaperRotation) => set({ wallpaperRotation }),
      setWallpaperRotationNames: (wallpaperRotationNames) => set({ wallpaperRotationNames }),
      setWallpaperRotationMinutes: (wallpaperRotationMinutes) => set({ wallpaperRotationMinutes }),
      setWallpaperRotationOrder: (wallpaperRotationOrder) => set({ wallpaperRotationOrder }),
      setAudioCacheLimitMB: (audioCacheLimitMB) => set({ audioCacheLimitMB }),
      setImageCacheLimitMB: (imageCacheLimitMB) => set({ imageCacheLimitMB }),
      setHoverPreload: (hoverPreload) => set({ hoverPreload }),
      setHoverPreviewDuringPlayback: (hoverPreviewDuringPlayback) =>
        set({ hoverPreviewDuringPlayback }),
      setLanguage: (language) => set({ language }),
      setEqEnabled: (eqEnabled) => set({ eqEnabled }),
      setEqGains: (eqGains) => set({ eqGains, eqPreset: 'custom' }),
      setEqPreset: (eqPreset) => set({ eqPreset }),
      setEqBand: (index, gain) =>
        set((s) => {
          const eqGains = [...s.eqGains];
          eqGains[index] = gain;
          return { eqGains, eqPreset: 'custom' };
        }),
      setEqPreamp: (eqPreamp) => set({ eqPreamp }),
      saveEqCustomPreset: (rawName) =>
        set((s) => {
          const name = rawName.trim().slice(0, EQ_PRESET_NAME_MAX);
          if (!name) return {};
          const gains = [...s.eqGains];
          const preamp = s.eqPreamp;
          const existing = s.eqCustomPresets.find(
            (p) => p.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
          );
          if (existing) {
            return {
              eqCustomPresets: s.eqCustomPresets.map((p) =>
                p.id === existing.id ? { ...p, name, gains, preamp } : p,
              ),
              eqPreset: existing.id,
            };
          }
          if (s.eqCustomPresets.length >= EQ_CUSTOM_PRESET_LIMIT) return {};
          const id = `user-${Date.now().toString(36)}`;
          return {
            eqCustomPresets: [...s.eqCustomPresets, { id, name, gains, preamp }],
            eqPreset: id,
          };
        }),
      deleteEqCustomPreset: (id) =>
        set((s) => ({
          eqCustomPresets: s.eqCustomPresets.filter((p) => p.id !== id),
          eqPreset: s.eqPreset === id ? 'custom' : s.eqPreset,
        })),
      setNormalizeVolume: (normalizeVolume) => set({ normalizeVolume }),
      setSkipSilence: (skipSilence) => set({ skipSilence }),
      setStreamQuality: (streamQuality) => set({ streamQuality }),
      setSkipStuckAfterSec: (skipStuckAfterSec) => set({ skipStuckAfterSec }),
      setCrossfadeSec: (seconds) =>
        set({ crossfadeSec: Math.min(CROSSFADE_MAX_SEC, Math.max(0, Math.round(seconds))) }),
      setCrossfadeCurve: (crossfadeCurve) => set({ crossfadeCurve }),
      setRoomCrossfade: (roomCrossfade) => set({ roomCrossfade }),
      setRoomAccess: (roomAccess) => set({ roomAccess }),
      setAutoplay: (autoplay) => set({ autoplay }),
      setPlayAltUploads: (playAltUploads) => set({ playAltUploads }),
      setSearchPlayback: (searchPlayback) => set({ searchPlayback }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setFloatingComments: (floatingComments) => set({ floatingComments }),
      setStartupPage: (startupPage) => set({ startupPage }),
      setCloseAction: (closeAction) => set({ closeAction }),
      setUiScale: (uiScale) => set({ uiScale }),
      setAppIcon: (appIcon) => set({ appIcon }),
      setMiniPlayerOpacity: (opacity) =>
        set({ miniPlayerOpacity: Math.min(1, Math.max(MINI_PLAYER_OPACITY_MIN, opacity)) }),
      setMiniPlayerSolid: (miniPlayerSolid) => set({ miniPlayerSolid }),
      setTrackColumn: (id, width) =>
        set((s) => {
          const { [id]: _, ...rest } = s.trackColumns;
          if (width == null) return { trackColumns: rest };
          const clamped = Math.round(Math.min(TRACK_COLUMN_MAX, Math.max(TRACK_COLUMN_MIN, width)));
          return { trackColumns: { ...rest, [id]: clamped } };
        }),
      pinPlaylist: (playlist) =>
        set((s) => ({
          pinnedPlaylists: [
            playlist,
            ...s.pinnedPlaylists.filter((item) => item.urn !== playlist.urn),
          ],
        })),
      unpinPlaylist: (urn) =>
        set((s) => ({
          pinnedPlaylists: s.pinnedPlaylists.filter((item) => item.urn !== urn),
        })),
      renamePinnedPlaylist: (urn, title) =>
        set((s) => ({
          pinnedPlaylists: s.pinnedPlaylists.map((item) =>
            item.urn === urn ? { ...item, title } : item,
          ),
        })),
      pinArtist: (artist) =>
        set((s) => ({
          pinnedArtists: [artist, ...s.pinnedArtists.filter((item) => item.id !== artist.id)],
        })),
      unpinArtist: (id) =>
        set((s) => ({
          pinnedArtists: s.pinnedArtists.filter((item) => item.id !== id),
        })),
      refreshPinnedArtist: (artist) =>
        set((s) => ({
          pinnedArtists: s.pinnedArtists.map((item) => (item.id === artist.id ? artist : item)),
        })),
      reorderPinnedPlaylists: (urns) =>
        set((s) => {
          const byUrn = new Map(s.pinnedPlaylists.map((p) => [p.urn, p]));
          const ordered = urns.flatMap((urn) => byUrn.get(urn) ?? []);
          const rest = s.pinnedPlaylists.filter((p) => !urns.includes(p.urn));
          return { pinnedPlaylists: [...ordered, ...rest] };
        }),
      setDiscordRpcEnabled: (discordRpcEnabled) => set({ discordRpcEnabled }),
      setDiscordRpcMode: (discordRpcMode) => set({ discordRpcMode }),
      setDiscordRpcStatus: (discordRpcStatus) => set({ discordRpcStatus }),
      setDiscordRpcShowButton: (discordRpcShowButton) => set({ discordRpcShowButton }),
      setDiscordRpcHidePaused: (discordRpcHidePaused) => set({ discordRpcHidePaused }),
      setDiscordRpcLyrics: (discordRpcLyrics) => set({ discordRpcLyrics }),
      setScrobbleEnabled: (scrobbleEnabled) => set({ scrobbleEnabled }),
      setScrobbleNowPlaying: (scrobbleNowPlaying) => set({ scrobbleNowPlaying }),
      setSendErrorReports: (sendErrorReports) => set({ sendErrorReports }),
      setObsEnabled: (obsEnabled) => set({ obsEnabled }),
      setObsServer: (obsServer) => set({ obsServer }),
      setObsPort: (obsPort) => set({ obsPort }),
      setObsTheme: (obsTheme) => set({ obsTheme }),
      setObsProgress: (obsProgress) => set({ obsProgress }),
      setObsHidePaused: (obsHidePaused) => set({ obsHidePaused }),
      setObsTxt: (obsTxt) => set({ obsTxt }),
      setObsTxtPath: (obsTxtPath) => set({ obsTxtPath }),
      setObsTemplate: (obsTemplate) => set({ obsTemplate }),
      setSoundwaveLanguages: (soundwaveLanguages) => set({ soundwaveLanguages }),
      setSoundwaveGenres: (soundwaveGenres) => set({ soundwaveGenres }),
      setSoundwaveMode: (soundwaveMode) => set({ soundwaveMode }),
      setSoundwaveHideLiked: (soundwaveHideLiked) => set({ soundwaveHideLiked }),
      setSoundwaveHideListened: (soundwaveHideListened) => set({ soundwaveHideListened }),
      setBlockedKeywords: (blockedKeywords) => set({ blockedKeywords }),
      setLyricsVisualizer: (lyricsVisualizer) => set({ lyricsVisualizer }),
      setVideoEnabled: (videoEnabled) => set({ videoEnabled, videoUserSet: true }),
      setVideoOrder: (videoOrder) => set({ videoOrder }),
      setVideoKindOn: (kind, on) =>
        set((s) => ({
          videoOff: on ? s.videoOff.filter((k) => k !== kind) : [...new Set([...s.videoOff, kind])],
        })),
      setVideoCacheLimitMB: (videoCacheLimitMB) => set({ videoCacheLimitMB }),
      setVideoPlace: (videoPlace) => set({ videoPlace }),
      setVideoCoverOpacity: (opacity) =>
        set({ videoCoverOpacity: Math.min(1, Math.max(0, opacity)) }),
      setLyricsHighlight: (lyricsHighlight) => set({ lyricsHighlight }),
      setArtistWaveCollapsed: (artistWaveCollapsed) => set({ artistWaveCollapsed }),
      setWallhavenApiKey: (wallhavenApiKey) => set({ wallhavenApiKey }),
      setGlobalHotkeysEnabled: (globalHotkeysEnabled) => set({ globalHotkeysEnabled }),
      setGlobalHotkey: (action, accelerator) =>
        set((s) => ({ globalHotkeys: { ...s.globalHotkeys, [action]: accelerator } })),
      resetGlobalHotkeys: () => set({ globalHotkeys: DEFAULT_GLOBAL_HOTKEYS }),
      setYmImportOrder: (ymImportOrder) => set({ ymImportOrder }),
      setLikesSort: (likesSort) => set({ likesSort }),
      setPlaylistSort: (urn, sort) =>
        set((s) => {
          const { [urn]: _, ...rest } = s.playlistSorts;
          return { playlistSorts: sort === 'default' ? rest : { ...rest, [urn]: sort } };
        }),
      setPlaylistPlace: (playlistPlace) => set({ playlistPlace }),
      setShowErrorToasts: (showErrorToasts) => set({ showErrorToasts }),
      setReleaseNotifications: (releaseNotifications) => set({ releaseNotifications }),
      setInterfaceFont: (interfaceFont) => set({ interfaceFont }),
      setCustomFontName: (customFontName) => set({ customFontName }),
      setCustomFontFile: (customFontFile) => set({ customFontFile }),
      setCoverTint: (coverTint) => set({ coverTint }),
      setCoverAccent: (coverAccent) => set({ coverAccent }),
      setCustomCss: (customCss) => set({ customCss }),
      setCustomCssEnabled: (customCssEnabled) => set({ customCssEnabled }),
      setLayout: (scope, entries) =>
        set((s) => ({ layouts: { ...EMPTY_LAYOUT, ...s.layouts, [scope]: entries } })),
      resetLayout: (scope) =>
        set((s) => ({ layouts: { ...EMPTY_LAYOUT, ...s.layouts, [scope]: [] } })),
      setLiveBackground: (liveBackground) => set({ liveBackground }),
      setDeckCoverOpacity: (opacity) =>
        set({ deckCoverOpacity: Math.min(1, Math.max(0, opacity)) }),
      setHomeShelfTab: (homeShelfTab) => set({ homeShelfTab }),
      setHomeShelfOpen: (homeShelfOpen) => set({ homeShelfOpen }),
      setHomeAside: (homeAside) => set({ homeAside }),
      setHomeStation: (homeStation) => set({ homeStation }),
      resetTheme: () =>
        set({
          scheme: DEFAULTS.scheme,
          accentColor: DEFAULTS.accentColor,
          bgPrimary: DEFAULTS.bgPrimary,
          themePreset: DEFAULTS.themePreset,
          backgroundImage: DEFAULTS.backgroundImage,
          backgroundOpacity: DEFAULTS.backgroundOpacity,
          backgroundDim: DEFAULTS.backgroundDim,
          backgroundBlur: DEFAULTS.backgroundBlur,
          wallpaperRotation: DEFAULTS.wallpaperRotation,
          wallpaperRotationNames: DEFAULTS.wallpaperRotationNames,
          wallpaperRotationMinutes: DEFAULTS.wallpaperRotationMinutes,
          wallpaperRotationOrder: DEFAULTS.wallpaperRotationOrder,
          interfaceFont: DEFAULTS.interfaceFont,
          customFontName: DEFAULTS.customFontName,
          customFontFile: DEFAULTS.customFontFile,
          coverTint: DEFAULTS.coverTint,
          coverAccent: DEFAULTS.coverAccent,
        }),
    }),
    {
      name: 'sc-settings',
      storage: createJSONStorage(() => tauriStorage),
      version: 29,
      migrate: (persistedState, version) => {
        const prev = (persistedState ?? {}) as Partial<SettingsState> & {
          soundwaveDiversity?: number;
          highQualityStreaming?: boolean;
          riverHidden?: string[];
          uiStyle?: unknown;
        };
        const { highQualityStreaming, riverHidden, uiStyle: _legacyUiStyle, ...kept } = prev;
        // v13 → v14: diversity-slider (0..1) → toggle ('similar' | 'diverse').
        // > 0.5 трактуем как 'diverse', иначе 'similar'.
        const inferredMode: 'similar' | 'diverse' =
          typeof prev.soundwaveDiversity === 'number' && prev.soundwaveDiversity > 0.5
            ? 'diverse'
            : 'similar';
        const next = {
          ...DEFAULTS,
          ...kept,
          soundwaveMode: prev.soundwaveMode ?? inferredMode,
        } as SettingsState;
        if (version < 20) {
          next.audioCacheLimitMB = normalizeAudioCacheLimit(next.audioCacheLimitMB);
          next.imageCacheLimitMB = normalizeImageCacheLimit(next.imageCacheLimitMB);
        }
        if (version < 21) {
          next.streamQuality = prev.streamQuality ?? (highQualityStreaming ? 'hq' : 'auto');
        }
        if (version < 23) {
          next.sendErrorReports = false;
        }
        if (version < 24) {
          next.hoverPreviewDuringPlayback = prev.hoverPreviewDuringPlayback ?? false;
        }
        if (version < 25) {
          next.layouts = deckFromPlayer(next.layouts);
        }
        if (version < 26) {
          next.layouts = layoutsFromRiver(riverHidden ?? [], next.layouts);
        }
        if (version < 27) {
          next.layouts = soundFromButtons(next.layouts);
        }
        if (version < 28) {
          if ((next.themePreset as string) === 'neon') {
            next.themePreset = 'ocean';
            next.accentColor = THEME_PRESETS.ocean.accent;
            next.bgPrimary = THEME_PRESETS.ocean.bg;
          } else if (next.themePreset === 'dark') {
            next.accentColor = THEME_PRESETS.dark.accent;
            next.bgPrimary = THEME_PRESETS.dark.bg;
          }
          if (next.streamQuality === 'uq') {
            next.streamQuality = 'hq';
          }
          if (next.appIcon !== 'ember' && next.appIcon !== 'mono' && next.appIcon !== 'auto') {
            next.appIcon = DEFAULT_APP_ICON;
          }
          next.sendErrorReports = false;
          next.releaseNotifications = false;
          next.liveBackground = false;
        }
        if (version < 29) {
          const bgLower = typeof next.bgPrimary === 'string' ? next.bgPrimary.toLowerCase() : '';
          if (
            (next.themePreset === 'dark' ||
              next.themePreset === 'spotify' ||
              next.themePreset === 'soundcloud') &&
            (bgLower === '#0a0a0c' || bgLower === '#000000')
          ) {
            next.bgPrimary = '#08080a';
          }
        }
        return next;
      },
      partialize: (s) => ({
        scheme: s.scheme,
        accentColor: s.accentColor,
        bgPrimary: s.bgPrimary,
        themePreset: s.themePreset,
        perfMode: s.perfMode,
        perfModeUserSet: s.perfModeUserSet,
        perfProbed: s.perfProbed,
        backgroundImage: s.backgroundImage,
        backgroundOpacity: s.backgroundOpacity,
        backgroundDim: s.backgroundDim,
        backgroundBlur: s.backgroundBlur,
        homeCoverBackdrop: s.homeCoverBackdrop,
        wallpaperRotation: s.wallpaperRotation,
        wallpaperRotationNames: s.wallpaperRotationNames,
        wallpaperRotationMinutes: s.wallpaperRotationMinutes,
        wallpaperRotationOrder: s.wallpaperRotationOrder,
        audioCacheLimitMB: s.audioCacheLimitMB,
        imageCacheLimitMB: s.imageCacheLimitMB,
        hoverPreload: s.hoverPreload,
        hoverPreviewDuringPlayback: s.hoverPreviewDuringPlayback,
        language: s.language,
        eqEnabled: s.eqEnabled,
        eqGains: s.eqGains,
        eqPreset: s.eqPreset,
        eqPreamp: s.eqPreamp,
        eqCustomPresets: s.eqCustomPresets,
        normalizeVolume: s.normalizeVolume,
        skipSilence: s.skipSilence,
        streamQuality: s.streamQuality,
        skipStuckAfterSec: s.skipStuckAfterSec,
        crossfadeSec: s.crossfadeSec,
        crossfadeCurve: s.crossfadeCurve,
        roomCrossfade: s.roomCrossfade,
        roomAccess: s.roomAccess,
        autoplay: s.autoplay,
        playAltUploads: s.playAltUploads,
        searchPlayback: s.searchPlayback,
        sidebarCollapsed: s.sidebarCollapsed,
        floatingComments: s.floatingComments,
        startupPage: s.startupPage,
        closeAction: s.closeAction,
        uiScale: s.uiScale,
        appIcon: s.appIcon,
        miniPlayerOpacity: s.miniPlayerOpacity,
        miniPlayerSolid: s.miniPlayerSolid,
        trackColumns: s.trackColumns,
        pinnedPlaylists: s.pinnedPlaylists,
        pinnedArtists: s.pinnedArtists,
        discordRpcEnabled: s.discordRpcEnabled,
        discordRpcMode: s.discordRpcMode,
        discordRpcStatus: s.discordRpcStatus,
        discordRpcShowButton: s.discordRpcShowButton,
        discordRpcHidePaused: s.discordRpcHidePaused,
        discordRpcLyrics: s.discordRpcLyrics,
        scrobbleEnabled: s.scrobbleEnabled,
        scrobbleNowPlaying: s.scrobbleNowPlaying,
        sendErrorReports: s.sendErrorReports,
        obsEnabled: s.obsEnabled,
        obsServer: s.obsServer,
        obsPort: s.obsPort,
        obsTheme: s.obsTheme,
        obsProgress: s.obsProgress,
        obsHidePaused: s.obsHidePaused,
        obsTxt: s.obsTxt,
        obsTxtPath: s.obsTxtPath,
        obsTemplate: s.obsTemplate,
        soundwaveLanguages: s.soundwaveLanguages,
        soundwaveGenres: s.soundwaveGenres,
        soundwaveMode: s.soundwaveMode,
        soundwaveHideLiked: s.soundwaveHideLiked,
        soundwaveHideListened: s.soundwaveHideListened,
        blockedKeywords: s.blockedKeywords,
        lyricsVisualizer: s.lyricsVisualizer,
        videoEnabled: s.videoEnabled,
        videoUserSet: s.videoUserSet,
        videoOrder: s.videoOrder,
        videoPlace: s.videoPlace,
        videoCoverOpacity: s.videoCoverOpacity,
        videoOff: s.videoOff,
        videoCacheLimitMB: s.videoCacheLimitMB,
        lyricsHighlight: s.lyricsHighlight,
        artistWaveCollapsed: s.artistWaveCollapsed,
        wallhavenApiKey: s.wallhavenApiKey,
        globalHotkeysEnabled: s.globalHotkeysEnabled,
        globalHotkeys: s.globalHotkeys,
        ymImportOrder: s.ymImportOrder,
        likesSort: s.likesSort,
        playlistSorts: s.playlistSorts,
        playlistPlace: s.playlistPlace,
        showErrorToasts: s.showErrorToasts,
        releaseNotifications: s.releaseNotifications,
        interfaceFont: s.interfaceFont,
        customFontName: s.customFontName,
        customFontFile: s.customFontFile,
        coverTint: s.coverTint,
        coverAccent: s.coverAccent,
        customCss: s.customCss,
        customCssEnabled: s.customCssEnabled,
        layouts: s.layouts,
        liveBackground: s.liveBackground,
        deckCoverOpacity: s.deckCoverOpacity,
        homeShelfTab: s.homeShelfTab,
        homeShelfOpen: s.homeShelfOpen,
        homeAside: s.homeAside,
        homeStation: s.homeStation,
      }),
    },
  ),
);
