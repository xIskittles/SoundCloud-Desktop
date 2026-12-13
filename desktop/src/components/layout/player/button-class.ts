/* Контрол плеера — 28 px (DESIGN §9.3: 28–32 px), без рамки и подложки:
   состояние живёт в заливке hover/active + press-scale без layout shift. */
export const playerBtn = (active: boolean, danger = false) =>
  `pbtn flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[color,background-color,transform] duration-[var(--duration-fast)] hover:bg-[var(--state-hover)] active:scale-[0.97] active:duration-[var(--duration-press)] disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent ${
    active
      ? danger
        ? 'text-bad'
        : 'text-accent'
      : 'text-ink-55 hover:text-ink disabled:hover:text-ink-55'
  }`;
