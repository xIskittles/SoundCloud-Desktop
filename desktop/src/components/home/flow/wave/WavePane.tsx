import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, SlidersHorizontal } from '../../../../lib/icons';
import type { Track } from '../../../../stores/player';
import { useSettingsStore } from '../../../../stores/settings';
import { WaveSettings } from '../WaveSettings';
import { StationList } from './StationList';
import { useStations, type WaveFeed } from './stations';
import { useStationTabs } from './useStationTabs';
import { WaveTabs } from './WaveTabs';

export function WavePane({
  feed,
  spinning = false,
  onRefresh,
}: {
  feed: WaveFeed;
  current?: Track | null;
  spinning?: boolean;
  onRefresh?: () => void;
}) {
  const { t } = useTranslation();
  const panelId = useId();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { ids, active } = useStations(feed);
  const { wave, stations } = useStationTabs(
    ids,
    useSettingsStore((s) => s.setHomeStation),
  );
  const sectionRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // t185: переключение вкладки не должно прокручивать панель — иначе шапка
  // «Волна · …» подрезается сверху. Сбрасываем scrollTop у самой панели;
  // скроллится только внутренний список станций.
  useEffect(() => {
    // t197: смена станции не должна прокручивать страницу — фиксируем
    // scrollTop контейнера main и возвращаем его после перерисовки списка.
    const scroller = sectionRef.current?.closest<HTMLElement>('[data-ui="main"]') ?? null;
    const scrollRestore = scroller?.scrollTop ?? 0;
    const raf = requestAnimationFrame(() => {
      if (sectionRef.current) sectionRef.current.scrollTop = 0;
      if (panelRef.current) panelRef.current.scrollTop = 0;
      if (scroller && scroller.scrollTop !== scrollRestore) scroller.scrollTop = scrollRestore;
    });
    const timer = window.setTimeout(() => {
      if (scroller && scroller.scrollTop !== scrollRestore) scroller.scrollTop = scrollRestore;
    }, 50);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [active]);

  return (
    <section
      ref={sectionRef}
      data-ui="wave-pane"
      aria-label={t('flowRedesign.waveTitle')}
      className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-3 overflow-visible"
    >
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <WaveTabs heads={[wave]} stations={stations} value={active} panelId={panelId} />
        </div>
        {onRefresh && (
          <div className="flex shrink-0 items-center gap-1">
            {settingsOpen && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={spinning}
                title={t('soundwave.refresh')}
                aria-label={t('soundwave.refresh')}
                className="flex size-7 cursor-pointer items-center justify-center rounded-full text-ink-45 transition-colors hover:bg-ink/[0.08] hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RefreshCw size={12} className={spinning ? 'animate-spin' : ''} aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-expanded={settingsOpen}
              title={t('flowRedesign.waveSettings')}
              aria-label={t('flowRedesign.waveSettings')}
              className={`flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                settingsOpen
                  ? 'bg-ink/[0.12] text-ink'
                  : 'text-ink-45 hover:bg-ink/[0.08] hover:text-ink'
              }`}
            >
              <SlidersHorizontal size={13} aria-hidden />
            </button>
          </div>
        )}
      </div>
      {settingsOpen && onRefresh && (
        <WaveSettings spinning={spinning} onRefresh={onRefresh} embedded />
      )}
      <div
        ref={panelRef}
        id={panelId}
        data-ui="wave-panel"
        role={stations.length > 0 ? 'tabpanel' : undefined}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <StationList key={active} station={active} feed={feed} />
      </div>
    </section>
  );
}
