import * as Popover from '@radix-ui/react-popover';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Globe, X } from '../../../lib/icons';

const LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'en', name: 'English' },
  { code: 'ru', name: 'Русский' },
  { code: 'es', name: 'Español' },
  { code: 'de', name: 'Deutsch' },
  { code: 'fr', name: 'Français' },
  { code: 'it', name: 'Italiano' },
  { code: 'pt', name: 'Português' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'pl', name: 'Polski' },
  { code: 'uk', name: 'Українська' },
];

interface Props {
  selected: string[];
  onChange: (langs: string[]) => void;
}

export const LanguageFilter = React.memo(function LanguageFilter({ selected, onChange }: Props) {
  const { t } = useTranslation();
  const count = selected.length;

  const toggle = (code: string) => {
    if (selected.includes(code)) onChange(selected.filter((c) => c !== code));
    else onChange([...selected, code]);
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 px-3 h-8 rounded-full bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] transition-colors duration-150 text-[11px] font-medium text-ink-70 hover:text-ink-95 cursor-pointer"
          title={t('soundwave.languages')}
        >
          <Globe size={12} />
          <span className="tabular-nums">
            {count === 0 ? t('soundwave.allLanguages') : `${count} ${t('soundwave.langShort')}`}
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="end"
          className="surface-pop z-50 w-[240px] p-2 rounded-xl bg-[var(--surface-pop)] outline-none"
        >
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-[11px] font-semibold text-ink-60 uppercase tracking-wider">
              {t('soundwave.languages')}
            </span>
            {count > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[10px] text-ink-40 hover:text-ink-80 transition-colors cursor-pointer flex items-center gap-0.5"
              >
                <X size={10} />
                {t('soundwave.clear')}
              </button>
            )}
          </div>
          <div className="max-h-[260px] overflow-y-auto scrollbar-hide mt-1">
            {LANGUAGES.map((l) => {
              const active = selected.includes(l.code);
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => toggle(l.code)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12px] transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'text-ink'
                      : 'text-ink-70 hover:bg-[var(--surface-pop-hover)] hover:text-ink-95'
                  }`}
                  style={active ? { background: 'var(--color-accent-glow)' } : undefined}
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-semibold tabular-nums text-ink-40">
                      {l.code}
                    </span>
                    {l.name}
                  </span>
                  {active && <Check size={12} style={{ color: 'var(--color-accent)' }} />}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});
