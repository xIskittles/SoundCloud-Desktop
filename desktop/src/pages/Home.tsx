import React, { useCallback, useMemo } from 'react';
import { HomeShelf } from '../components/home/flow/shelf/HomeShelf';
import { type ArchiveShelf, ArchiveStation } from '../components/home/river/ArchiveStation';
import { MomentsShelf } from '../components/home/river/MomentsShelf';
import { RiverFlow } from '../components/home/river/RiverFlow';
import { useLayoutMenu } from '../components/layout/LayoutMenu';
import { SoundWaveLockOverlay } from '../components/music/soundwave';
import { ReleasesShelf } from '../components/releases/ReleasesShelf';
import { useLikedTracks } from '../lib/hooks';
import type { LayoutId } from '../lib/layout';
import { useVisibleBlocks } from '../lib/use-layout';
import { useAuthStore } from '../stores/auth';

type HomeGroup =
  | { kind: 'river' }
  | { kind: 'moments' }
  | { kind: 'shelf' }
  | { kind: 'releases' }
  | { kind: 'archive'; shelves: ArchiveShelf[] };

function groupBlocks(blocks: LayoutId<'home'>[]): HomeGroup[] {
  const groups: HomeGroup[] = [];
  for (const id of blocks) {
    const last = groups[groups.length - 1];
    if (id === 'river' || id === 'moments' || id === 'shelf' || id === 'releases')
      groups.push({ kind: id });
    else if (last?.kind === 'archive') last.shelves.push(id);
    else groups.push({ kind: 'archive', shelves: [id] });
  }
  return groups;
}

export const Home = React.memo(function Home() {
  const authenticated = useAuthStore((s) => s.isAuthenticated);
  const likedTracksQuery = useLikedTracks(100);
  const blocks = useVisibleBlocks('home');
  const groups = useMemo(() => groupBlocks(blocks), [blocks]);
  const menu = useLayoutMenu('home');

  const likedShelfTracks = useMemo(
    () => likedTracksQuery.tracks.slice(0, 50),
    [likedTracksQuery.tracks],
  );

  const { refetch: refetchLiked } = likedTracksQuery;
  const retryLiked = useCallback(() => void refetchLiked(), [refetchLiked]);

  return (
    <div
      data-ui="page"
      data-page="home"
      className="relative flex min-h-full w-full min-w-0 flex-col overflow-x-hidden"
      onContextMenu={(event) => {
        if (!event.defaultPrevented) menu.onContextMenu(event);
      }}
    >
      {/* Ритм первого экрана (§9.3): только токены шкалы 4 px.
          min-h-full + mt-auto у полки прижимают её к низу рабочей области,
          пока контент помещается; если не помещается — обычный поток. */}
      <div className="mx-auto flex min-h-full w-full min-w-0 grow max-w-[1920px] flex-col gap-[10px] px-[var(--panel-gap,10px)] pb-[var(--panel-bottom,10px)] pt-[var(--panel-gap-top,10px)]">
        {groups.map((group) => {
          if (group.kind === 'river') {
            return (
              <div key="river" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
                <RiverFlow />
                <SoundWaveLockOverlay />
              </div>
            );
          }
          if (group.kind === 'moments') return <MomentsShelf key="moments" />;
          if (group.kind === 'shelf')
            return authenticated ? (
              <div key="shelf" data-ui="home-shelf-wrap" className="w-full min-w-0 shrink-0">
                <HomeShelf />
              </div>
            ) : null;
          if (group.kind === 'releases') return <ReleasesShelf key="releases" />;
          return (
            <ArchiveStation
              key={group.shelves.join()}
              shelves={group.shelves}
              titled={groups.findIndex((g) => g.kind === 'archive') === groups.indexOf(group)}
              likedTracks={likedShelfTracks}
              likedLoading={likedTracksQuery.isLoading}
              likedFailed={likedTracksQuery.isError && likedShelfTracks.length === 0}
              onRetryLiked={retryLiked}
            />
          );
        })}
      </div>
      {menu.menu}
    </div>
  );
});
