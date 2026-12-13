import type { MouseEventHandler } from 'react';
import { Link } from 'react-router-dom';
import { isLocalUrn } from '../../../lib/local-library';
import { useDisplayTitle } from '../../../lib/track-display';
import type { Track } from '../../../stores/player';
import { type PlayerContext, Zone } from '../../layout/player/PlayerButtons';
import { Marquee } from '../../ui/Marquee';

const TITLE_LINK =
  'block max-w-full cursor-pointer text-inherit no-underline outline-none transition-colors hover:text-accent focus-visible:underline focus-visible:decoration-accent focus-visible:decoration-2 focus-visible:underline-offset-[6px]';

export function DeckTitle({
  // t201: очередь в деке нужна только в компактном режиме (Волна уходит под плеер).
  // В широком режиме зона title содержит только скрепку/«…»/эквалайзер.
  track,
  fallback,
  ctx,
  onContextMenu,
  threeCol = true,
}: {
  track: Track;
  fallback: string;
  ctx: PlayerContext;
  onContextMenu: MouseEventHandler;
  threeCol?: boolean;
}) {
  const title = useDisplayTitle(track).trim() || fallback;
  const local = isLocalUrn(track.urn);
  return (
    <div className="deck-title mt-[clamp(4px,0.8vh,8px)] flex w-full max-w-[690px] flex-col items-center gap-1.5 px-2.5">
      <h2
        data-ui="deck-title"
        className="w-full max-w-full min-w-0 text-center text-[length:var(--text-title-s)] font-medium leading-[1.3] tracking-[-0.02em] text-ink-55"
      >
        {/* Название ведёт на страницу трека; локальный файл — в локальную библиотеку. */}
        <Link
          to={local ? '/offline' : `/track/${encodeURIComponent(track.urn)}`}
          state={local ? { section: 'local' } : undefined}
          className={TITLE_LINK}
        >
          <Marquee label={title}>{title}</Marquee>
        </Link>
      </h2>
      {/* Кнопки — под названием, в один ряд по центру (порядок задаёт раскладка) */}
      <Zone
        zone="title"
        ctx={ctx}
        onContextMenu={onContextMenu}
        className="flex shrink-0 flex-nowrap items-center justify-center gap-1.5"
        hide={threeCol ? ['queue'] : undefined}
      />
    </div>
  );
}
