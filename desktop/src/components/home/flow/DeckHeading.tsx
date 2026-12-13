import { useArtistLinkItems } from '../../../lib/track-display';
import type { Track } from '../../../stores/player';
import { ArtistNameLinks } from '../../music/ArtistNameLinks';
import { Marquee } from '../../ui/Marquee';

export const STATUS_CLASS = 'text-[length:var(--text-caption)] font-semibold tracking-[0.09em] text-ink-40';
export const HEADING_CLASS =
  'deck-heading w-full text-[clamp(26px,2.5vw,34px)] font-semibold leading-[1.16] tracking-[-0.04em] text-ink';

export function DeckHeading({ track }: { track: Track }) {
  const artists = useArtistLinkItems(track);
  return (
    <header className="mb-[clamp(4px,0.8vh,10px)] flex w-full max-w-[690px] min-w-0 flex-col items-center text-center">
      <h1 data-ui="deck-artist" className={HEADING_CLASS}>
        <Marquee label={artists.map((item) => item.name).join(', ')} className="py-[0.08em]">
          <ArtistNameLinks
            items={artists}
            linkClassName="cursor-pointer transition-colors hover:text-ink-75"
          />
        </Marquee>
      </h1>
    </header>
  );
}
