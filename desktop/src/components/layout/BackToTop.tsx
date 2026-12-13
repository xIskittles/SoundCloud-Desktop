import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp } from '../../lib/icons';
import { usePerfMode } from '../../lib/perf';

const SCREENS_BEFORE_SHOWN = 2;
const EDGE_GAP = 24;

export function BackToTop({ target }: { target: RefObject<HTMLElement | null> }) {
  const { t } = useTranslation();
  const perf = usePerfMode();
  const [shown, setShown] = useState(false);
  const [right, setRight] = useState(EDGE_GAP);

  useEffect(() => {
    const main = target.current;
    if (!main) return;
    let threshold = main.clientHeight * SCREENS_BEFORE_SHOWN;
    const onScroll = () => setShown(main.scrollTop > threshold);
    const onResize = () => {
      threshold = main.clientHeight * SCREENS_BEFORE_SHOWN;
      setRight(window.innerWidth - main.getBoundingClientRect().right + EDGE_GAP);
    };
    onScroll();
    onResize();
    const observer = new ResizeObserver(onResize);
    observer.observe(main);
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      main.removeEventListener('scroll', onScroll);
    };
  }, [target]);

  const scrollUp = () => {
    const calm = !perf.idleAnim || matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.current?.scrollTo({ top: 0, behavior: calm ? 'instant' : 'smooth' });
  };

  return (
    <button
      type="button"
      data-ui="back-to-top"
      aria-label={t('common.backToTop')}
      title={t('common.backToTop')}
      tabIndex={shown ? 0 : -1}
      onClick={scrollUp}
      style={{ right }}
      className={`fixed bottom-[calc(var(--dock-height)+17px)] z-[49] flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/[0.10] bg-[#18181c]/95 text-white/75 shadow-[0_10px_28px_rgb(0_0_0/0.55)] transition-[transform,opacity,color,background-color] duration-200 ease-[var(--ease-apple)] hover:bg-[#222228] hover:text-white active:scale-95 motion-reduce:transition-none ${
        shown ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      <ArrowUp size={16} />
    </button>
  );
}
