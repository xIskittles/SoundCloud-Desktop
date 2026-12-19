import * as Popover from '@radix-ui/react-popover';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownAZ, ArrowUpDown, Clock, User } from '../../lib/icons';
import { ARRANGE_MODES, type ArrangeMode } from '../../lib/track-order';

const MODE_ICONS: Record<ArrangeMode, React.ReactNode> = {
  reverse: <ArrowUpDown size={14} />,
  title: <ArrowDownAZ size={14} />,
  artist: <User size={14} />,
  duration: <Clock size={14} />,
};

export const ArrangeMenu = React.memo(function ArrangeMenu({
  disabled,
  onArrange,
}: {
  disabled: boolean;
  onArrange: (mode: ArrangeMode) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = disabled ? t('playlist.arrangeWait') : t('playlist.arrange');

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={label}
          aria-label={label}
          className={`inline-flex items-center justify-center w-10 h-10 rounded-xl transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
            open
              ? 'text-ink-95 bg-[var(--surface-ctrl-hi)]'
              : 'text-ink-55 hover:text-ink-95 hover:bg-[var(--surface-ctrl-hi)]'
          }`}
        >
          <ArrowUpDown size={16} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="end"
          className="surface-pop z-50 w-[230px] rounded-xl bg-[var(--surface-pop)] p-1.5 outline-none animate-fade-in"
        >
          <p className="px-3 pt-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-35">
            {t('playlist.arrange')}
          </p>
          {ARRANGE_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setOpen(false);
                onArrange(mode);
              }}
              className="group flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[12.5px] font-medium text-ink-70 transition-colors hover:bg-[var(--surface-pop-hover)] hover:text-ink-95"
            >
              <span className="text-ink-35 transition-colors group-hover:text-accent">
                {MODE_ICONS[mode]}
              </span>
              {t(`playlist.arrange_${mode}`)}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});
