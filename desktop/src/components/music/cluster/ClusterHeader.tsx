import React from 'react';

interface Props {
  icon: React.ReactNode;
  title: string;
  description?: string;
  index: number;
  /** Правая кнопка шапки (например, сворачивание блока подборок). */
  action?: React.ReactNode;
}

export const ClusterHeader = React.memo(function ClusterHeader({
  icon,
  title,
  action,
}: Props) {
  return (
    <div className="flex items-center gap-2 px-0.5">
      <span className="flex shrink-0 items-center justify-center text-ink-45">{icon}</span>
      <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold tracking-tight text-ink-90">
        {title}
      </h3>
      {action}
    </div>
  );
});
