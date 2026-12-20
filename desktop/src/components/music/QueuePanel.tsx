import React, { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { type CoverPalette, tintFromRgb, useCoverPalette } from '../../lib/cover-palette';
import { useIsMobileLayout } from '../../lib/mobile-layout';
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
  const mobile = useIsMobileLayout();
  const effectiveBeside = mobile ? false : beside;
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
    if (phase === 'open' && !effectiveBeside) panelRef.current?.focus({ preventScroll: true });
  }, [phase, effectiveBeside]);

  const toTop = () => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <>
      {!effectiveBeside && (
        <div
          className="queue-scrim fixed"
          data-state={phase}
          data-mobile={mobile ? '1' : undefined}
          style={{ '--queue-right': `${mobile ? 0 : right}px` } as CSSProperties}
          onClick={onClose}
        />
      )}
      <div
        ref={panelRef}
        role={effectiveBeside ? 'complementary' : 'dialog'}
        aria-label={t('player.queue')}
        tabIndex={-1}
        data-ui="queue"
        data-state={phase}
        data-mobile={mobile ? '1' : undefined}
        data-beside={effectiveBeside || undefined}
        style={
          {
            ...paletteStyle(palette),
            '--queue-right': `${mobile ? 0 : right}px`,
            width: effectiveBeside ? QUEUE_DOCK_WIDTH : undefined,
          } as CSSProperties
        }
        className={`queue-panel fixed flex flex-col overflow-hidden outline-none ${
          mobile
            ? 'inset-x-0 bottom-0 top-auto h-[82dvh] max-h-[82dvh] rounded-t-[16px] rounded-b-none'
            : ''
        }`}
      >
        <div className="queue-bg absolute inset-0" />
        <div
          data-empty={empty}
          className="queue-wash pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />
        <div className="relative flex min-h-0 flex-1 flex-col" style={{ isolation: 'isolate' }}>
          {mobile && (
            <div className="flex justify-center pt-2" aria-hidden="true">
              <span className="h-1 w-9 rounded-full bg-ink/20" />
            </div>
          )}
          <QueueHeader compact={gone && !empty} onClose={onClose} onTop={toTop} />
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              data-scroll-root
              className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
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
                      paddingBottom: mobile
                        ? 'calc(16px + env(safe-area-inset-bottom, 0px))'
                        : abovePlayer
                          ? 'calc(var(--dock-height, 104px) + 12px)'
                          : undefined,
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
