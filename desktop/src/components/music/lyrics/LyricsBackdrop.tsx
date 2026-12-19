import React, { useEffect, useRef, useState } from 'react';
import { getWallpaperUrl } from '../../../lib/cache';
import { coverSrc, extractPalette, type Rgb } from '../../../lib/cover-palette';
import { usePerfMode } from '../../../lib/perf';
import { useSettingsStore } from '../../../stores/settings';
import { CrossfadeImage } from '../../ui/CrossfadeImage';
import './lyrics-backdrop.css';

const FALLBACK_COLOR: Rgb = [110, 110, 125];

export function useArtworkColor(artworkUrl: string | null): Rgb {
  const [color, setColor] = useState<Rgb>(FALLBACK_COLOR);
  const resolvedArtRef = useRef<string | null>(null);

  useEffect(() => {
    const src = coverSrc(artworkUrl);
    if (!src) {
      resolvedArtRef.current = null;
      setColor(FALLBACK_COLOR);
      return;
    }
    if (src === resolvedArtRef.current) return;
    let cancelled = false;
    extractPalette(src).then((p) => {
      if (!cancelled) {
        resolvedArtRef.current = src;
        setColor(p?.primary ?? p?.average ?? FALLBACK_COLOR);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [artworkUrl]);

  return color;
}

/* ── Immersive backdrop ────────────────────────────────────────
 * Priority: the user's wallpaper (softly blurred and faded into #08080a with a
 * subtle localized dominant-color aura) → else a localized blurred cover aura
 * mirroring Home's `.deck-backdrop` → else a soft localized radial gradient
 * using the extracted dominant color (light mode or missing cover). */

export const LyricsBackdrop = React.memo(
  ({ artworkSrc, color }: { artworkSrc: string | null; color: [number, number, number] }) => {
    const perf = usePerfMode();
    const bgName = useSettingsStore((s) => s.backgroundImage);
    const wallpaperUrl = bgName ? getWallpaperUrl(bgName) : null;
    const wallpaperBlur = perf.blur(52);
    const [r, g, b] = color;

    return (
      <div data-ui="lyrics-backdrop" aria-hidden="true">
        {wallpaperUrl ? (
          <>
            <CrossfadeImage
              src={wallpaperUrl}
              fade={perf.mode !== 'light'}
              className="absolute inset-0 w-full h-full object-cover"
              style={{
                filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px) saturate(1.12)` : undefined,
                opacity: 0.72,
                transform: 'scale(1.08) translateZ(0)',
              }}
            />
            <div className="lyrics-backdrop-wallpaper-fade" />
            <div
              className="lyrics-backdrop-fallback"
              style={{
                background: `radial-gradient(ellipse 44% 50% at 50% 42%, rgba(${r},${g},${b},0.22) 0%, rgba(${r},${g},${b},0.08) 45%, transparent 78%)`,
              }}
            />
          </>
        ) : artworkSrc && perf.mode !== 'light' ? (
          <div className="lyrics-backdrop-aura" style={{ backgroundImage: `url(${artworkSrc})` }} />
        ) : (
          <div
            className="lyrics-backdrop-fallback"
            style={{
              background: `radial-gradient(ellipse 44% 50% at 50% 42%, rgba(${r},${g},${b},0.28) 0%, rgba(${r},${g},${b},0.10) 45%, transparent 78%)`,
            }}
          />
        )}
      </div>
    );
  },
);
