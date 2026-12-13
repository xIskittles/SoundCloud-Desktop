import React from 'react';
import {useTranslation} from 'react-i18next';
import {useNavigate} from 'react-router-dom';
import {useArtistDisplay, useArtistLinkItems, useDisplayTitle} from '../../lib/track-display';
import type {Track} from '../../stores/player';
import {ArtistNameLinks} from './ArtistNameLinks';
import {UploadKindDot} from './UploadKindDot';

interface TrackTitleArtistProps {
  track: Track;
  highlight?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/* Одна строка — одна мысль (DESIGN §9.5): название Body S/Label 600,
   артист Caption 500 вторичным тоном. Размеры — ступени шкалы, не arbitrary. */
const TITLE_CLS = {
  sm: 'text-[length:var(--text-body-s)] font-semibold',
  md: 'text-[length:var(--text-body)] font-semibold',
  lg: 'text-[length:var(--text-body-l)] font-semibold',
} as const;

const ARTIST_CLS = {
  sm: 'text-[11.5px]',
  md: 'text-[length:var(--text-label)]',
  lg: 'text-[13px]',
} as const;

const WantedSuffix = React.memo(function WantedSuffix() {
  const { t } = useTranslation();
  return (
    <span className="ml-1 text-[length:var(--text-micro)] text-ink-35">
      · {t('track.notFoundOnSc', 'not found on SoundCloud')}
    </span>
  );
});

export const TrackTitleArtist = React.memo(function TrackTitleArtist({
  track,
  highlight,
  size = 'md',
  className,
}: TrackTitleArtistProps) {
  const navigate = useNavigate();
  const artistDisplay = useArtistDisplay(track);
  const displayTitle = useDisplayTitle(track);
  const artistLinks = useArtistLinkItems(track);
  const isWanted = artistDisplay.availability !== 'indexed';

  return (
    <div className={`min-w-0 flex-1 ${className ?? ''}`}>
      <p
        data-ui="track-title"
        className={`${TITLE_CLS[size]} truncate transition-colors duration-[var(--duration-fast)] ${
          highlight
            ? 'text-accent'
            : isWanted
              ? 'text-ink-55'
              : 'text-ink-90 hover:text-ink cursor-pointer'
        }`}
        onClick={isWanted ? undefined : () => navigate(`/track/${encodeURIComponent(track.urn)}`)}
      >
        {displayTitle}
      </p>
      <p
        data-ui="artist-name"
        className={`${ARTIST_CLS[size]} mt-0.5 flex items-center gap-1 font-medium ${
          isWanted ? 'text-ink-30' : 'text-ink-55'
        } truncate transition-colors duration-[var(--duration-fast)]`}
      >
        <UploadKindDot kind={artistDisplay.uploadKind} />
        <span className="truncate">
          {isWanted ? (
            artistDisplay.primary
          ) : (
            <ArtistNameLinks
              items={artistLinks}
              linkClassName="cursor-pointer transition-colors hover:text-ink-75"
            />
          )}
        </span>
        {isWanted && <WantedSuffix />}
      </p>
    </div>
  );
});
