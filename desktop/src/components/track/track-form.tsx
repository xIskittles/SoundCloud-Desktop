import type React from 'react';
import { splitTagInput } from '../../lib/track-edits';

export const FIELD_CLASS =
  'w-full bg-[var(--surface-ctrl)] text-[13.5px] text-ink-90 placeholder:text-ink-25 px-3.5 py-2.5 rounded-xl outline-none focus:bg-[var(--surface-ctrl-hi)] focus-visible:outline-2 focus-visible:outline-accent transition-colors disabled:opacity-60';

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-40">
      {children}
    </span>
  );
}

export function TagPreview({ input }: { input: string }) {
  const tags = splitTagInput(input);
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 -mt-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className="px-2.5 py-1 rounded-full text-[11px] font-medium text-ink-60 bg-[var(--surface-ctrl)]"
        >
          #{tag}
        </span>
      ))}
    </div>
  );
}
