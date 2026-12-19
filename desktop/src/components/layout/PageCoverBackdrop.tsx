import React, { type CSSProperties, useEffect, useState } from 'react';
import {
  type CoverPalette,
  coverSrc,
  extractPalette,
  type Rgb,
  tintFromRgb,
} from '../../lib/cover-palette';
import { usePageCoverStore } from '../../lib/page-cover';
import { usePerfMode } from '../../lib/perf';
import { usePlayerStore } from '../../stores/player';
import './page-cover-backdrop.css';

interface BackdropColors {
  a: string;
  b: string;
}

const rgb = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

function isNeutral([r, g, b]: Rgb): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 || (max - min) / 255 < 0.08;
}

function deriveColors(palette: CoverPalette): BackdropColors {
  const primary = isNeutral(palette.primary) ? palette.average : palette.primary;
  const secondary = isNeutral(palette.secondary) ? primary : palette.secondary;
  return {
    a: rgb(tintFromRgb(primary)),
    b: rgb(tintFromRgb(secondary)),
  };
}

export const PageCoverBackdrop = React.memo(() => {
  const perf = usePerfMode();
  const pageCover = usePageCoverStore((s) => s.pageCover);
  const trackCover = usePlayerStore((s) =>
    s.currentTrack ? s.currentTrack.artwork_url || s.currentTrack.user?.avatar_url || null : null,
  );
  const effectiveUrl = pageCover || trackCover || null;
  const src = coverSrc(effectiveUrl);
  const [colors, setColors] = useState<BackdropColors | null>(null);

  useEffect(() => {
    if (!src) {
      setColors(null);
      return;
    }
    let alive = true;
    extractPalette(src).then((palette) => {
      if (!alive) return;
      setColors(palette ? deriveColors(palette) : null);
    });
    return () => {
      alive = false;
    };
  }, [src]);

  const style = {
    '--page-cover-a': colors ? colors.a : 'transparent',
    '--page-cover-b': colors ? colors.b : 'transparent',
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      className="page-cover-backdrop"
      data-active={colors ? '' : undefined}
      data-animate={perf.mode === 'light' ? undefined : ''}
      style={style}
    />
  );
});
