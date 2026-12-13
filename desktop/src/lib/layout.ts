import { restLast } from './layout-rest';
import {
  isDefaultPlacement,
  isSurface,
  PLAYER_HIDDEN,
  PLAYER_IDS,
  type Placed,
  type PlayerButtonId,
  placeZones,
  type Surface,
  type Zone,
} from './player-zones';

export type LayoutScope = 'sidebar' | 'quick' | 'library' | 'home' | 'stations' | 'player' | 'deck';

export interface LayoutEntry {
  id: string;
  hidden: boolean;
  zone?: Zone;
}

export type LayoutState = Record<LayoutScope, LayoutEntry[]>;

export const LAYOUT_IDS = {
  sidebar: ['home', 'moments', 'search', 'discover', 'library', 'offline'],
  quick: ['history', 'likes', 'superlikes', 'playlists', 'following', 'stats', 'dislikes', 'rest'],
  library: [
    'fresh',
    'continue',
    'stats',
    'playlists',
    'likedPlaylists',
    'likedAlbums',
    'local',
    'artists',
    'superlikes',
    'likes',
    'dislikes',
  ],
  home: ['river', 'moments', 'shelf', 'releases', 'superlikes', 'likes', 'recommended'],
  stations: [
    'wave',
    'same_vibe',
    'deep_cuts',
    'adjacent',
    'top_artists',
    'fresh_drops',
    'discover',
  ],
  player: PLAYER_IDS,
  deck: PLAYER_IDS,
} as const satisfies Record<LayoutScope, readonly string[]>;

export type LayoutId<S extends LayoutScope> = (typeof LAYOUT_IDS)[S][number];

export type StationId = LayoutId<'stations'>;

const LOCKED: ReadonlySet<string> = new Set(['stations:wave']);

export function isLocked(scope: LayoutScope, id: string) {
  return LOCKED.has(`${scope}:${id}`);
}

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Пункты, снятые в форке: их секции не рендерятся, а в настройках расположения
 * нет переключателей. Сохранённая раскладка от старых версий просто игнорирует их.
 */
const RETIRED_BY_SCOPE: Partial<Record<LayoutScope, ReadonlySet<string>>> = {
  sidebar: new Set(['search']),
  quick: new Set(['superlikes', 'stats']),
  stations: new Set(['deep_cuts', 'adjacent']),
};

export function retiredIds(scope: LayoutScope): ReadonlySet<string> {
  return RETIRED_BY_SCOPE[scope] ?? NO_IDS;
}

export const DEFAULT_HIDDEN: Record<LayoutScope, ReadonlySet<string>> = {
  sidebar: new Set(['search', 'discover', 'offline']),
  quick: new Set(['playlists', 'following', 'stats', 'dislikes']),
  library: NO_IDS,
  home: new Set(['moments', 'releases', 'superlikes', 'likes', 'recommended']),
  stations: new Set(['top_artists', 'fresh_drops']),
  player: PLAYER_HIDDEN,
  deck: PLAYER_HIDDEN,
};

export const EMPTY_LAYOUT: LayoutState = {
  sidebar: [],
  quick: [],
  library: [],
  home: [],
  stations: [],
  player: [],
  deck: [],
};

export function deckFromPlayer(layouts: Partial<LayoutState> | undefined): LayoutState {
  const all = { ...EMPTY_LAYOUT, ...layouts };
  if (all.deck.length > 0 || all.player.length === 0) return all;
  return { ...all, deck: all.player.map(({ id, hidden }) => ({ id, hidden })) };
}

const NONE_GATED: ReadonlySet<string> = new Set();

export function gatedIds(_chatEnabled = false): ReadonlySet<string> {
  return NONE_GATED;
}

function currentGated(): ReadonlySet<string> {
  return NONE_GATED;
}

export interface ResolvedEntry<T extends string> {
  id: T;
  hidden: boolean;
  zone?: Zone;
}

export function resolveLayout<T extends string>(
  saved: readonly LayoutEntry[] | undefined,
  ids: readonly T[],
  gated: ReadonlySet<string> = currentGated(),
  hiddenByDefault: ReadonlySet<string> = NO_IDS,
): ResolvedEntry<T>[] {
  const known = new Set<string>(ids.filter((id) => !gated.has(id)));
  const seen = new Set<string>();
  const out: ResolvedEntry<T>[] = [];
  for (const entry of saved ?? []) {
    if (!known.has(entry.id) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push({
      id: entry.id as T,
      hidden: !!entry.hidden,
      ...(entry.zone ? { zone: entry.zone } : {}),
    });
  }
  ids.forEach((id, index) => {
    if (!known.has(id) || seen.has(id)) return;
    let at = 0;
    for (let prev = index - 1; prev >= 0; prev--) {
      const found = out.findIndex((entry) => entry.id === ids[prev]);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    out.splice(at, 0, { id, hidden: hiddenByDefault.has(id) });
    seen.add(id);
  });
  return restLast(out);
}

export function moveEntry<T extends { id: string }>(list: readonly T[], from: string, to: string) {
  const fromIndex = list.findIndex((e) => e.id === from);
  const toIndex = list.findIndex((e) => e.id === to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return [...list];
  const next = [...list];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function resolvePlacement(
  saved: readonly LayoutEntry[] | undefined,
  surface: Surface,
): Placed<PlayerButtonId>[] {
  const entries = resolveLayout(saved, PLAYER_IDS, NONE_GATED, PLAYER_HIDDEN);
  if (surface !== 'player') return placeZones(surface, entries);
  // Форк: эквалайзер в доке всегда виден и стоит сразу перед кнопкой очереди.
  // t195: эквалайзер (sound) должен стоять СТРОГО перед очередью.
  // moveEntry вставлял по индексу queue, посчитанному до удаления sound,
  // поэтому sound попадал ПОСЛЕ queue. Собираем список вручную.
  const visible = entries.map((entry) => (entry.id === 'sound' ? { ...entry, hidden: false } : entry));
  const soundEntry = visible.find((entry) => entry.id === 'sound');
  const withoutSound = visible.filter((entry) => entry.id !== 'sound');
  const queueIndex = withoutSound.findIndex((entry) => entry.id === 'queue');
  const ordered =
    soundEntry && queueIndex >= 0
      ? [...withoutSound.slice(0, queueIndex), soundEntry, ...withoutSound.slice(queueIndex)]
      : withoutSound;
  return placeZones(surface, ordered);
}

export function isDefaultLayout(entries: readonly LayoutEntry[], scope: LayoutScope) {
  if (isSurface(scope)) return isDefaultPlacement(placeZones(scope, entries), scope);
  const gated = currentGated();
  const retired = retiredIds(scope);
  const visible = LAYOUT_IDS[scope].filter((id) => !gated.has(id) && !retired.has(id));
  return entries.every(
    (e, i) => e.id === visible[i] && e.hidden === DEFAULT_HIDDEN[scope].has(e.id),
  );
}
