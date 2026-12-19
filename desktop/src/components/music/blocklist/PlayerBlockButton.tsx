import * as Popover from '@radix-ui/react-popover';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, Loader2 } from '../../../lib/icons';
import type { Track } from '../../../stores/player';
import { Avatar } from '../../ui/Avatar';
import { type BlockTarget, trackTargets } from './targets';
import { useBlockToggle } from './useBlockToggle';

const TargetRow = memo(({ target }: { target: BlockTarget }) => {
  const { t } = useTranslation();
  const { blocked, busy, toggle } = useBlockToggle(target);
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-[var(--surface-pop-hover)]">
      <Avatar src={target.avatar_url} alt={target.name} size={34} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-ink-85">{target.name}</p>
        <p className="text-[10.5px] uppercase tracking-[0.08em] text-ink-30">
          {target.kind === 'artist' ? t('blocklist.kindArtist') : t('blocklist.kindUser')}
        </p>
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={blocked}
        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold transition-colors duration-150 cursor-pointer active:scale-95 disabled:opacity-60 ${
          blocked
            ? 'bg-[var(--surface-ctrl)] text-ink-65 hover:bg-[var(--surface-ctrl-hi)] hover:text-ink'
            : 'bg-rose-500/[0.15] text-rose-300 hover:bg-rose-500/25 hover:text-rose-200'
        }`}
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : !blocked && <Ban size={12} />}
        {blocked ? t('blocklist.unblock') : t('blocklist.block')}
      </button>
    </div>
  );
});

const DEFAULT_TRIGGER =
  'w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 cursor-pointer text-ink-30 hover:text-rose-300 hover:bg-ink/[0.04] data-[state=open]:text-rose-300 data-[state=open]:bg-ink/[0.06]';

export const PlayerBlockButton = memo(
  ({
    track,
    className = DEFAULT_TRIGGER,
    keepSlot = false,
  }: {
    track: Track | null | undefined;
    className?: string;
    keepSlot?: boolean;
  }) => {
    const { t } = useTranslation();
    const targets = useMemo(() => (track ? trackTargets(track) : []), [track]);
    if (targets.length === 0) {
      if (!keepSlot) return null;
      return (
        <button
          type="button"
          disabled
          title={t('blocklist.playerTitle')}
          aria-label={t('blocklist.playerTitle')}
          className={className}
        >
          <Ban size={16} />
        </button>
      );
    }

    return (
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            title={t('blocklist.playerTitle')}
            aria-label={t('blocklist.playerTitle')}
            data-ui="player-block"
            className={className}
          >
            <Ban size={16} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            align="end"
            sideOffset={10}
            collisionPadding={12}
            className="surface-pop z-[200] w-[300px] origin-bottom-right rounded-xl bg-[var(--surface-pop)] p-3 outline-none data-[state=open]:animate-fade-in-up"
          >
            <div className="relative flex items-start gap-2 px-1 pb-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-500/[0.12] text-rose-300">
                <Ban size={14} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-65">
                  {t('blocklist.playerTitle')}
                </p>
                <p className="text-[10.5px] leading-snug text-ink-30">
                  {t('blocklist.playerHint')}
                </p>
              </div>
            </div>
            <div className="relative space-y-0.5">
              {targets.map((target) => (
                <TargetRow key={`${target.kind}:${target.id}`} target={target} />
              ))}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    );
  },
);
