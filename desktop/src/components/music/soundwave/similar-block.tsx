import React, { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AudioLines,
  Compass,
  Disc3,
  Headphones,
  pauseWhite14,
  playWhite14,
} from '../../../lib/icons';
import { usePlayerStore } from '../../../stores/player';
import { useSettingsStore } from '../../../stores/settings';
import {
  ClusterEmptyState,
  type ClusterId,
  ClusterRow,
  ClusterSkeletonState,
  NeighborsRow,
  useClusterWave,
  waveQueue,
} from '../cluster';
import { useInfiniteWave } from './use-infinite-wave';
import { CollapseToggle } from '../../ui/CollapseToggle';

interface Props {
  trackUrn: string;
}

const CLUSTER_ORDER: ClusterId[] = [
  'wave',
  'same_artist',
  'same_vibe',
  'featured_with',
  'fans_also',
];

const CLUSTER_ICON: Partial<Record<ClusterId, React.ReactNode>> = {
  wave: <AudioLines size={14} />,
  same_artist: <Disc3 size={14} />,
  same_vibe: <AudioLines size={14} />,
  featured_with: <Compass size={14} />,
  fans_also: <Headphones size={14} />,
};

export const SoundWaveSimilarBlock = React.memo(function SoundWaveSimilarBlock({
  trackUrn,
}: Props) {
  const { t } = useTranslation();
  const [collapsedAll, setCollapsedAll] = useState(false);
  const [selectedId, setSelectedId] = useState<ClusterId | null>(null);
  const panelId = useId();
  const hideListened = useSettingsStore((s) => s.soundwaveHideListened);

  const { data, isLoading } = useClusterWave({
    queryKey: ['cluster-wave', 'similar', trackUrn, hideListened],
    url: trackUrn
      ? `/recommendations/similar/${encodeURIComponent(trackUrn)}?hide_listened=${hideListened ? '1' : '0'}`
      : null,
  });

  const currentUrn = usePlayerStore((s) => s.currentTrack?.urn);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const queueHead = usePlayerStore((s) => s.queue[0]?.urn);

  const clusters = useMemo(() => data?.clusters ?? [], [data]);

  const orderedClusters = useMemo(() => {
    const byId = new Map(clusters.map((c) => [c.id, c]));
    return CLUSTER_ORDER.map((id) => byId.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
  }, [clusters]);

  const waveCluster = useMemo(
    () => orderedClusters.find((c) => c.id === 'wave') ?? null,
    [orderedClusters],
  );
  const playQueue = useMemo(() => waveQueue(orderedClusters), [orderedClusters]);
  const onWave = !!currentUrn && queueHead === playQueue[0]?.urn;
  const isPlayingFromWave = isPlaying && onWave;

  useInfiniteWave({
    enabled: !!trackUrn,
    seedKind: 'track',
    seedId: trackUrn,
    initialTracks: waveCluster?.tracks ?? [],
    initialCursor: waveCluster?.cursor ?? null,
    hideListened,
  });

  const handlePlay = useCallback(() => {
    if (playQueue.length === 0) return;
    const { play, pause, resume } = usePlayerStore.getState();
    if (isPlayingFromWave) {
      pause();
      return;
    }
    if (onWave) {
      resume();
      return;
    }
    play(playQueue[0], playQueue);
  }, [playQueue, isPlayingFromWave, onWave]);

  const showEmpty = !isLoading && orderedClusters.length === 0;
  const canPlay = playQueue.length > 0;
  const activeCluster =
    orderedClusters.find((c) => c.id === selectedId) ?? orderedClusters[0] ?? null;

  return (
    <section className="panel select-none overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 pr-1 text-[13px] font-semibold tracking-tight text-ink">
            <AudioLines size={14} className="shrink-0 text-ink-50" />
            {t('soundwave.similar.title')}
          </span>
          {!isLoading &&
            orderedClusters.length > 1 &&
            orderedClusters.map((c) => {
              const active = activeCluster?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    if (collapsedAll) setCollapsedAll(false);
                  }}
                  className={`h-6 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-ink text-paper'
                      : 'text-ink-50 hover:bg-ink/[0.07] hover:text-ink'
                  }`}
                >
                  {t(`soundwave.similar.cluster.${c.id}`)}
                </button>
              );
            })}
        </div>

        <button
          type="button"
          onClick={handlePlay}
          disabled={!canPlay || isLoading}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-accent pl-1.5 pr-3 text-[11.5px] font-semibold text-accent-contrast transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-shade-15">
            {isPlayingFromWave ? pauseWhite14 : playWhite14}
          </span>
          <span className="whitespace-nowrap">
            {isPlayingFromWave ? t('track.pause') : t('soundwave.similar.playAll')}
          </span>
        </button>
        <CollapseToggle
          expanded={!collapsedAll}
          onToggle={() => setCollapsedAll((v) => !v)}
          controls={panelId}
          label={
            collapsedAll
              ? t('soundwave.similar.expandAll')
              : t('soundwave.similar.collapseAll')
          }
        />
      </div>

      {!collapsedAll && (
        <div id={panelId} className="px-3.5 pb-3 pt-1 transition-opacity duration-200">
          {isLoading ? (
            <ClusterSkeletonState rows={1} itemsPerRow={8} />
          ) : showEmpty || !activeCluster ? (
            <ClusterEmptyState
              title={t('soundwave.similar.empty')}
              description={t('soundwave.similar.emptyDesc')}
            />
          ) : activeCluster.id === 'featured_with' && activeCluster.neighbors ? (
            <NeighborsRow
              key={activeCluster.id}
              title={t(`soundwave.similar.cluster.${activeCluster.id}`)}
              description={t(`soundwave.similar.cluster.${activeCluster.id}Desc`)}
              icon={CLUSTER_ICON[activeCluster.id]}
              index={0}
              cluster={activeCluster}
              cardWidth={120}
              hideHeader
            />
          ) : (
            <ClusterRow
              key={activeCluster.id}
              clusterId={activeCluster.id}
              title={t(`soundwave.similar.cluster.${activeCluster.id}`)}
              description={t(`soundwave.similar.cluster.${activeCluster.id}Desc`)}
              icon={CLUSTER_ICON[activeCluster.id]}
              index={0}
              tracks={activeCluster.tracks}
              queue={activeCluster.tracks}
              cardWidth={104}
              hideHeader
            />
          )}
        </div>
      )}
    </section>
  );
});
