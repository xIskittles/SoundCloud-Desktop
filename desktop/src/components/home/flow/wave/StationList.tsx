import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StationId } from '../../../../lib/layout';
import { ClusterFeedbackProvider } from '../../../../lib/recsFeedback';
import { useTrackContextMenu } from '../../../../lib/useTrackContextMenu';
import { TrackRow } from '../TrackRow';
import { stationRows, type WaveFeed } from './stations';

const ROWS = [0, 1, 2, 3, 4];
const BOX = 'flex h-[362px] flex-col gap-2';
const EDGE_SLACK = 2;

function WaveRow({ row, framed }: { row: ReturnType<typeof stationRows>[number]; framed?: boolean }) {
  // t255: правый клик по строке — меню ТРЕКА, а не layout-меню панели.
  const onRowMenu = useTrackContextMenu(row.track);
  return (
    <li
      data-ui="wave-row"
      className="snap-start"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onRowMenu(event);
      }}
    >
      <TrackRow track={row.track} artist={row.artist} onPlay={row.start} framed={framed} />
    </li>
  );
}

function Placeholder() {
  return (
    <div aria-busy className={BOX}>
      {ROWS.map((row) => (
        <span key={row} className="h-[66px] shrink-0 rounded-[13px] bg-ink/[0.03]" />
      ))}
    </div>
  );
}

function Trouble({ feed }: { feed: WaveFeed }) {
  const { t } = useTranslation();
  return (
    <div
      data-ui="wave-trouble"
      className={`${BOX} items-start px-1 py-4 text-[12.5px] text-ink-45`}
    >
      <p className="text-[13.5px] font-semibold text-ink-80">
        {t(`soundwave.${feed.trouble}Title`)}
      </p>
      <p>{t(`soundwave.${feed.trouble}Desc`)}</p>
      {feed.trouble === 'error' && (
        <button
          type="button"
          onClick={feed.onRetry}
          className="mt-1 cursor-pointer font-semibold text-accent transition-[filter] hover:brightness-110"
        >
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

interface Props {
  station: StationId;
  feed: WaveFeed;
  framed?: boolean;
}

function List({
  station,
  rows,
  framed,
}: {
  station: StationId;
  rows: ReturnType<typeof stationRows>;
  framed?: boolean;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [{ canUp, canDown }, setEdges] = useState({ canUp: false, canDown: false });

  const updateEdges = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const nextUp = el.scrollTop > EDGE_SLACK;
    const nextDown = el.scrollTop + el.clientHeight < el.scrollHeight - EDGE_SLACK;
    setEdges((prev) =>
      prev.canUp === nextUp && prev.canDown === nextDown
        ? prev
        : { canUp: nextUp, canDown: nextDown },
    );
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;

    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateEdges();
      });
    };

    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    const mutation = new MutationObserver(schedule);
    mutation.observe(el, { childList: true });
    el.addEventListener('scroll', schedule, { passive: true });
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      el.removeEventListener('scroll', schedule);
    };
  }, [updateEdges]);

  const mask =
    canUp || canDown
      ? `linear-gradient(to bottom, ${canUp ? 'transparent 0, #000 22px' : '#000 0'}, ${canDown ? '#000 calc(100% - 28px), transparent 100%' : '#000 100%'})`
      : undefined;

  return (
    <ul
      key={station}
      ref={listRef}
      className="flex min-h-0 flex-1 flex-col gap-2 snap-y snap-proximity overflow-y-auto overscroll-contain pb-5 scrollbar-hide"
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
    >
      {rows.map((row) => (
        <WaveRow key={row.track.urn} row={row} framed={framed} />
      ))}
    </ul>
  );
}

export function StationList({ station, feed, framed }: Props) {
  const rows = useMemo(() => stationRows(station, feed), [station, feed]);
  const feedback = useMemo(() => ({ clusterId: station }), [station]);

  if (rows.length === 0) {
    return feed.trouble ? <Trouble feed={feed} /> : <Placeholder />;
  }

  return (
    <ClusterFeedbackProvider value={feedback}>
      <List key={station} station={station} rows={rows} framed={framed} />
    </ClusterFeedbackProvider>
  );
}
