import { convertFileSrc } from '@tauri-apps/api/core';
import { appCacheDir, join } from '@tauri-apps/api/path';
import { BaseDirectory, mkdir, remove, writeFile } from '@tauri-apps/plugin-fs';
import { type Track, usePlayerStore } from '../stores/player';
import {
  buildStorageUrls,
  downloadFallbackUrls,
  getSessionId,
  requestedQuality,
  streamFallbackUrls,
} from './api';
import { edgeFetch } from './edge';
import { getArtistDisplay, getDisplayTitle } from './track-display';
import { volumeGain } from './volume';

const LEGACY_TEMP_AUDIO_FILE = 'android-current-track.m4a';
const TIMEUPDATE_THROTTLE_MS = 100;

export interface AndroidAudioCallbacks {
  onTick: (timeSec: number, durationSec: number) => void;
  onLoadedDuration: (durationSec: number) => void;
  onEnded: () => void;
  onError: (error: unknown) => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
}

let audioEl: HTMLAudioElement | null = null;
let callbacks: AndroidAudioCallbacks | null = null;
let activeAbort: AbortController | null = null;
let activeBlobUrl: string | null = null;
let activeLoadSeq = 0;
let isLoadingTrack = false;
let diskWriteQueue: Promise<void> = Promise.resolve();
let lastTickNotifyAt = 0;
let lastVolumeFactor = 1;

function tempAudioFilename(loadSeq: number): string {
  return `android-current-track-${loadSeq % 2}.m4a`;
}

function enqueueDiskWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = diskWriteQueue.then(task, task);
  diskWriteQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function revokeActiveBlob(): void {
  if (activeBlobUrl) {
    URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = null;
  }
}

function clampHtmlVolume(gain: number): number {
  if (!Number.isFinite(gain)) return 1;
  return Math.max(0, Math.min(1, gain));
}

function isAutoplayBlocked(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'NotAllowedError') return true;
  if (err instanceof Error && /NotAllowedError|user didn't interact/i.test(err.message)) {
    return true;
  }
  return false;
}

function getOrCreateAudio(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  if (audioEl) return audioEl;

  const el = document.createElement('audio');
  el.preload = 'auto';

  el.addEventListener('timeupdate', () => {
    const now = performance.now();
    if (now - lastTickNotifyAt < TIMEUPDATE_THROTTLE_MS) return;
    lastTickNotifyAt = now;
    const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    callbacks?.onTick(el.currentTime || 0, duration);
    updateAndroidMediaPosition();
  });

  el.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(el.duration) && el.duration > 0) {
      callbacks?.onLoadedDuration(el.duration);
    }
    updateAndroidMediaPosition();
  });

  el.addEventListener('ended', () => {
    callbacks?.onEnded();
  });

  el.addEventListener('error', () => {
    if (!el.getAttribute('src')) return;
    if (isLoadingTrack) return;
    const mediaError = el.error;
    callbacks?.onError(
      new Error(mediaError?.message || `MediaError code ${mediaError?.code ?? 'unknown'}`),
    );
  });

  audioEl = el;
  registerMediaSessionHandlers();
  return el;
}

export function resyncAndroidAudio(): { timeSec: number; durationSec: number } | null {
  if (!audioEl?.getAttribute('src')) return null;
  const durationSec =
    Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 0;
  const timeSec = audioEl.currentTime || 0;
  updateAndroidMediaPosition();
  return { timeSec, durationSec };
}

function registerMediaSessionHandlers(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Unsupported action in older WebViews
    }
  };

  safeSet('play', () => {
    usePlayerStore.getState().resume();
  });
  safeSet('pause', () => {
    usePlayerStore.getState().pause();
  });
  safeSet('previoustrack', () => {
    callbacks?.onPrev();
  });
  safeSet('nexttrack', () => {
    callbacks?.onNext();
  });
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      callbacks?.onSeek(Math.max(0, details.seekTime));
    }
  });
  safeSet('seekbackward', (details) => {
    const offset = details.seekOffset ?? 10;
    const current = audioEl?.currentTime ?? 0;
    callbacks?.onSeek(Math.max(0, current - offset));
  });
  safeSet('seekforward', (details) => {
    const offset = details.seekOffset ?? 10;
    const current = audioEl?.currentTime ?? 0;
    const max =
      audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0
        ? audioEl.duration
        : current + offset;
    callbacks?.onSeek(Math.min(max, current + offset));
  });
}

export function initAndroidAudio(cb: AndroidAudioCallbacks): void {
  callbacks = cb;
  getOrCreateAudio();
}

export function updateAndroidMetadata(track: Track): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof MediaMetadata === 'undefined') return;
  const display = getArtistDisplay(track);
  const title = getDisplayTitle(track);
  const artist = display.primary || track.user?.username || '';
  const artworkUrl = track.artwork_url?.startsWith('https://')
    ? track.artwork_url.replace('-large', '-t500x500')
    : undefined;

  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      artwork: artworkUrl ? [{ src: artworkUrl, sizes: '500x500', type: 'image/jpeg' }] : [],
    });
  } catch {
    // Ignore MediaMetadata errors in restricted WebViews
  }
}

export function updateAndroidPlaybackState(playing: boolean): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  } catch {}
  updateAndroidMediaPosition();
}

export function updateAndroidMediaPosition(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  if (!audioEl) return;
  const duration = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 0;
  if (duration <= 0) return;
  const position = Math.max(0, Math.min(duration, audioEl.currentTime || 0));
  const playbackRate =
    Number.isFinite(audioEl.playbackRate) && audioEl.playbackRate > 0 ? audioEl.playbackRate : 1;
  try {
    navigator.mediaSession.setPositionState({ duration, playbackRate, position });
  } catch {}
}

export function androidApplyVolume(factor = lastVolumeFactor): void {
  lastVolumeFactor = factor;
  const el = audioEl;
  if (!el) return;
  const gain = volumeGain(usePlayerStore.getState().volume) * factor;
  el.volume = clampHtmlVolume(gain);
}

export function androidSetPlaybackRate(rate: number): void {
  if (!audioEl) return;
  audioEl.playbackRate = rate;
  updateAndroidMediaPosition();
}

export function androidPlay(): void {
  const el = audioEl;
  if (!el?.getAttribute('src')) return;
  el.play().catch((err) => {
    if (isAutoplayBlocked(err)) {
      usePlayerStore.getState().pause();
    } else {
      console.warn('[AudioAndroid] play failed:', err);
    }
  });
  updateAndroidPlaybackState(true);
}

export function androidPause(): void {
  if (audioEl) {
    audioEl.pause();
  }
  updateAndroidPlaybackState(false);
}

export function androidStop(): void {
  activeLoadSeq++;
  isLoadingTrack = false;
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (audioEl) {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
  }
  revokeActiveBlob();
  updateAndroidPlaybackState(false);
}

export function androidSeek(seconds: number): void {
  if (!audioEl?.getAttribute('src')) return;
  const max =
    Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : seconds;
  audioEl.currentTime = Math.max(0, Math.min(max, seconds));
  lastTickNotifyAt = 0;
  updateAndroidMediaPosition();
}

function extractRedirectUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  for (const key of ['url', 'streamUrl', 'stream_url', 'redirect', 'hls', 'hls_url']) {
    const val = obj[key];
    if (typeof val === 'string' && /^https?:\/\//i.test(val)) {
      return val;
    }
  }
  return null;
}

async function resolveAndroidMediaSource(
  track: Track,
  signal: AbortSignal,
  loadSeq: number,
): Promise<{ src: string; revokeOnDone: boolean }> {
  const quality = requestedQuality();
  const candidates = [
    ...streamFallbackUrls(track.urn, quality),
    ...downloadFallbackUrls(track.urn),
    ...buildStorageUrls(track.urn),
  ];

  const sessionId = getSessionId();
  const headers = new Headers();
  if (sessionId && sessionId !== 'undefined' && sessionId !== 'null') {
    headers.set('x-session-id', sessionId);
  }

  let lastError: unknown = null;

  for (const candidateUrl of candidates) {
    if (signal.aborted || loadSeq !== activeLoadSeq) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const res = await edgeFetch(candidateUrl, { headers, signal });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }

      const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        const directUrl = extractRedirectUrl(json);
        if (directUrl) {
          return { src: directUrl, revokeOnDone: false };
        }
        lastError = new Error('no stream available');
        continue;
      }

      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength === 0) {
        lastError = new Error('empty audio response');
        continue;
      }

      if (signal.aborted || loadSeq !== activeLoadSeq) {
        throw new DOMException('Aborted', 'AbortError');
      }

      try {
        const filename = tempAudioFilename(loadSeq);
        const staleFilename = tempAudioFilename(loadSeq + 1);
        const src = await enqueueDiskWrite(async () => {
          if (signal.aborted || loadSeq !== activeLoadSeq) {
            throw new DOMException('Aborted', 'AbortError');
          }
          await mkdir('', { baseDir: BaseDirectory.AppCache, recursive: true }).catch(() => {});
          await remove(filename, { baseDir: BaseDirectory.AppCache }).catch(() => {});
          if (signal.aborted || loadSeq !== activeLoadSeq) {
            throw new DOMException('Aborted', 'AbortError');
          }
          await writeFile(filename, bytes, { baseDir: BaseDirectory.AppCache });
          await remove(staleFilename, { baseDir: BaseDirectory.AppCache }).catch(() => {});
          await remove(LEGACY_TEMP_AUDIO_FILE, { baseDir: BaseDirectory.AppCache }).catch(() => {});
          const cacheRoot = await appCacheDir();
          const fullPath = await join(cacheRoot, filename);
          return convertFileSrc(fullPath);
        });
        return { src, revokeOnDone: false };
      } catch (diskErr) {
        if (
          (diskErr instanceof DOMException && diskErr.name === 'AbortError') ||
          signal.aborted ||
          loadSeq !== activeLoadSeq
        ) {
          throw diskErr;
        }
        const mime = contentType.split(';')[0] || 'audio/mp4';
        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
        return { src: blobUrl, revokeOnDone: true };
      }
    } catch (err) {
      if (signal.aborted || loadSeq !== activeLoadSeq) throw err;
      lastError = err;
    }
  }

  throw lastError ?? new Error('no stream available');
}

async function waitForReadyToSeek(
  el: HTMLAudioElement,
  signal: AbortSignal,
): Promise<number | null> {
  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (el.error) {
    throw new Error(el.error.message || 'failed to decode audio');
  }
  if (el.readyState >= 1) {
    return Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
  }
  return new Promise<number | null>((resolve, reject) => {
    const cleanup = () => {
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
    };
    const onLoaded = () => {
      cleanup();
      resolve(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    };
    const onError = () => {
      cleanup();
      reject(new Error(el.error?.message || 'failed to decode audio'));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    el.addEventListener('loadedmetadata', onLoaded, { once: true });
    el.addEventListener('error', onError, { once: true });
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function loadAndroidTrack(
  track: Track,
  isCurrentGen: () => boolean,
  resumeAt: number,
  shouldPlay: boolean,
): Promise<{ durationSecs: number | null }> {
  const el = getOrCreateAudio();
  if (!el) throw new Error('Audio element unavailable');

  const loadSeq = ++activeLoadSeq;
  isLoadingTrack = true;

  if (activeAbort) {
    activeAbort.abort();
  }
  const abort = new AbortController();
  activeAbort = abort;

  el.pause();
  el.removeAttribute('src');
  el.load();
  revokeActiveBlob();

  try {
    const resolved = await resolveAndroidMediaSource(track, abort.signal, loadSeq);
    if (!isCurrentGen() || abort.signal.aborted || loadSeq !== activeLoadSeq) {
      if (resolved.revokeOnDone) URL.revokeObjectURL(resolved.src);
      throw new DOMException('Aborted', 'AbortError');
    }

    if (resolved.revokeOnDone) {
      activeBlobUrl = resolved.src;
    }

    el.src = resolved.src;
    androidApplyVolume(lastVolumeFactor);
    el.playbackRate = usePlayerStore.getState().playbackRate;
    el.load();

    const durationSecs = await waitForReadyToSeek(el, abort.signal);
    if (!isCurrentGen() || abort.signal.aborted || loadSeq !== activeLoadSeq) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (resumeAt > 0) {
      const max = durationSecs ?? resumeAt;
      el.currentTime = Math.max(0, Math.min(max, resumeAt));
    }

    if (shouldPlay && usePlayerStore.getState().isPlaying) {
      try {
        await el.play();
        updateAndroidPlaybackState(true);
      } catch (err) {
        if (isAutoplayBlocked(err)) {
          usePlayerStore.getState().pause();
          updateAndroidPlaybackState(false);
        } else {
          throw err;
        }
      }
    } else {
      el.pause();
      updateAndroidPlaybackState(false);
    }

    return { durationSecs };
  } finally {
    if (loadSeq === activeLoadSeq) {
      isLoadingTrack = false;
    }
  }
}
