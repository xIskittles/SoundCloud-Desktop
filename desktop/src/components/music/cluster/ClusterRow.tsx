import React, { useMemo } from 'react';
import { ClusterFeedbackProvider } from '../../../lib/recsFeedback';
import type { Track } from '../../../stores/player';
import { HorizontalScroll } from '../../ui/HorizontalScroll';
import { TrackCard } from '../TrackCard';
import { ClusterHeader } from './ClusterHeader';
import type { ClusterId } from './types';
import { useClusterCollapse } from './useClusterCollapse';

interface Props {
  title: string;
  description: string;
  icon: React.ReactNode;
  index: number;
  tracks: Track[];
  queue: Track[];
  clusterId: ClusterId | string;
  cardWidth?: number;
  /** Секция-обёртка уже рисует свой заголовок (станции «Эфира»). */
  hideHeader?: boolean;
}

export const ClusterRow = React.memo(function ClusterRow({
  title,
  description,
  icon,
  index,
  tracks,
  queue,
  clusterId,
  cardWidth = 128,
  hideHeader = false,
}: Props) {
  const ctx = useMemo(() => ({ clusterId: String(clusterId) }), [clusterId]);
  const { collapsed, action, panelId } = useClusterCollapse();
  return (
    <ClusterFeedbackProvider value={ctx}>
      <div className="flex flex-col gap-2">
        {!hideHeader && (
          <ClusterHeader
            icon={icon}
            title={title}
            description={description}
            index={index}
            action={action}
          />
        )}
        <div id={panelId} className="flex flex-col gap-2">
          {!collapsed && (
            <div style={{ ['--hscroll-cover-h']: `${cardWidth}px` } as React.CSSProperties}>
              <HorizontalScroll className="gap-3">
                {tracks.map((track) => (
                  <div key={track.urn} className="shrink-0" style={{ width: cardWidth }}>
                    <TrackCard track={track} queue={queue} />
                  </div>
                ))}
              </HorizontalScroll>
            </div>
          )}
        </div>
      </div>
    </ClusterFeedbackProvider>
  );
});
