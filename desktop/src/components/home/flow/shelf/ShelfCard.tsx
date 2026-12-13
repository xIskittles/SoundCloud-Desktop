import type { MouseEventHandler, ReactNode } from 'react';
import { Link } from 'react-router-dom';

export const SHELF_CARD_WIDTH = 92;

interface Props {
  scrollKey: string;
  cover: string | null;
  title: string;
  subtitle?: string;
  round?: boolean;
  active?: boolean;
  dimmed?: boolean;
  coverLabel: string;
  onOpen: () => void;
  titleHref?: string;
  subtitleHref?: string;
  onContextMenu?: MouseEventHandler<HTMLDivElement>;
  mark?: Record<string, string>;
  overlay?: ReactNode;
  action?: ReactNode;
}

export function ShelfCard({
  scrollKey,
  cover,
  title,
  subtitle,
  round,
  active,
  dimmed,
  coverLabel,
  onOpen,
  titleHref,
  subtitleHref,
  onContextMenu,
  mark,
  overlay,
  action,
}: Props) {
  return (
    <div
      {...mark}
      data-ui="shelf-card"
      onContextMenu={onContextMenu}
      data-scroll-key={scrollKey}
      style={{ width: SHELF_CARD_WIDTH }}
      className="shrink-0"
    >
      <div className="group/card relative">
        <button
          type="button"
          aria-label={coverLabel}
          onClick={onOpen}
          className={`group relative block aspect-square w-full cursor-pointer overflow-hidden bg-ink/[0.06] outline-none transition-[box-shadow,opacity] focus-visible:ring-2 focus-visible:ring-accent/70 ${
            round ? 'rounded-full' : 'rounded-[8px]'
          } ${active ? 'ring-2 ring-accent' : 'hover:ring-1 hover:ring-ink/20'} ${
            dimmed ? 'opacity-70 hover:opacity-100 focus-visible:opacity-100' : ''
          }`}
        >
          {cover && (
            <img
              src={cover}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className="size-full object-cover"
            />
          )}
          {overlay}
        </button>
        {action}
      </div>
      {titleHref ? (
        <Link
          to={titleHref}
          onClick={(event) => event.stopPropagation()}
          className={`mt-[var(--space-2)] block truncate text-[length:var(--text-body-s)] font-medium text-ink-90 outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/70 ${round ? 'text-center' : ''}`}
        >
          {title}
        </Link>
      ) : (
        <p
          className={`mt-[var(--space-2)] truncate text-[length:var(--text-body-s)] font-medium text-ink-90 ${round ? 'text-center' : ''}`}
        >
          {title}
        </p>
      )}
      {subtitle &&
        (subtitleHref ? (
          <Link
            to={subtitleHref}
            onClick={(event) => event.stopPropagation()}
            className={`block truncate text-[length:var(--text-caption)] text-ink-40 outline-none hover:text-ink-70 focus-visible:ring-2 focus-visible:ring-accent/70 ${round ? 'text-center' : ''}`}
          >
            {subtitle}
          </Link>
        ) : (
          <p
            className={`truncate text-[length:var(--text-caption)] text-ink-40 ${round ? 'text-center' : ''}`}
          >
            {subtitle}
          </p>
        ))}
    </div>
  );
}

export function ShelfAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-scheme="dark"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="absolute left-1.5 top-1.5 flex size-6 cursor-pointer items-center justify-center rounded-full bg-black/60 text-ink-90 opacity-0 outline-none transition-[opacity,background-color,color] duration-150 group-hover/card:opacity-100 hover:bg-black/80 hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent/70"
    >
      {children}
    </button>
  );
}
