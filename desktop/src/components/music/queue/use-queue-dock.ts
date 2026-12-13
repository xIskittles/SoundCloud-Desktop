import { useLayoutEffect, useSyncExternalStore } from 'react';
import { QUEUE_DOCK_WIDTH, queueFitsBeside } from '../../../lib/queue-dock';
import { sidebarWidth, useSidebarCollapsed } from '../../layout/SidebarChrome';

export const QUEUE_RIGHT_GAP = 12;

function subscribeResize(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

export function useQueueDock(open: boolean) {
  const sidebar = sidebarWidth(useSidebarCollapsed());
  const chat = 0;
  const beside = useSyncExternalStore(subscribeResize, () =>
    queueFitsBeside(window.innerWidth, sidebar, chat),
  );
  // t191: при открытой панели место снова резервируется — контент (полка и
  // прочие блоки) масштабируется; дека и «Волна» держат свой размер за счёт
  // отдельных правил в queue.css.
  const width = open && beside ? QUEUE_DOCK_WIDTH + QUEUE_RIGHT_GAP : 0;
  const total = chat + width;

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--right-dock', `${total}px`);
  }, [total]);

  return { beside, width, right: chat };
}
