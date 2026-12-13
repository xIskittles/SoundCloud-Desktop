import React, {useEffect, useRef, useState} from 'react';
import {getWallpaperUrl} from '../../../lib/cache';
import {coverSrc, extractPalette, type Rgb} from '../../../lib/cover-palette';
import {usePerfMode} from '../../../lib/perf';
import {useSettingsStore} from '../../../stores/settings';
import {CrossfadeImage} from '../../ui/CrossfadeImage';

const FALLBACK_COLOR: Rgb = [110, 110, 125];

export function useArtworkColor(artworkUrl: string | null): Rgb {
    const [color, setColor] = useState<Rgb>(FALLBACK_COLOR);
    const prevArtRef = useRef<string | null>(null);

    useEffect(() => {
        const src = coverSrc(artworkUrl);
        if (!src) {
            prevArtRef.current = null;
            setColor(FALLBACK_COLOR);
            return;
        }
        if (src === prevArtRef.current) return;
        prevArtRef.current = src;
        let cancelled = false;
        extractPalette(src).then((p) => {
            if (!cancelled) setColor(p?.average ?? FALLBACK_COLOR);
        });
        return () => {
            cancelled = true;
        };
    }, [artworkUrl]);

    return color;
}

/* ── Immersive backdrop ────────────────────────────────────────
 * Priority: the user's wallpaper (softly blurred, so the lyrics screen lives in
 * the same world as the rest of the app) → else the track artwork → else a flat
 * colour glow. The track's dominant colour always blooms on top as accent, and
 * a vertical veil keeps the lyrics legible. */

export const LyricsBackdrop = React.memo(
    ({artworkSrc, color}: { artworkSrc: string | null; color: [number, number, number] }) => {
        const perf = usePerfMode();
        const bgName = useSettingsStore((s) => s.backgroundImage);
        const wallpaperUrl = bgName ? getWallpaperUrl(bgName) : null;
        const blur = perf.blur(wallpaperUrl ? 52 : 72);
        const [r, g, b] = color;

        return (
            <div
                data-ui="lyrics-backdrop"
                className="absolute inset-0 pointer-events-none"
                style={{contain: 'strict', transform: 'translateZ(0)'}}
            >
                {wallpaperUrl ? (
                    <CrossfadeImage
                        src={wallpaperUrl}
                        fade={perf.mode !== 'light'}
                        className="absolute inset-0 w-full h-full object-cover"
                        style={{
                            filter: blur > 0 ? `blur(${blur}px) saturate(1.12)` : undefined,
                            opacity: 0.78,
                            transform: 'scale(1.08) translateZ(0)',
                        }}
                    />
                ) : artworkSrc && blur > 0 ? (
                    <img
                        src={artworkSrc}
                        alt=""
                        className="w-full h-full object-cover scale-[1.2] opacity-30"
                        style={{filter: `blur(${blur}px) saturate(1.2)`}}
                        loading="eager"
                        decoding="async"
                    />
                ) : (
                    <div
                        className="absolute inset-0"
                        style={{
                            background: `
                radial-gradient(ellipse at 25% 50%, rgba(${r},${g},${b},0.2) 0%, transparent 60%),
                radial-gradient(ellipse at 75% 70%, rgba(${r},${g},${b},0.12) 0%, transparent 50%)
              `,
                        }}
                    />
                )}

                {/* track-colour bloom — ties the song's hue into the scene */}
                <div
                    className="absolute inset-0"
                    style={{
                        background: `
              radial-gradient(60% 55% at 26% 28%, rgba(${r},${g},${b},0.30) 0%, transparent 60%),
              radial-gradient(55% 55% at 80% 78%, rgba(${r},${g},${b},0.18) 0%, transparent 60%)
            `,
                    }}
                />

                {/* readability veil — lighter when there's a wallpaper so it stays visible */}
                <div
                    className="absolute inset-0"
                    style={{
                        background: wallpaperUrl
                            ? 'linear-gradient(180deg, rgb(var(--paper) / 0.42) 0%, rgb(var(--paper) / 0.5) 46%, rgb(var(--paper) / 0.72) 100%)'
                            : 'linear-gradient(180deg, rgb(var(--paper) / 0.3) 0%, rgb(var(--paper) / 0.56) 48%, rgb(var(--paper) / 0.84) 100%)',
                    }}
                />
            </div>
        );
    },
);
