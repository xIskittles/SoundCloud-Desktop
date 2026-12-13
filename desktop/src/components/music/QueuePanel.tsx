import React, { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { type CoverPalette, tintFromRgb, useCoverPalette } from '../../lib/cover-palette';
import { QUEUE_DOCK_WIDTH } from '../../lib/queue-dock';
import { usePlayerStore } from '../../stores/player';
import { QueueEmpty } from './queue/QueueEmpty';
import { QueueHeader } from './queue/QueueHeader';
import { QueueHero } from './queue/QueueHero';
import { QueueList } from './queue/QueueList';
import { useHeroGone } from './queue/use-hero-gone';

const EXIT_MS = 460;

type Phase = 'closed' | 'open';

function paletteStyle(palette: CoverPalette | null): CSSProperties {
  if (!palette)
    return { '--q-c1': 'var(--color-accent)', '--q-c2': 'var(--color-accent)' } as CSSProperties;
  const one = tintFromRgb(palette.primary).join(' ');
  const two = tintFromRgb(palette.secondary).join(' ');
  return { '--q-c1': `rgb(${one})`, '--q-c2': `rgb(${two})` } as CSSProperties;
}

interface Place {
  beside: boolean;
  right: number;
  abovePlayer: boolean;
  onClose: () => void;
}

function QueueFrame({
  phase,
  beside,
  right,
  abovePlayer,
  onClose,
}: Place & {
  phase: Phase;
}) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [playedOpen, setPlayedOpen] = useState(false);
  const empty = usePlayerStore((s) => s.queue.length === 0 && !s.currentTrack);
  const palette = useCoverPalette(true);
  const { gone, sentinelRef } = useHeroGone(scrollRef);
  // На Главной шапка очереди дублирует деку — не рендерим её вовсе (раньше её
  // прятал только пользовательский CSS, но обложка всё равно грузилась).
  const onHome = useLocation().pathname === '/home';

  useEffect(() => {
    if (phase === 'open' && !beside) panelRef.current?.focus({ preventScroll: true });
  }, [phase, beside]);

  const toTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <>
      {!beside && (
        <div
          className="queue-scrim fixed"
          data-state={phase}
          style={{ '--queue-right': `${right}px` } as CSSProperties}
          onClick={onClose}
        />
      )}
      <div
        ref={panelRef}
        role={beside ? 'complementary' : 'dialog'}
        aria-label={t('player.queue')}
        tabIndex={-1}
        data-ui="queue"
        data-state={phase}
        data-beside={beside || undefined}
        style={
          {
            ...paletteStyle(palette),
            '--queue-right': `${right}px`,
            width: beside ? QUEUE_DOCK_WIDTH : undefined,
          } as CSSProperties
        }
        className="queue-panel fixed flex flex-col overflow-hidden outline-none"
      >
        <div className="queue-bg absolute inset-0" />
        <div
          data-empty={empty}
          className="queue-wash pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative flex min-h-0 flex-1 flex-col" style={{ isolation: 'isolate' }}>
          <QueueHeader compact={gone && !empty} onClose={onClose} onTop={toTop} />
          <div className="relative min-h-0 flex-1">
            <div
              ref={scrollRef}
              data-scroll-root
              className="h-full overflow-x-hidden overflow-y-auto overscroll-contain"
            >
              {empty ? (
                <QueueEmpty />
              ) : (
                <div>
                  {onHome ? (
                    <div ref={sentinelRef} className="h-px" aria-hidden />
                  ) : (
                    <QueueHero sentinelRef={sentinelRef} />
                  )}
                  <div
                    className="px-3 pb-3"
                    style={{
                      paddingBottom: abovePlayer ? 'calc(var(--dock-height, 104px) + 12px)' : undefined,
                    }}
                  >
                    <QueueList
                      playedOpen={playedOpen}
                      onPlayedToggle={() => setPlayedOpen((v) => !v)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export const QueuePanel = React.memo(({ open, ...place }: Place & { open: boolean }) => {
  const [mounted, setMounted] = useState(open);
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed');

  useEffect(() => {
    if (open) {
      setMounted(true);
      let cancelled = false;
      const activate = () => {
        if (!cancelled) setPhase('open');
      };
      const raf = requestAnimationFrame(activate);
      // Fallback timer guarantees phase reaches 'open' even if rAF is throttled/skipped
      const fallback = setTimeout(activate, 24);
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf);
        clearTimeout(fallback);
      };
    }
    setPhase('closed');
    const timer = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;
  return <QueueFrame phase={phase} {...place} />;
});
