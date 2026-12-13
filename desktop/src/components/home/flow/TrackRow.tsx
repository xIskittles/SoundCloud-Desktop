import { art, dur } from '../../../lib/formatters';
import { pauseWhite12, playWhite12 } from '../../../lib/icons';
import {
  recordClusterFeedback,
  setUrnCluster,
  useClusterFeedback,
} from '../../../lib/recsFeedback';
import type { Track } from '../../../stores/player';
import { usePlayerStore } from '../../../stores/player';
import type { ClusterNeighborDto } from '../../music/cluster';
import { TrackRating } from '../../music/TrackRating';

interface Props {
  track: Track;
  onPlay: () => void;
  artist?: ClusterNeighborDto;
  framed?: boolean;
}

export function TrackRow({ track, onPlay, artist }: Props) {
  const current = usePlayerStore((s) => s.currentTrack?.urn === track.urn);
  const playing = usePlayerStore((s) => s.isPlaying && s.currentTrack?.urn === track.urn);
  const clusterId = useClusterFeedback();
  const cover = art(artist?.avatar_url || track.artwork_url || track.user?.avatar_url, 't200x200');
  const pick = () => {
    if (current) return usePlayerStore.getState().togglePlay();
    if (clusterId) {
      setUrnCluster(track.urn, clusterId);
      recordClusterFeedback(clusterId, 'click');
    }
    onPlay();
  };
  return (
    <button
      type="button"
      aria-current={current || undefined}
      onClick={pick}
      className={`group flex h-[52px] w-full cursor-pointer items-center gap-[var(--space-3)] rounded-xl px-[var(--space-2)] text-left outline-none transition-colors duration-[var(--duration-fast)] focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${
        current ? 'bg-accent/[0.08]' : 'hover:bg-[var(--state-hover)]'
      }`}
    >
      <span
        className={`relative size-10 shrink-0 overflow-hidden rounded-[8px] bg-ink/[0.06] ${
          artist ? 'rounded-full' : ''
        }`}
      >
        {cover && (
          <img
            src={cover}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-cover"
          />
        )}
        <span
          data-scheme="dark"
          className="absolute inset-0 flex items-center justify-center bg-black/50 text-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {playing ? pauseWhite12 : playWhite12}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[length:var(--text-body)] font-semibold leading-tight text-ink-90">
          {artist?.artist_name ?? track.title}
        </span>
        <span className="mt-0.5 block truncate text-[length:var(--text-label)] leading-tight text-ink-50">
          {artist ? track.title : track.user?.username}
        </span>
      </span>
      <TrackRating meta={track._scd_meta} videos={track.videos} />
      <span className="shrink-0 pr-0.5 font-mono text-[length:var(--text-label)] tabular-nums text-ink-35">
        {dur(track.duration)}
      </span>
    </button>
  );
}
