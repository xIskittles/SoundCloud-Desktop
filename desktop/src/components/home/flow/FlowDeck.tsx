import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOutletContext } from 'react-router-dom';
import { usePlayerStore } from '../../../stores/player';
import { useLayoutMenu } from '../../layout/LayoutMenu';
import type { PlayerContext } from '../../layout/player/PlayerButtons';
import { ZoneBoard } from '../../layout/player/zone-board';
import { DeckAside } from './DeckAside';
import { DeckControls } from './DeckControls';
import { DeckCover } from './DeckCover';
import { DeckHeading } from './DeckHeading';
import { DeckIdle } from './DeckIdle';
import { LyricInline, LyricNext } from './DeckLyrics';
import { DeckTitle } from './DeckTitle';
import type { WaveFeed } from './wave/stations';
import { WavePane } from './wave/WavePane';

const NO_QUEUE: PlayerContext = { onQueueToggle: () => {}, queueOpen: false };
// Минимальная ширина самой секции soundwave (с учётом раскрытого сайдбара и паддингов),
// при которой помещаются 3 колонки (Волна + Плеер + Далее) без зажима плеера.
const THREE_COL_MIN_WIDTH = 1040;

interface Props {
  feed: WaveFeed;
  canPlay: boolean;
  onPlayWave: () => void;
  spinning: boolean;
  onRefresh: () => void;
}

export function FlowDeck({ feed, canPlay, onPlayWave, spinning, onRefresh }: Props) {
  const { t } = useTranslation();
  const ctx = useOutletContext<PlayerContext | undefined>() ?? NO_QUEUE;
  const track = usePlayerStore((s) => s.currentTrack);
  const menu = useLayoutMenu('deck');
  const queueBesideActive = Boolean(ctx.queueOpen && (ctx.queueBeside ?? true));

  const sectionRef = useRef<HTMLElement | null>(null);
  const [sectionWidth, setSectionWidth] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth - 140,
  );
  const [viewportWideForQueue, setViewportWideForQueue] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1500px)').matches,
  );

  useLayoutEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const measure = () => setSectionWidth(Math.round(el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const mq = window.matchMedia('(min-width: 1500px)');
    const apply = () => setViewportWideForQueue(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Трёхколоночный режим активен только когда секции хватает реальной ширины
  // (с учётом открытого сайдбара) и очередь не сжимает страницу на <1500px.
  const threeCol =
    sectionWidth >= THREE_COL_MIN_WIDTH && (!queueBesideActive || viewportWideForQueue);

  return (
    <section
      ref={sectionRef}
      data-ui="soundwave"
      data-layout={threeCol ? 'wide' : 'stacked'}
      data-queue-open={queueBesideActive ? '1' : undefined}
      className="@container relative isolate flex min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      {/* Сетка деки: data-layout="wide" — три колонки (волна / дека / «Далее»),
          data-layout="stacked" — вертикальный стек (дека сверху, волна + настройки под ней). */}
      <div className="deck-grid relative z-[1] grid min-h-0 w-full min-w-0 flex-1 items-start gap-y-[var(--space-4)]">
        {/* Левая колонка: единая «Волна» (настройки открываются из шапки). */}
        <div
          data-part="wave"
          className="flex w-full min-w-0 flex-col gap-3"
        >
          <WavePane feed={feed} current={track} spinning={spinning} onRefresh={onRefresh} />
        </div>
        <div data-part="deck" className="flex min-w-0 flex-col items-center">
          {track ? (
            <div className="flex w-full max-w-[560px] min-w-0 flex-col items-center gap-[var(--space-3)]">
              <DeckHeading track={track} />
              <DeckCover track={track} title={track.title} />
              <div className="flex w-full min-w-0 flex-col items-center">
                <ZoneBoard surface="deck">
                  <DeckTitle
                    track={track}
                    fallback={t('flowRedesign.idleTitle')}
                    ctx={ctx}
                    onContextMenu={menu.onContextMenu}
                    threeCol={threeCol}
                  />
                  <DeckControls ctx={ctx} onContextMenu={menu.onContextMenu} threeCol={threeCol} />
                </ZoneBoard>
                {menu.menu}
                <LyricInline track={track} stacked={!threeCol} />
              </div>
            </div>
          ) : (
            <DeckIdle tracks={feed.tracks} canPlay={canPlay} onPlay={onPlayWave} />
          )}
        </div>
        {threeCol && (
          <aside
            data-part="aside"
            className="deck-aside flex w-full min-w-0 flex-col gap-3"
          >
            <DeckAside feed={feed} idle={!track} onOpenQueue={ctx.onQueueToggle} wide={threeCol} />
            {track && <LyricNext track={track} />}
          </aside>
        )}
      </div>
    </section>
  );
}
