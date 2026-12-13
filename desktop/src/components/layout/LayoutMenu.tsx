import type { MouseEvent, ReactNode } from 'react';
import type { LayoutScope } from '../../lib/layout';

const NOOP = (_event: MouseEvent) => {};
const EMPTY_MENU = { onContextMenu: NOOP, menu: null as ReactNode };

export function useLayoutMenu(_scope: LayoutScope): {
  onContextMenu: (event: MouseEvent) => void;
  menu: ReactNode;
} {
  return EMPTY_MENU;
}
