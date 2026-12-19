import React from 'react';

export const ActionTile = React.memo(function ActionTile({
  icon,
  title,
  subtitle,
  badge,
  hint,
  footnote,
  accent = false,
  disabled = false,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
  hint?: string;
  footnote?: React.ReactNode;
  accent?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex w-full cursor-pointer items-start gap-3 rounded-xl bg-[var(--surface-ctrl)] px-3 py-3 text-left transition-colors duration-150 hover:bg-[var(--surface-ctrl-hi)] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[var(--surface-ctrl)] disabled:active:scale-100"
    >
      <span
        className={`flex size-9 flex-none items-center justify-center rounded-[10px] transition-colors ${
          accent
            ? 'bg-accent/15 text-accent'
            : 'bg-ink/[0.06] text-ink-70 group-hover:text-ink-95'
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13px] font-semibold text-ink-90">{title}</span>
          {badge && (
            <span className="ml-auto flex-none rounded-full bg-ink/[0.06] px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-ink-55">
              {badge}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-45">{subtitle}</span>
        {footnote && <span className="mt-1.5 block text-[10.5px] text-ink-30">{footnote}</span>}
        {hint && <span className="mt-1.5 block text-[11px] text-amber-200/70">{hint}</span>}
      </span>
    </button>
  );
});
