import { ChevronDown } from 'lucide-react';
import type { MouseEventHandler } from 'react';

/**
 * t249: единая кнопка сворачивания блоков (страница трека и др.).
 * Круглая ghost-кнопка 28×28 без бордера; иконка-шеврон поворачивается.
 */
export function CollapseToggle({
  expanded,
  onToggle,
  label,
  controls,
  className = '',
  onClick,
}: {
  expanded: boolean;
  onToggle?: () => void;
  label: string;
  controls?: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={label}
      title={label}
      onClick={onClick ?? onToggle}
      className={`flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink-50 outline-none transition-[color,background-color,transform] duration-150 hover:bg-[var(--state-hover)] hover:text-ink active:bg-[var(--state-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${className}`}
    >
      <ChevronDown
        size={16}
        aria-hidden
        className={`transition-transform duration-150 ${expanded ? '' : 'rotate-180'}`}
      />
    </button>
  );
}
