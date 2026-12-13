import React from 'react';
import { art } from '../../../lib/formatters';
import { pauseWhite14, playWhite14 } from '../../../lib/icons';
import { useArtistDisplay, useArtistLinkItems, useDisplayTitle } from '../../../lib/track-display';
import type { Track } from '../../../stores/player';
import { ArtistNameLinks } from '../ArtistNameLinks';
import { UploadKindDot } from '../UploadKindDot';
import { PlayingBars } from './PlayingBars';

interface Props {
  track: Track;
  now: boolean;
  playing: boolean;
  /**
   * Обложка — только арт: клик не всплывает в строку и не переключает
   * воспроизведение/паузу (случайные паузы от клика по обложке).
   */
  inert?: boolean;
}

const stopClick = (event: React.MouseEvent) => event.stopPropagation();

export const RowCover = React.memo(function RowCover({
  track,
  now,
  playing,
  inert = false,
}: Props) {
  const cover = art(track.artwork_url || track.user?.avatar_url, 't200x200');
  return (
    <span
      onClick={inert ? stopClick : undefined}
      className={`relative size-10 shrink-0 overflow-hidden rounded-[8px] bg-ink/[0.06] ${inert ? 'cursor-default' : ''}`}
    >
      {cover && (
        <img
          data-ui="artwork"
          src={cover}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      )}
      {now ? (
        <span
          data-scheme="dark"
          className="absolute inset-0 flex items-center justify-center bg-shade-45"
        >
          <span className="group-hover:hidden">
            <PlayingBars live={playing} />
          </span>
          <span className="hidden text-white group-hover:flex">
            {playing ? pauseWhite14 : playWhite14}
          </span>
        </span>
      ) : (
        <span
          data-scheme="dark"
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100"
        >
          {playWhite14}
        </span>
      )}
    </span>
  );
});

export const RowText = React.memo(function RowText({ track, now }: { track: Track; now: boolean }) {
  const title = useDisplayTitle(track);
  const artist = useArtistDisplay(track);
  const links = useArtistLinkItems(track);
  return (
    <span className="min-w-0 flex-1">
      <span
        className={`block truncate text-[length:var(--text-body)] font-semibold leading-tight ${now ? 'text-accent' : 'text-ink-90'}`}
      >
        {title}
      </span>
      <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[11.5px] font-medium leading-tight text-ink-55">
        <UploadKindDot kind={artist.uploadKind} />
        <span className="truncate">
          <ArtistNameLinks items={links} linkClassName="cursor-pointer transition-colors" />
        </span>
      </span>
    </span>
  );
});
