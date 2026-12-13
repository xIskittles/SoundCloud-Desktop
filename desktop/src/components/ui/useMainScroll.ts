import { type RefObject, useLayoutEffect, useState } from 'react';

export const SCROLL_ROOT = '[data-scroll-root], main';

export function useMainScroll(containerRef: RefObject<HTMLElement | null>) {
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const main = container?.closest<HTMLElement>(SCROLL_ROOT);
    if (!container || !main) return;

    let raf = 0;
    const measure = () => {
      raf = 0;
      const offset =
        container.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      setScrollMargin((prev) => (Math.abs(prev - offset) < 1 ? prev : Math.round(offset)));
    };
    const scheduleMeasure = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };

    setScrollElement(main);
    measure();

    const observer = new ResizeObserver(scheduleMeasure);
    for (let node = container.parentElement; node && node !== main; node = node.parentElement) {
      observer.observe(node);
    }
    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [containerRef]);

  return { scrollElement, scrollMargin };
}
