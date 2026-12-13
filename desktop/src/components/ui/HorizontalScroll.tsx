import { type ReactNode, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from '../../lib/icons';
import { usePerfMode } from '../../lib/perf';
import { useScrollEdges } from './useScrollEdges';

interface HorizontalScrollProps {
  children: ReactNode;
  className?: string;
  activeItemKey?: string;
  onNearEnd?: () => void;
}

const DRAG_THRESHOLD = 6;
const PAGE_RATIO = 0.8;

interface ScrollArrowProps {
  side: 'prev' | 'next';
  visible: boolean;
  label: string;
  onClick: () => void;
}

function ScrollArrow({ side, visible, label, onClick }: ScrollArrowProps) {
  const Icon = side === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      tabIndex={visible ? 0 : -1}
      onClick={onClick}
      className={`hscroll-arrow absolute z-10 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none transition-[color,background-color,border-color,transform,opacity] duration-[var(--duration-fast)] active:scale-95 disabled:cursor-default disabled:opacity-35 ${
        side === 'prev' ? 'left-2' : 'right-2'
      } ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      style={{ top: 'var(--hscroll-arrow-top, calc(var(--hscroll-cover-h, 96px) / 2))' }}
    >
      <Icon size={18} strokeWidth={2.5} />
    </button>
  );
}

export function HorizontalScroll({
  children,
  className = '',
  activeItemKey,
  onNearEnd,
}: HorizontalScrollProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    active: false,
    dragging: false,
    pointerId: -1,
    startX: 0,
    startScrollLeft: 0,
  });

  const { t } = useTranslation();
  const smooth = usePerfMode().mode !== 'light';
  const { canPrev, canNext, update } = useScrollEdges(ref);
  // Р РЋРЎвЂљРЎР‚Р ВµР В»Р С”Р В° РЎвЂ Р ВµР Р…РЎвЂљРЎР‚Р С‘РЎР‚РЎС“Р ВµРЎвЂљРЎРѓРЎРЏ Р С—Р С• Р С›Р вЂР вЂєР С›Р вЂ“Р С™Р вЂў Р С—Р ВµРЎР‚Р Р†Р С•Р в„– Р С”Р В°РЎР‚РЎвЂљР С•РЎвЂЎР С”Р С‘ (Р ВµРЎвЂ Р Р†РЎвЂ№РЎРѓР С•РЎвЂљР В°), Р В° Р Р…Р Вµ Р С—Р С•
  // Р С”Р С•Р Р…РЎвЂљР ВµР в„–Р Р…Р ВµРЎР‚РЎС“ РЎвЂ Р ВµР В»Р С‘Р С”Р С•Р С: Р С‘Р Р…Р В°РЎвЂЎР Вµ Р С—Р С•Р Т‘Р С—Р С‘РЎРѓР С‘ Р С—Р С•Р Т‘ Р С•Р В±Р В»Р С•Р В¶Р С”Р С•Р в„– РЎРѓР СР ВµРЎвЂ°Р В°РЎР‹РЎвЂљ РЎвЂ Р ВµР Р…РЎвЂљРЎР‚ Р Р†Р Р…Р С‘Р В·.
  const [arrowTop, setArrowTop] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // t233: центр стрелки считаем по ОБЛОЖКЕ первой карточки (img), а не по
    // её обёртке — в библиотечных лентах обёртка включает подпись/оверлей,
    // из-за чего стрелка уезжала вниз.
    const measure = () => {
      const first = el.firstElementChild as HTMLElement | null;
      if (!first) return;
      const containerRect = el.getBoundingClientRect();
      const img = first.querySelector('img') as HTMLImageElement | null;
      if (img) {
        const r = img.getBoundingClientRect();
        if (r.height > 0) {
          setArrowTop(r.top - containerRect.top + r.height / 2);
          return;
        }
      }
      // fallback: прежняя логика по первому ребёнку
      const cover = (first.firstElementChild as HTMLElement | null) ?? first;
      const h = cover.getBoundingClientRect().height;
      if (h > 0) setArrowTop(h / 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    const first = el.firstElementChild;
    if (first) {
      ro.observe(first);
      const img = first.querySelector('img');
      if (img) {
        ro.observe(img);
        if (!img.complete) img.addEventListener('load', measure, { once: true });
      }
    }
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // t166: Р В РЎВР В Р’В°Р РЋР С“Р В РЎвЂќР РЋРЎвЂњ Р В Р’В·Р В Р’В°Р РЋРІР‚С™Р РЋРЎвЂњР РЋРІР‚В¦Р В Р’В°Р В Р вЂ¦Р В РЎвЂР РЋР РЏ Р РЋРЎвЂњР В Р’В±Р РЋР вЂљР В Р’В°Р В Р’В»Р В РЎвЂ Р Р†Р вЂљРІР‚Сњ Р В РЎвЂўР В Р вЂ¦Р В Р’В° Р В Р’В·Р В Р’В°Р РЋРІР‚С™Р В Р’ВµР В РЎВР В Р вЂ¦Р РЋР РЏР В Р’В»Р В Р’В° Р В РЎвЂќР РЋР вЂљР В Р’В°Р В РІвЂћвЂ“Р В Р вЂ¦Р В РЎвЂР В Р’Вµ Р В РЎвЂќР В Р’В°Р РЋР вЂљР РЋРІР‚С™Р В РЎвЂўР РЋРІР‚РЋР В РЎвЂќР В РЎвЂ Р В Р вЂ  Р В РЎвЂ”Р В РЎвЂўР В РЎвЂќР В РЎвЂўР В Р’Вµ Р В РЎвЂ
  // Р В Р вЂ¦Р В Р’Вµ Р РЋРЎвЂњР РЋРІР‚РЋР В РЎвЂР РЋРІР‚С™Р РЋРІР‚в„–Р В Р вЂ Р В Р’В°Р В Р’В»Р В Р’В° Р В РЎвЂ”Р В РЎвЂўР В Р’В»Р В РЎвЂўР В Р’В¶Р В Р’ВµР В Р вЂ¦Р В РЎвЂР В Р’Вµ Р РЋР С“Р В РЎвЂќР РЋР вЂљР В РЎвЂўР В Р’В»Р В Р’В»Р В Р’В°. Р В РЎв„ўР РЋР вЂљР В Р’В°Р В РІвЂћвЂ“ Р РЋРІР‚С™Р В Р’ВµР В РЎвЂ”Р В Р’ВµР РЋР вЂљР РЋР Р‰ Р В РЎвЂўР В Р’В±Р РЋР вЂљР В Р’ВµР В Р’В·Р В Р’В°Р В Р’ВµР РЋРІР‚С™Р РЋР С“Р РЋР РЏ Р В РЎвЂўР В Р’В±Р РЋРІР‚в„–Р РЋРІР‚РЋР В Р вЂ¦Р РЋРІР‚в„–Р В РЎВ overflow.

  const page = (direction: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({
      left: direction * el.clientWidth * PAGE_RATIO,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  useEffect(() => {
    return () => {
      document.body.style.removeProperty('user-select');
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!activeItemKey || !el) return;
    const item = Array.from(el.children).find(
      (child) => child.getAttribute('data-scroll-key') === activeItemKey,
    );
    if (!(item instanceof HTMLElement)) return;
    const box = el.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    const left = el.scrollLeft + rect.left - box.left - (el.clientWidth - rect.width) / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
  }, [activeItemKey, smooth]);

  // Р В Р’В¤Р В РЎвЂўР РЋР вЂљР В РЎвЂќ: Р В РЎвЂ“Р В РЎвЂўР РЋР вЂљР В РЎвЂР В Р’В·Р В РЎвЂўР В Р вЂ¦Р РЋРІР‚С™Р В Р’В°Р В Р’В»Р РЋР Р‰Р В Р вЂ¦Р РЋРІР‚в„–Р В Р’Вµ Р В РЎвЂ”Р В РЎвЂўР В Р’В»Р В РЎвЂќР В РЎвЂ Р В Р’В»Р В РЎвЂР РЋР С“Р РЋРІР‚С™Р В Р’В°Р РЋР вЂ№Р РЋРІР‚С™Р РЋР С“Р РЋР РЏ Р В Р вЂ¦Р В Р’Вµ Р РЋРІР‚С™Р В РЎвЂўР В Р’В»Р РЋР Р‰Р В РЎвЂќР В РЎвЂў Р РЋР С“Р РЋРІР‚С™Р РЋР вЂљР В Р’ВµР В Р’В»Р В РЎвЂќР В Р’В°Р В РЎВР В РЎвЂ, Р В Р вЂ¦Р В РЎвЂў Р В РЎвЂ Р В РЎвЂќР В РЎвЂўР В Р’В»Р В Р’ВµР РЋР С“Р В РЎвЂўР В РЎВ.
  // Р В РЎвЂєР РЋР С“Р РЋР Р‰ Y Р В РЎвЂ”Р В Р’ВµР РЋР вЂљР В Р’ВµР В Р вЂ Р В РЎвЂўР В РўвЂР В РЎвЂР В РЎВ Р В Р вЂ  Р РЋР С“Р В РЎвЂќР РЋР вЂљР В РЎвЂўР В Р’В»Р В Р’В» Р В Р вЂ Р В Р’В»Р В Р’ВµР В Р вЂ Р В РЎвЂў/Р В Р вЂ Р В РЎвЂ”Р РЋР вЂљР В Р’В°Р В Р вЂ Р В РЎвЂў, Р В Р вЂ¦Р В РЎвЂў Р РЋРЎвЂњ Р В РЎвЂќР РЋР вЂљР В Р’В°Р РЋРІР‚ВР В Р вЂ  Р РЋР С“Р В РЎвЂўР В Р’В±Р РЋРІР‚в„–Р РЋРІР‚С™Р В РЎвЂР В Р’Вµ Р В Р вЂ¦Р В Р’Вµ Р В РЎвЂ“Р В Р’В°Р РЋР С“Р В РЎвЂР В РЎВ Р Р†Р вЂљРІР‚Сњ
  // Р РЋР С“Р РЋРІР‚С™Р РЋР вЂљР В Р’В°Р В Р вЂ¦Р В РЎвЂР РЋРІР‚В Р В Р’В° Р В РЎвЂ”Р РЋР вЂљР В РЎвЂўР В РўвЂР В РЎвЂўР В Р’В»Р В Р’В¶Р В Р’В°Р В Р’ВµР РЋРІР‚С™ Р РЋР С“Р В РЎвЂќР РЋР вЂљР В РЎвЂўР В Р’В»Р В Р’В»Р В РЎвЂР РЋРІР‚С™Р РЋР Р‰Р РЋР С“Р РЋР РЏ Р В РЎвЂќР В Р’В°Р В РЎвЂќ Р В РЎвЂўР В Р’В±Р РЋРІР‚в„–Р РЋРІР‚РЋР В Р вЂ¦Р В РЎвЂў.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.deltaY === 0 || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1) return;
      // Р В РЎв„ўР В РЎвЂўР В Р’В»Р В Р’ВµР РЋР С“Р В РЎвЂў Р В Р вЂ¦Р В Р’В°Р В РўвЂ Р В РЎвЂ”Р В РЎвЂўР В Р’В»Р В РЎвЂќР В РЎвЂўР В РІвЂћвЂ“ Р В Р вЂ¦Р В Р’Вµ Р В РўвЂР В РЎвЂўР В Р’В»Р В Р’В¶Р В Р вЂ¦Р В РЎвЂў Р вЂ™Р’В«Р В РўвЂР В РЎвЂўР В Р’ВµР В Р’В·Р В Р’В¶Р В Р’В°Р РЋРІР‚С™Р РЋР Р‰Р вЂ™Р’В» Р В РўвЂР В РЎвЂў Р РЋР С“Р РЋРІР‚С™Р РЋР вЂљР В Р’В°Р В Р вЂ¦Р В РЎвЂР РЋРІР‚В Р РЋРІР‚в„–: Р В РЎвЂ“Р В Р’В°Р РЋР С“Р В РЎвЂР В РЎВ Р РЋР С“Р В РЎвЂўР В Р’В±Р РЋРІР‚в„–Р РЋРІР‚С™Р В РЎвЂР В Р’Вµ Р В Р вЂ Р РЋР С“Р В Р’ВµР В РЎвЂ“Р В РўвЂР В Р’В°,
      // Р В РўвЂР В Р’В°Р В Р’В¶Р В Р’Вµ Р В РЎвЂќР В РЎвЂўР В РЎвЂ“Р В РўвЂР В Р’В° Р В РЎвЂ”Р В РЎвЂўР В Р’В»Р В РЎвЂќР В Р’В° Р РЋРЎвЂњР В Р’В¶Р В Р’Вµ Р В Р вЂ  Р В Р вЂ¦Р В Р’В°Р РЋРІР‚РЋР В Р’В°Р В Р’В»Р В Р’Вµ Р В РЎвЂР В Р’В»Р В РЎвЂ Р В Р вЂ  Р В РЎвЂќР В РЎвЂўР В Р вЂ¦Р РЋРІР‚В Р В Р’Вµ.
      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + e.deltaY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !onNearEnd) return;
    const onScroll = () => {
      if (el.scrollWidth - el.clientWidth - el.scrollLeft < Math.max(420, el.clientWidth * 0.45)) {
        onNearEnd();
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [onNearEnd]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = ref.current;
    if (!el) return;

    dragStateRef.current = {
      active: true,
      dragging: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    document.body.style.userSelect = 'none';
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const drag = dragStateRef.current;
    if (!el || !drag.active || drag.pointerId !== e.pointerId) return;

    const deltaX = e.clientX - drag.startX;
    if (!drag.dragging && Math.abs(deltaX) > DRAG_THRESHOLD) {
      drag.dragging = true;
      el.setPointerCapture(drag.pointerId);
    }

    if (!drag.dragging) return;
    el.scrollLeft = drag.startScrollLeft - deltaX;
    e.preventDefault();
  };

  const stopDragging = (pointerId: number) => {
    const el = ref.current;
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== pointerId) return;

    if (el?.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);

    drag.active = false;
    window.setTimeout(() => {
      drag.dragging = false;
    }, 0);
    document.body.style.removeProperty('user-select');
  };

  return (
    <div data-ui="shelf" className="group/hscroll relative min-w-0" onPointerEnter={update} style={arrowTop != null ? ({'--hscroll-arrow-top': `${arrowTop}px`} as React.CSSProperties) : undefined}>
      <div
        ref={ref}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => stopDragging(e.pointerId)}
        onPointerCancel={(e) => stopDragging(e.pointerId)}
        onClickCapture={(e) => {
          if (dragStateRef.current.dragging) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`flex gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-2 scrollbar-hide cursor-default active:cursor-default ${className}`}
        style={{
          contain: 'layout paint style',
          touchAction: 'pan-y',
          // Р С™РЎР‚Р В°РЎРЏ Р В»Р ВµР Р…РЎвЂљРЎвЂ№ РЎР‚Р В°РЎРѓРЎвЂљР Р†Р С•РЎР‚РЎРЏРЎР‹РЎвЂљРЎРѓРЎРЏ, Р Р…Р С• РЎвЂљР С•Р В»РЎРЉР С”Р С• РЎРѓ РЎвЂљР С•Р в„– РЎРѓРЎвЂљР С•РЎР‚Р С•Р Р…РЎвЂ№, Р С”РЎС“Р Т‘Р В° РЎР‚Р ВµР В°Р В»РЎРЉР Р…Р С•
          // Р СР С•Р В¶Р Р…Р С• Р С—РЎР‚Р С•Р С”РЎР‚РЎС“РЎвЂљР С‘РЎвЂљРЎРЉ: Р Р† Р С—Р С•Р С”Р С•Р Вµ Р С”Р В°РЎР‚РЎвЂљР С•РЎвЂЎР С”Р С‘ Р Р…Р Вµ Р В·Р В°РЎвЂљР ВµР СР Р…РЎРЏРЎР‹РЎвЂљРЎРѓРЎРЏ.
          ...(canPrev || canNext
            ? {
                maskImage: `linear-gradient(to right, ${canPrev ? 'transparent 0, #000 28px' : '#000 0'}, ${canNext ? '#000 calc(100% - 28px), transparent 100%' : '#000 100%'})`,
                WebkitMaskImage: `linear-gradient(to right, ${canPrev ? 'transparent 0, #000 28px' : '#000 0'}, ${canNext ? '#000 calc(100% - 28px), transparent 100%' : '#000 100%'})`,
              }
            : {}),
        }}
      >
        {children}
      </div>
      <ScrollArrow
        side="prev"
        visible={canPrev}
        label={t('common.scrollPrev')}
        onClick={() => page(-1)}
      />
      <ScrollArrow
        side="next"
        visible={canNext}
        label={t('common.scrollNext')}
        onClick={() => page(1)}
      />
    </div>
  );
}
