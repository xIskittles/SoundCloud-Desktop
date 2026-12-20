import { useSyncExternalStore } from 'react';
import { useSettingsStore } from '../stores/settings';
import type { AppIconId } from './app-icons';
import { trackedInvoke as invoke, logError } from './diagnostics';
import { isAndroid } from './platform';

type Rgb = [number, number, number];

interface IconPalette {
  bgTop: string;
  bgBot: string;
  washTop: string;
  washOpacity: number;
  border: string;
  topSheen: string;
  cloud: string;
  bars: string;
}

let pushing = Promise.resolve();
let pushTimer: number | null = null;
let lastPushedKey = '';

let autoAccent = '#f5f5f7';
let autoBg = '#08080a';

const EMBER_URL = buildIconSvgDataUrl({
  bgTop: '#ff5c0a',
  bgBot: '#e04200',
  washTop: '#ffffff',
  washOpacity: 0.08,
  border: 'rgba(255,255,255,0.20)',
  topSheen: 'rgba(255,255,255,0.16)',
  cloud: '#ffffff',
  bars: 'rgba(255,255,255,0.92)',
});

const MONO_URL = buildIconSvgDataUrl({
  bgTop: '#16161b',
  bgBot: '#0b0b0e',
  washTop: '#ffffff',
  washOpacity: 0.035,
  border: 'rgba(255,255,255,0.09)',
  topSheen: 'rgba(255,255,255,0.11)',
  cloud: '#f4f4f6',
  bars: 'rgba(244,244,246,0.82)',
});

let autoUrlCache = buildAutoIconSvgDataUrl(autoAccent, autoBg);
const listeners = new Set<() => void>();

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function parseHex(hex: string, fallback: Rgb): Rgb {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return fallback;
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbHex([r, g, b]: Rgb): string {
  const ch = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

function rgbaStr([r, g, b]: Rgb, a: number): string {
  return `rgba(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))},${a})`;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function relLum([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relLum(a);
  const lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Smoked Atmospheric adaptive icon:
 * - Preserves the app's dark smoked obsidian surface tinted softly by bgPrimary + accentColor.
 * - Renders the crisp geometric SoundCloud bars+cloud mark in the active accent color
 *   (lifting luminance automatically if a custom accent would have low contrast on bgPrimary).
 */
function buildAutoIconSvgDataUrl(accentHex: string, bgHex: string): string {
  const accent = parseHex(accentHex, [245, 245, 247]);
  const bg = parseHex(bgHex, [8, 8, 10]);
  const [, s] = rgbToHsl(accent);
  const bgLum = relLum(bg);

  // If the user picked an unusually bright custom background, keep a clean dark mark
  if (bgLum > 0.42) {
    const tileTop = rgbHex(mix(bg, [255, 255, 255], 0.08));
    const tileBot = rgbHex(mix(bg, [0, 0, 0], 0.06));
    const mark = contrastRatio(accent, bg) >= 3.2 ? accent : ([16, 16, 20] as Rgb);
    return buildIconSvgDataUrl({
      bgTop: tileTop,
      bgBot: tileBot,
      washTop: rgbHex(accent),
      washOpacity: 0.08,
      border: 'rgba(0,0,0,0.14)',
      topSheen: 'rgba(255,255,255,0.4)',
      cloud: rgbHex(mark),
      bars: rgbaStr(mark, 0.72),
    });
  }

  // Standard dark / obsidian canvas (including custom dark bg)
  const neutral = s < 0.12;
  const surfaceBase = neutral ? bg : mix(bg, accent, 0.08);
  const bgTopRgb = mix(surfaceBase, [255, 255, 255], 0.065);
  const bgBotRgb = mix(surfaceBase, [0, 0, 0], 0.16);

  // Ensure crisp legibility for any custom accent color (even very dark custom picks)
  let glyphRgb = accent;
  if (contrastRatio(glyphRgb, bgTopRgb) < 3.6) {
    glyphRgb = mix(accent, [245, 245, 247], 0.65);
  }

  return buildIconSvgDataUrl({
    bgTop: rgbHex(bgTopRgb),
    bgBot: rgbHex(bgBotRgb),
    washTop: rgbHex(glyphRgb),
    washOpacity: neutral ? 0.04 : 0.12,
    border: neutral ? 'rgba(255,255,255,0.11)' : rgbaStr(glyphRgb, 0.28),
    topSheen: neutral ? 'rgba(255,255,255,0.12)' : rgbaStr(glyphRgb, 0.22),
    cloud: rgbHex(glyphRgb),
    bars: rgbaStr(glyphRgb, 0.84),
  });
}

function buildIconSvgDataUrl(p: IconPalette): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="tile" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${p.bgTop}"/>
      <stop offset="100%" stop-color="${p.bgBot}"/>
    </linearGradient>
    <linearGradient id="wash" x1="50%" y1="0%" x2="50%" y2="75%">
      <stop offset="0%" stop-color="${p.washTop}" stop-opacity="${p.washOpacity}"/>
      <stop offset="100%" stop-color="${p.washTop}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="rim" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${p.topSheen}"/>
      <stop offset="32%" stop-color="${p.border}"/>
      <stop offset="100%" stop-color="${p.border}"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#tile)"/>
  <rect x="8" y="8" width="496" height="496" rx="116" fill="url(#wash)"/>
  <rect x="11" y="11" width="490" height="490" rx="113" fill="none" stroke="url(#rim)" stroke-width="6"/>
  <g fill="${p.bars}">
    <rect x="76" y="266" width="28" height="72" rx="14"/>
    <rect x="124" y="224" width="28" height="114" rx="14"/>
    <rect x="172" y="192" width="28" height="146" rx="14"/>
  </g>
  <path fill="${p.cloud}" d="M 222 328 L 222 204 Q 222 194 230 189.4 A 84 84 0 0 1 366.4 227.7 A 56 56 0 1 1 380 338 L 232 338 Q 222 338 222 328 Z"/>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function subscribeAuto(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getAutoSnapshot(): string {
  return autoUrlCache;
}

export function appIconUrl(id: AppIconId): string {
  if (id === 'ember') return EMBER_URL;
  if (id === 'mono') return MONO_URL;
  return autoUrlCache;
}

export function useAppIconUrl(id: AppIconId): string {
  const autoUrl = useSyncExternalStore(subscribeAuto, getAutoSnapshot);
  if (id === 'ember') return EMBER_URL;
  if (id === 'mono') return MONO_URL;
  return autoUrl;
}

export function syncAutoAppIconColors(accent: string, bg: string): void {
  const normAccent = accent.toLowerCase();
  const normBg = bg.toLowerCase();
  if (normAccent === autoAccent && normBg === autoBg) return;
  autoAccent = normAccent;
  autoBg = normBg;
  autoUrlCache = buildAutoIconSvgDataUrl(autoAccent, autoBg);
  for (const listener of listeners) listener();
  if (!isAndroid() && useSettingsStore.getState().appIcon === 'auto') {
    schedulePush(220);
  }
}

export function initAppIcon() {
  if (isAndroid()) return;
  const s = useSettingsStore.getState();
  autoAccent = s.accentColor.toLowerCase();
  autoBg = s.bgPrimary.toLowerCase();
  autoUrlCache = buildAutoIconSvgDataUrl(autoAccent, autoBg);
  push();
  useSettingsStore.subscribe((state, prev) => {
    if (state.appIcon !== prev.appIcon) push();
  });
}

function schedulePush(delayMs: number) {
  if (pushTimer !== null) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => {
    pushTimer = null;
    push();
  }, delayMs);
}

function currentIconKey(id: AppIconId): string {
  return id === 'auto' ? `auto:${autoAccent}:${autoBg}` : id;
}

function push() {
  if (isAndroid()) return;
  const id = useSettingsStore.getState().appIcon;
  const key = currentIconKey(id);
  if (key === lastPushedKey) return;
  lastPushedKey = key;
  pushing = pushing.then(() => send(id)).catch((error) => logError(`[AppIcon] ${error}`));
}

async function send(id: AppIconId) {
  return invoke<void>('app_icon_set', await toPng(appIconUrl(id), 256));
}

async function toPng(url: string, fallbackSize: number): Promise<Uint8Array> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const size = image.naturalWidth > 0 ? Math.min(image.naturalWidth, 256) : fallbackSize;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d')?.drawImage(image, 0, 0, size, size);
  const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!png) throw new Error('the icon could not be drawn');
  return new Uint8Array(await png.arrayBuffer());
}
