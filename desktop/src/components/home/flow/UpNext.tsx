import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from '../../../lib/icons';
import type { Track } from '../../../stores/player';
import { usePlayerStore } from '../../../stores/player';
import { TrackRow } from './TrackRow';

const QUEUE_PREVIEW = 30;
const NARROW_ROWS = 5;
// Р РЋР С—Р С‘РЎРѓР С•Р С” Р Р…Р Вµ Р С•Р В±РЎР‚РЎвЂ№Р Р†Р В°Р ВµРЎвЂљРЎРѓРЎРЏ РЎР‚Р С•Р Р†Р Р…Р С•Р в„– Р В»Р С‘Р Р…Р С‘Р ВµР в„–: Р Р…Р С‘Р В¶Р Р…РЎРЏРЎРЏ РЎРѓРЎвЂљРЎР‚Р С•Р С”Р В° РЎС“РЎвЂ¦Р С•Р Т‘Р С‘РЎвЂљ Р Р† Р С—РЎР‚Р С•Р В·РЎР‚Р В°РЎвЂЎР Р…Р С•РЎРѓРЎвЂљРЎРЉ.
// Хвост списка мягко уходит в прозрачность; верхний фейд — только когда список прокручен
const LIST_TAIL = 'pb-5 [mask-image:linear-gradient(#000_calc(100%-28px),transparent)]';
const LIST_TAIL_TOP =
  'pb-5 [mask-image:linear-gradient(to_bottom,transparent_0,#000_22px,#000_calc(100%-28px),transparent_100%)]';

export interface QueueEntry {
  track: Track;
  start: () => void;
}

export function useUpcoming(): QueueEntry[] {
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.queueIndex);
  const playFromQueue = usePlayerStore((s) => s.playFromQueue);
  const first = Math.max(0, index + 1);
  return queue
    .slice(first, first + QUEUE_PREVIEW)
    .map((track, i) => ({ track, start: () => playFromQueue(first + i) }));
}

interface Props {
  id?: string;
  entries: QueueEntry[];
  narrow: boolean;
  /** Р С™Р Р…Р С•Р С—Р С”Р В°-РЎРѓРЎвЂљРЎР‚Р ВµР В»Р С”Р В° РЎС“ Р’В«Р вЂќР В°Р В»Р ВµР ВµР’В» Р С•РЎвЂљР С”РЎР‚РЎвЂ№Р Р†Р В°Р ВµРЎвЂљ Р С—Р В°Р Р…Р ВµР В»РЎРЉ Р С•РЎвЂЎР ВµРЎР‚Р ВµР Т‘Р С‘. */
  onOpen?: () => void;
}

export function UpNext({ id, entries, narrow, onOpen }: Props) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const [scrolled, setScrolled] = useState(false);
  return (
    <section
      id={id}
      data-ui="up-next"
      aria-label={t('flowRedesign.upNext')}
      className={`w-full min-w-0 min-h-0 flex-1 flex-col gap-4 ${narrow ? 'flex' : 'flex'}`}
    >
      <div className="flex items-center justify-between gap-2 shrink-0">
        <h2 className="min-w-0 text-[length:var(--text-body-l)] font-semibold tracking-[-0.02em] text-ink">
          {t('flowRedesign.upNext')}
        </h2>
        {onOpen && (
          <button
            type="button"
            onClick={onOpen}
            title={t('player.queue')}
            aria-label={t('player.queue')}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-60 outline-none transition-colors duration-[var(--duration-fast)] hover:bg-[var(--state-hover)] hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
          >
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      <ul
        ref={listRef}
        onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 2)}
        className={`flex min-h-0 flex-1 snap-y snap-proximity flex-col gap-[9px] overflow-y-auto overscroll-contain scrollbar-hide ${
          entries.length > NARROW_ROWS ? (scrolled ? LIST_TAIL_TOP : LIST_TAIL) : ''
        }`}
      >
        {entries.map((entry) => (
          <li key={entry.track.urn} data-ui="up-next-row" className="snap-start">
            <TrackRow track={entry.track} onPlay={entry.start} framed />
          </li>
        ))}
        {entries.length === 0 && (
          <li className="px-1 py-4 text-[12.5px] text-ink-40">{t('flowRedesign.emptyQueue')}</li>
        )}
      </ul>
    </section>
  );
}
