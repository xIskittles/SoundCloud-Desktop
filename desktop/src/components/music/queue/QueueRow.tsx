import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { dur } from '../../../lib/formatters';
import { GripVertical, X } from '../../../lib/icons';
import { useTrackContextMenu } from '../../../lib/useTrackContextMenu';
import { type Track, usePlayerStore } from '../../../stores/player';
import { LikeButton } from '../LikeButton';
import type { RowTone } from './queue-items';
import { RowCover, RowText } from './RowBody';

export function playQueueIndex(index: number) {
  const player = usePlayerStore.getState();
  if (index === player.queueIndex && player.currentTrack) player.togglePlay();
  else player.playFromQueue(index);
}

const TONE: Record<RowTone, string> = {
  next: '',
  played: 'opacity-55 hover:opacity-100 focus-visible:opacity-100',
  now: '',
};

interface Props {
  track: Track;
  id: string;
  index: number;
  at: number;
  tone: RowTone;
  playing: boolean;
}

export const QueueRow = React.memo(function QueueRow({
  track,
  id,
  index,
  at,
  tone,
  playing,
}: Props) {
  const { t } = useTranslation();
  const onContextMenu = useTrackContextMenu(track, index);
  const [hovered, setHovered] = React.useState(false);
  const sortable = tone === 'next';
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: !sortable,
  });

  return (
    <div
      ref={setNodeRef}
      data-ui="queue-item"
      data-tone={tone}
      data-q-at={at}
      tabIndex={0}
      aria-current={tone === 'now' || undefined}
      onClick={() => playQueueIndex(index)}
      onContextMenu={onContextMenu}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group relative flex h-12 cursor-pointer select-none items-center gap-[var(--space-2)] rounded-lg pr-[var(--space-1)] transition-[background-color,opacity] duration-[var(--duration-fast)] hover:bg-[var(--state-hover)] active:bg-[var(--state-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        isDragging
          ? 'bg-ink/[0.04] outline-1 outline-dashed outline-ink/20 [&>*]:invisible'
          : TONE[tone]
      }`}
    >
      {/* Playing — акцентный маркер в жёлобе панели, не заливка строки (DESIGN §9.2). */}
      {tone === 'now' && (
        <span
          aria-hidden
          className="pointer-events-none absolute -left-2 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-accent"
        />
      )}
      <span
        {...(sortable ? { ...attributes, ...listeners } : {})}
        aria-label={sortable ? t('reorder.grip') : undefined}
        onClick={(event) => event.stopPropagation()}
        className={`flex h-full w-4 shrink-0 touch-none items-center justify-center text-ink-40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 ${
          sortable ? 'cursor-grab hover:text-ink-70 active:cursor-grabbing' : ''
        }`}
      >
        {sortable && <GripVertical size={14} />}
      </span>
      <RowCover track={track} now={tone === 'now'} playing={playing} />
      <RowText track={track} now={tone === 'now'} />
      <span className="relative h-7 w-16 shrink-0">
        <span className="absolute inset-0 flex items-center justify-end pr-2 text-[length:var(--text-caption)] font-medium tabular-nums text-ink-40 transition-opacity group-focus-within:opacity-0 group-hover:opacity-0">
          {dur(track.duration)}
        </span>
        <span className="absolute inset-0 flex items-center justify-end opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          {hovered && (
            <>
              <LikeButton track={track} />
              {tone !== 'now' && (
                <button
                  type="button"
                  data-ui="queue-remove"
                  aria-label={t('queue.remove')}
                  title={t('queue.remove')}
                  onClick={(event) => {
                    event.stopPropagation();
                    usePlayerStore.getState().removeFromQueue(index);
                  }}
                  className="flex size-8 cursor-pointer items-center justify-center rounded-[8px] text-ink-40 transition-colors hover:bg-[var(--state-hover)] hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </>
          )}
        </span>
      </span>
    </div>
  );
});

export function QueueRowLifted({ track }: { track: Track }) {
  return (
    <div className="queue-lifted flex h-12 cursor-grabbing items-center gap-[var(--space-2)] rounded-lg pr-4 rotate-[1.2deg]">
      <span className="flex w-4 shrink-0 justify-center text-ink-60">
        <GripVertical size={14} />
      </span>
      <RowCover track={track} now={false} playing={false} />
      <RowText track={track} now={false} />
    </div>
  );
}
