import { useEffect, useRef } from 'react';
import { create } from 'zustand';

interface PageCoverState {
  pageCover: string | null;
  setPageCover: (url: string | null) => void;
}

let activeToken = 0;
let seq = 0;

export const usePageCoverStore = create<PageCoverState>((set) => ({
  pageCover: null,
  setPageCover: (url) => {
    activeToken = 0;
    set({ pageCover: url || null });
  },
}));

/** Register an entity page's raw cover URL as the active page cover for
 *  PageCoverBackdrop, clearing it on unmount only if this hook instance still
 *  owns the active cover (prevents route-transition cleanup races). */
export function usePageCover(rawUrl: string | null | undefined): void {
  const normalized = rawUrl || null;
  const tokenRef = useRef(0);
  if (tokenRef.current === 0) tokenRef.current = ++seq;

  useEffect(() => {
    const token = tokenRef.current;
    activeToken = token;
    usePageCoverStore.setState({ pageCover: normalized });
  }, [normalized]);

  useEffect(() => {
    const token = tokenRef.current;
    return () => {
      if (activeToken === token) {
        activeToken = 0;
        usePageCoverStore.setState({ pageCover: null });
      }
    };
  }, []);
}
