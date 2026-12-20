import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { TRACK_COLUMN_DEFAULTS, useSettingsStore } from '../../../stores/settings';
import { TrackColumnsHeader } from './TrackColumnsHeader';

const MIN_TITLE = 220;
const MIN_TITLE_FOR_ACTIONS = 80;
const RATING_WIDTH = 18;

export interface RowShape {
  fixed: number;
  gap: number;
  actions: number;
  duration: number;
  tail: number;
  /** Горизонтальные поля строки: шапка колонок выравнивается по ним. */
  pad?: number;
}

export const THEMED_SHAPE: RowShape = { fixed: 184, gap: 16, actions: 136, duration: 48, tail: 0 };
export const THEMED_OWNER_SHAPE: RowShape = { ...THEMED_SHAPE, actions: 170 };
export const ALBUM_SHAPE: RowShape = { fixed: 176, gap: 16, actions: 134, duration: 48, tail: 0 };
/* LIBRARY: 32px обложка, 28px действия, duration 40px и gap 12 — ровно те же
   метрики, что у LibraryTrackRow (DESIGN §9.3). Иначе шапка колонок «плывёт»
   относительно строк на 4–20px. */
export const LIBRARY_SHAPE: RowShape = {
  fixed: 180,
  gap: 12,
  actions: 176,
  duration: 44,
  tail: 0,
  pad: 12,
};
export const LIBRARY_GRIP_SHAPE: RowShape = { ...LIBRARY_SHAPE, fixed: 212 };
export const SEQUENCE_SHAPE: RowShape = {
  fixed: 160,
  gap: 14,
  actions: 100,
  duration: 40,
  tail: 0,
};
export const SEQUENCE_REMOVE_SHAPE: RowShape = { ...SEQUENCE_SHAPE, tail: 42 };
export const SEQUENCE_SORTABLE_SHAPE: RowShape = { ...SEQUENCE_SHAPE, fixed: 180, tail: 42 };

export interface TrackColumnsLayout {
  plays: number;
  likes: number;
  actions: number;
}

const HIDDEN: TrackColumnsLayout = { plays: 0, likes: 0, actions: 0 };

const TrackColumnsContext = createContext<TrackColumnsLayout>(HIDDEN);

export const useTrackColumns = () => useContext(TrackColumnsContext);

export function useColumnWidth(id: keyof typeof TRACK_COLUMN_DEFAULTS): number {
  return useSettingsStore((s) => s.trackColumns[id] ?? TRACK_COLUMN_DEFAULTS[id]);
}

function fit(
  width: number,
  shape: RowShape,
  wanted: { plays: number; likes: number },
): TrackColumnsLayout {
  const { gap } = shape;
  const taken = shape.fixed + shape.actions + shape.duration + shape.tail + RATING_WIDTH + gap;
  if (width < taken + MIN_TITLE_FOR_ACTIONS) {
    return HIDDEN;
  }
  let free = width - taken - MIN_TITLE;
  const layout = { ...HIDDEN, actions: shape.actions };
  if (free >= wanted.plays + gap) {
    layout.plays = wanted.plays;
    free -= wanted.plays + gap;
  }
  if (layout.plays > 0 && free >= wanted.likes + gap) {
    layout.likes = wanted.likes;
  }
  return layout;
}

export function TrackColumns({
  shape,
  header = true,
  children,
}: {
  shape: RowShape;
  header?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const stored = useSettingsStore((s) => s.trackColumns);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = fit(width, shape, {
    plays: stored.plays ?? TRACK_COLUMN_DEFAULTS.plays,
    likes: stored.likes ?? TRACK_COLUMN_DEFAULTS.likes,
  });

  return (
    <TrackColumnsContext.Provider value={layout}>
      <div ref={ref}>
        {header && <TrackColumnsHeader layout={layout} shape={shape} />}
        {children}
      </div>
    </TrackColumnsContext.Provider>
  );
}
