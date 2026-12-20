import React, { useEffect, useRef } from 'react';
import { getAccentCssVars } from '../../lib/apply-theme';
import { useCoverPalette } from '../../lib/cover-palette';
import { art } from '../../lib/formatters';
import { useIsMobileLayout } from '../../lib/mobile-layout';
import { useScheme } from '../../lib/scheme';
import { activeLook } from '../../lib/themes/records';
import { useLyricsStore } from '../../stores/lyrics';
import { usePlayerStore } from '../../stores/player';
import { useSettingsStore } from '../../stores/settings';
import { useThemesStore } from '../../stores/themes';
import { LyricsBackdrop, useArtworkColor } from './lyrics/LyricsBackdrop';
import { LyricsHeader } from './lyrics/LyricsHeader';
import { LyricsPane } from './lyrics/LyricsPane';
import { LyricsVisualizer } from './lyrics/LyricsVisualizer';
import { SplitDivider } from './lyrics/SplitDivider';
import { TimedCommentsRail } from './lyrics/TimedComments';
import { TrackColumn } from './lyrics/TrackColumn';
import { PlayerVideo } from './lyrics/TrackVideo';

/* ── Lyrics Panel (fullscreen) ────────────────────────────────
 * Thin shell: immersive backdrop (wallpaper-aware) + floating header (close is
 * pinned top-right, never shifts) + the split track/lyrics/comments composition.
 * All the heavy pieces live in ./lyrics/*. */

export const LyricsPanel = React.memo(() => {
  const open = useLyricsStore((s) => s.open);
  const close = useLyricsStore((s) => s.close);
  const tab = useLyricsStore((s) => s.tab);
  const setTab = useLyricsStore((s) => s.setTab);
  const rightPanelOpen = useLyricsStore((s) => s.rightPanelOpen);
  const setRightPanelOpen = useLyricsStore((s) => s.setRightPanelOpen);
  const toggleRightPanel = useLyricsStore((s) => s.toggleRightPanel);
  const splitRatio = useLyricsStore((s) => s.splitRatio);
  const setSplitRatio = useLyricsStore((s) => s.setSplitRatio);
  const track = usePlayerStore((s) => s.currentTrack);
  const artworkColor = useArtworkColor(track?.artwork_url ?? null);
  const splitLayoutRef = useRef<HTMLDivElement>(null);
  const visualizerEnabled = useSettingsStore((s) => s.lyricsVisualizer);
  const videoBehind = useSettingsStore((s) => s.videoPlace) === 'background';
  const scheme = useScheme();
  const isMobile = useIsMobileLayout();
  const accentColor = useSettingsStore((s) => s.accentColor);
  const coverAccent = useSettingsStore((s) => s.coverAccent);
  const palette = useCoverPalette(coverAccent);
  const themeAccent = useThemesStore((s) => activeLook(s)?.accent ?? null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, close]);

  if (!open || !track) return null;

  const artwork500 = art(track.artwork_url, 't500x500');
  const splitPercent = splitRatio * 100;
  const darkAccent = themeAccent || (coverAccent && palette?.accent) || accentColor;

  return (
    <div
      data-ui="lyrics"
      data-scheme="dark"
      data-mobile={isMobile ? '1' : undefined}
      style={scheme === 'white' ? (getAccentCssVars(darkAccent) as React.CSSProperties) : undefined}
      className="fixed inset-0 z-[65] flex flex-col overflow-hidden animate-fade-in-up bg-[rgb(var(--paper))]"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.dataset.settled = '';
      }}
    >
      <LyricsBackdrop artworkSrc={artwork500} color={artworkColor} />
      {videoBehind && <PlayerVideo track={track} host="player-background" />}
      {visualizerEnabled && <LyricsVisualizer />}

      <LyricsHeader
        track={track}
        tab={tab}
        rightPanelOpen={rightPanelOpen}
        onSelectTab={(next) => {
          if (rightPanelOpen && tab === next) {
            setRightPanelOpen(false);
          } else {
            setTab(next);
            setRightPanelOpen(true);
          }
        }}
        onTogglePanel={toggleRightPanel}
        onClose={close}
      />

      {rightPanelOpen ? (
        <div
          ref={splitLayoutRef}
          data-ui="lyrics-split"
          className="relative z-10 grid flex-1 min-h-0 pt-16"
          style={{
            isolation: 'isolate',
            gridTemplateColumns: isMobile ? '1fr' : `${splitPercent}% ${100 - splitPercent}%`,
          }}
        >
          <div data-ui="lyrics-track-col" className="min-w-0 min-h-0">
            <TrackColumn track={track} />
          </div>

          {!isMobile && (
            <SplitDivider
              splitRatio={splitRatio}
              onChange={setSplitRatio}
              layoutRef={splitLayoutRef}
            />
          )}

          <div data-ui="lyrics-right-col" className="min-w-0 min-h-0 flex flex-col relative">
            {tab === 'comments' ? (
              <TimedCommentsRail trackUrn={track.urn} />
            ) : (
              <LyricsPane track={track} />
            )}
          </div>
        </div>
      ) : (
        <div
          data-ui="lyrics-focus"
          className="relative z-10 flex-1 flex items-center justify-center min-h-0 pt-16"
          style={{ isolation: 'isolate' }}
        >
          <TrackColumn track={track} maxArt="max-w-[min(400px,44vh)]" />
        </div>
      )}
    </div>
  );
});
