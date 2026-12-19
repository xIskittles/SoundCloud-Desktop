export const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-[12.5px] font-semibold cursor-pointer bg-accent text-accent-contrast transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-40 disabled:cursor-not-allowed';

export const QUIET_BUTTON =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold cursor-pointer bg-[var(--surface-ctrl)] text-ink-75 transition-colors hover:bg-[var(--surface-ctrl-hi)] hover:text-ink-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-40 disabled:cursor-not-allowed';

export type Tone = 'busy' | 'ok' | 'warn' | 'bad' | 'idle';

export const TONE_CLASS: Record<Tone, string> = {
  busy: 'bg-accent/15 text-[var(--color-accent)]',
  ok: 'bg-emerald-500/15 text-emerald-500',
  warn: 'bg-amber-500/15 text-amber-500',
  bad: 'bg-red-500/15 text-red-500',
  idle: 'bg-[var(--surface-ctrl)] text-ink-50',
};
