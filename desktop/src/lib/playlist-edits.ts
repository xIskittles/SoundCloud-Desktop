import { toast } from 'sonner';
import i18n from '../i18n';
import type { Track } from '../stores/player';
import { ApiError, api, isRefreshPending } from './api';
import type { Playlist } from './hooks';
import { queryClient } from './query-client';
import {
  getCachedPlaylistTrackUrns,
  notifyPlaylistDetails,
  notifyPlaylistEdit,
} from './sync/bindings';

const ANSWERED_STATUSES = [404, 409];

const ERROR_TEXT: Record<string, string> = {
  playlist_revision_conflict: 'playlist.changedElsewhere',
  playlist_track_not_in_catalog: 'playlist.trackNotSynced',
};

export type PlaylistPlace = 'start' | 'end';

export function editPlaylistTracks(playlistUrn: string, edit: object): Promise<unknown> {
  return api(`/playlists/${encodeURIComponent(playlistUrn)}/tracks`, {
    method: 'POST',
    body: JSON.stringify(edit),
    silentStatuses: ANSWERED_STATUSES,
  }).then((result) => {
    notifyPlaylistEdit(
      playlistUrn,
      edit as { order?: string[]; add?: string; remove?: string; position?: 'start' | 'end' },
    );
    return result;
  });
}

async function resolveExistingPlaylistUrns(
  playlistUrn: string,
): Promise<{ urns: string[]; known: boolean }> {
  const trackPages = queryClient.getQueryData<{
    pages?: Array<{ collection?: Track[] }>;
  }>(['playlist', playlistUrn, 'tracks']);
  const fromPages = trackPages?.pages?.flatMap((p) => p.collection ?? []) ?? [];
  if (fromPages.length > 0) {
    return { urns: fromPages.map((t) => t.urn), known: true };
  }

  const singlePlaylist = queryClient.getQueryData<Playlist>(['playlist', playlistUrn]);
  if (singlePlaylist?.tracks && singlePlaylist.tracks.length > 0) {
    return { urns: singlePlaylist.tracks.map((t) => t.urn), known: true };
  }

  let knownTrackCount: number | undefined = singlePlaylist?.track_count;
  if (knownTrackCount === undefined) {
    const myPlaylists = queryClient.getQueriesData<{
      pages?: Array<{ collection?: Playlist[] }>;
    }>({ queryKey: ['me', 'playlists'] });
    for (const [, data] of myPlaylists) {
      for (const page of data?.pages ?? []) {
        const match = page.collection?.find((p) => p.urn === playlistUrn);
        if (match) {
          if (match.tracks && match.tracks.length > 0) {
            return { urns: match.tracks.map((t) => t.urn), known: true };
          }
          knownTrackCount = match.track_count;
          break;
        }
      }
      if (knownTrackCount !== undefined) break;
    }
  }

  const syncCachedUrns = getCachedPlaylistTrackUrns(playlistUrn);
  if (syncCachedUrns.length > 0) {
    return { urns: [...syncCachedUrns], known: true };
  }

  if (knownTrackCount === 0) {
    return { urns: [], known: true };
  }

  try {
    const collected: string[] = [];
    for (let page = 0; ; page++) {
      const data = await api<{ collection?: Track[]; has_more?: boolean }>(
        `/playlists/${encodeURIComponent(playlistUrn)}/tracks?limit=200&page=${page}`,
      );
      for (const t of data.collection ?? []) {
        if (t?.urn) collected.push(t.urn);
      }
      if (!data.has_more) break;
    }
    return { urns: collected, known: true };
  } catch {
    return { urns: [], known: false };
  }
}

export async function addToPlaylist(playlistUrn: string, trackUrn: string, place: PlaylistPlace) {
  if (place !== 'start') {
    return editPlaylistTracks(playlistUrn, { add: trackUrn });
  }
  const { urns, known } = await resolveExistingPlaylistUrns(playlistUrn);
  if (!known) {
    return editPlaylistTracks(playlistUrn, { add: trackUrn });
  }
  const order = [trackUrn, ...urns.filter((u) => u !== trackUrn)];
  return editPlaylistTracks(playlistUrn, { order });
}

export interface PlaylistDetails {
  title: string;
  description: string;
}

export function updatePlaylistDetails(playlistUrn: string, details: PlaylistDetails) {
  return api(`/playlists/${encodeURIComponent(playlistUrn)}`, {
    method: 'PUT',
    body: JSON.stringify({ playlist: details }),
    silentStatuses: ANSWERED_STATUSES,
  }).then((result) => {
    notifyPlaylistDetails(playlistUrn, details);
    return result;
  });
}

export function toastPlaylistEditError(error: unknown) {
  if (isRefreshPending(error)) {
    toast.error(i18n.t('playlist.awaitingSync'));
    return;
  }
  if (!(error instanceof ApiError) || !ANSWERED_STATUSES.includes(error.status)) return;
  toast.error(i18n.t(ERROR_TEXT[error.code ?? ''] ?? 'playlist.editFailed'));
}
