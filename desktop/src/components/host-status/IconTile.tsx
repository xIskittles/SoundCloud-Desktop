import type { ReactNode } from 'react';

export function IconTile({ children }: { children: ReactNode }) {
  return (
    <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4 bg-[var(--surface-ctrl)]">
      {children}
    </div>
  );
}
