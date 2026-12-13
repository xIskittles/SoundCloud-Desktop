import {
  type CSSProperties,
  type MouseEventHandler,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { usePlacement } from '../../../lib/use-layout';
import {
  HiddenPopovers,
  type PlayerContext,
  TransportButtons,
  Zone,
} from '../../layout/player/PlayerButtons';
import { DeckSeek, DeckTimeNow, DeckTimeTotal } from './DeckSeek';

const TRAY_GROUP = 'flex flex-wrap items-center justify-center gap-2.5';

const SEEK_MIN = 110;
const GAP = 8;
const FLANK_SIZES = [32, 28, 26];
const FLANK_MAX_ITEMS = 4;
const TRAY_SIZE = 28;
const NEAR_STEPS = [
  { size: 32, gap: 0 },
  { size: 28, gap: 8 },
  { size: 24, gap: 4 },
];
const PREV = 32;
const PLAY = 48;
const WIDE_ITEM = '[data-ui="player-quality"]';

interface Fit {
  tray: boolean;
  size: number;
  side: number;
  near: number;
  nearGap: number;
}

interface GroupSize {
  items: number;
  units: number;
}

function groupSize(group: Element | null): GroupSize {
  let items = 0;
  let units = 0;
  for (const slot of group?.children ?? []) {
    const button = slot.firstElementChild;
    if (!button) continue;
    if (button.matches(WIDE_ITEM)) {
      items += 1;
      units += 2;
    } else if (getComputedStyle(button).display !== 'none') {
      items += 1;
      units += 1;
    }
  }
  return { items, units };
}

function span(group: GroupSize, size: number, gap: number) {
  return group.units * size + Math.max(0, group.items - 1) * gap;
}

function sideFit(width: number, left: GroupSize, right: GroupSize) {
  if (Math.max(left.items, right.items) > FLANK_MAX_ITEMS && width < 260) {
    return { tray: true, size: TRAY_SIZE, side: 0 };
  }
  for (const size of FLANK_SIZES) {
    const side = Math.max(span(left, size, GAP), span(right, size, GAP));
    if (2 * side + SEEK_MIN + 2 * GAP <= width) return { tray: false, size, side };
  }
  const minSize = FLANK_SIZES[FLANK_SIZES.length - 1];
  const minSide = Math.max(span(left, minSize, GAP), span(right, minSize, GAP));
  return { tray: false, size: minSize, side: minSide };
}

function nearFit(width: number, between: number, before: GroupSize, after: GroupSize) {
  const last = NEAR_STEPS[NEAR_STEPS.length - 1];
  for (const step of NEAR_STEPS) {
    const gap = step.gap || between;
    const side = (group: GroupSize) =>
      group.items === 0 ? PREV : span(group, step.size, gap) + between + PREV;
    if (2 * Math.max(side(before), side(after)) + PLAY + 2 * between <= width) {
      return { near: step.size, nearGap: gap };
    }
  }
  return { near: last.size, nearGap: last.gap };
}

function sameFit(a: Fit, b: Fit) {
  return (
    a.tray === b.tray &&
    a.size === b.size &&
    a.side === b.side &&
    a.near === b.near &&
    a.nearGap === b.nearGap
  );
}

function useDeckFit(threeCol = true) {
  const ref = useRef<HTMLDivElement>(null);
  const layout = usePlacement('deck');
  const [width, setWidth] = useState(0);
  const [fit, setFit] = useState<Fit>({
    tray: false,
    size: FLANK_SIZES[0],
    side: 0,
    near: 40,
    nearGap: 20,
  });

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => setWidth(Math.round(root.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || width === 0 || layout.length === 0) return;
    const zone = (name: string) => groupSize(root.querySelector(`[data-zone="${name}"]`));
    const transport = root.querySelector('[data-ui="player-transport"]');
    const between = transport ? Number.parseFloat(getComputedStyle(transport).columnGap) || 0 : 0;
    const next = {
      ...sideFit(width, zone('left'), zone('right')),
      ...nearFit(width, between, zone('before'), zone('after')),
    };
    setFit((prev) => (sameFit(prev, next) ? prev : next));
  }, [width, layout, threeCol]);

  return { ref, fit };
}

export function DeckControls({
  ctx,
  onContextMenu,
  threeCol = true,
}: {
  ctx: PlayerContext;
  onContextMenu: MouseEventHandler;
  threeCol?: boolean;
}) {
  const { ref, fit } = useDeckFit(threeCol);
  const style = {
    '--deck-btn': `${fit.size}px`,
    '--deck-near': `${fit.near}px`,
    '--deck-near-gap': `${fit.nearGap}px`,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      data-ui="deck-controls"
      data-fit={fit.tray ? 'tray' : 'flank'}
      onContextMenu={onContextMenu}
      style={style}
      className="deck-round relative mt-[var(--space-5)] flex w-full max-w-[1080px] flex-col items-center gap-[clamp(6px,1vh,10px)]"
    >
      {fit.tray ? (
        <div className="w-full max-w-[360px] mx-auto">
          <DeckSeek />
        </div>
      ) : (
        <div data-ui="deck-pill" className="deck-pill deck-pill-line">
          <Zone zone="left" ctx={ctx} className="deck-pill-side" />
          <DeckTimeNow />
          <div className="deck-pill-seek">
            <DeckSeek withTime={false} />
          </div>
          <DeckTimeTotal />
          <Zone zone="right" ctx={ctx} className="deck-pill-side" />
        </div>
      )}
      <TransportButtons ctx={ctx} />
      {fit.tray && (
        <div
          data-ui="deck-tray"
          className="flex w-full flex-wrap items-center justify-center gap-x-3.5 gap-y-3"
        >
          <Zone zone="left" ctx={ctx} className={TRAY_GROUP} />
          <Zone zone="right" ctx={ctx} className={TRAY_GROUP} />
        </div>
      )}
      <HiddenPopovers surface="deck" ctx={ctx} />
    </div>
  );
}
