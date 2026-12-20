import { useEffect, useState } from 'react';
import { isAndroid } from './platform';

export const MOBILE_BREAKPOINT_PX = 767;
const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX}px)`;

export function isMobileViewport(): boolean {
  if (isAndroid()) return true;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(MOBILE_QUERY).matches;
}

export function useIsMobileLayout(): boolean {
  const [mobile, setMobile] = useState<boolean>(() => isMobileViewport());

  useEffect(() => {
    if (isAndroid()) {
      setMobile(true);
      return;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setMobile(false);
      return;
    }

    const mq = window.matchMedia(MOBILE_QUERY);
    const update = () => setMobile(isAndroid() || mq.matches);
    update();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }

    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return mobile;
}
