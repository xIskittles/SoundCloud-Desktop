import * as Popover from '@radix-ui/react-popover';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, playWhite12, Search, Shuffle, X } from '../../lib/icons';
import type { OfflineSection, SortMode } from './types';

const SORT_MODES: SortMode[] = ['custom', 'recent', 'title', 'artist', 'duration', 'size'];

function sortLabelKey(mode: SortMode, section: OfflineSection): string {
  if (mode === 'custom') {
    if (section === 'likes') return 'offline.sortLiked';
    return section === 'playlists' ? 'offline.sortPlaylist' : 'offline.sortCustom';
  }
  return `offline.sort_${mode}`;
}

const SortMenu = React.memo(function SortMenu({
  section,
  sort,
  onSort,
}: {
  section: OfflineSection;
  sort: SortMode;
  onSort: (mode: SortMode) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex h-9 cursor-pointer items-center gap-2 rounded-[10px] bg-[var(--surface-ctrl)] px-3.5 text-[12px] font-medium text-ink-60 transition-colors hover:bg-[var(--surface-ctrl-hi)] hover:text-ink-90"
        >
          {t('offline.sortLabel')} ·{' '}
          <span className="text-ink-90">{t(sortLabelKey(sort, section))}</span>
          <ChevronDown size={11} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={8}
          align="end"
          className="surface-pop z-50 w-[200px] rounded-xl bg-[var(--surface-pop)] p-1.5 outline-none"
        >
          {SORT_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                onSort(mode);
                setOpen(false);
              }}
              className={`flex w-full cursor-pointer items-center justify-between rounded-[8px] px-3 py-2 text-left text-[12.5px] font-medium transition-colors ${
                sort === mode
                  ? 'bg-[var(--surface-pop-hover)] text-ink-92'
                  : 'text-ink-60 hover:bg-[var(--surface-pop-hover)] hover:text-ink-90'
              }`}
            >
              {t(sortLabelKey(mode, section))}
              {sort === mode && <Check size={12} style={{ color: 'var(--color-accent)' }} />}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
});

/** Тулбар: коллекции, транспорт, поиск, сортировка. */
export const OfflineToolbar = React.memo(function OfflineToolbar({
  section,
  onSection,
  likesCount,
  cachedCount,
  playlistsCount,
  localCount,
  playableCount,
  onPlayAll,
  onShuffle,
  query,
  onQuery,
  sort,
  onSort,
}: {
  section: OfflineSection;
  onSection: (s: OfflineSection) => void;
  likesCount: number;
  cachedCount: number;
  playlistsCount: number;
  localCount: number;
  playableCount: number;
  onPlayAll: () => void;
  onShuffle: () => void;
  query: string;
  onQuery: (q: string) => void;
  sort: SortMode;
  onSort: (mode: SortMode) => void;
}) {
  const { t } = useTranslation();

  const tab = (key: OfflineSection, label: string, count: number) => (
    <button
      type="button"
      onClick={() => onSection(key)}
      className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-[7px] text-[12.5px] font-medium transition-colors whitespace-nowrap ${
        section === key
          ? 'bg-[var(--surface-ctrl-hi)] text-ink-95 [[data-scheme=white]_&]:bg-surface-hi'
          : 'text-ink-55 hover:text-ink-85'
      }`}
    >
      {label}
      <span className="font-mono text-[10.5px] font-medium text-ink-35 tabular-nums">{count}</span>
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-2.5 max-w-full min-w-0">
      <div className="flex max-w-full overflow-x-auto scrollbar-hide gap-0.5 rounded-[11px] bg-[var(--surface-ctrl)] p-[3px]">
        {tab('likes', t('offline.likesTitle'), likesCount)}
        {tab('playlists', t('offline.playlistsTitle'), playlistsCount)}
        {tab('cached', t('offline.cachedTitle'), cachedCount)}
        {tab('local', t('local.tab'), localCount)}
      </div>

      <button
        type="button"
        onClick={onPlayAll}
        disabled={playableCount === 0}
        className="flex h-9 cursor-pointer items-center gap-2 rounded-[11px] bg-accent px-4 text-[12.5px] font-semibold text-accent-contrast transition-colors hover:bg-accent-hover active:translate-y-px disabled:cursor-not-allowed disabled:opacity-35"
      >
        {playWhite12}
        {t('offline.playAll')}
      </button>
      <button
        type="button"
        onClick={onShuffle}
        disabled={playableCount === 0}
        className="flex h-9 cursor-pointer items-center gap-2 rounded-[11px] bg-[var(--surface-ctrl)] px-4 text-[12.5px] font-semibold text-ink-70 transition-colors hover:bg-[var(--surface-ctrl-hi)] hover:text-ink-95 disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Shuffle size={13} />
        {t('offline.shuffle')}
      </button>

      <div className="hidden sm:block flex-1" />

      <label className="flex h-9 w-full min-w-0 sm:w-[220px] items-center gap-2 rounded-[11px] bg-[var(--surface-ctrl)] px-3 text-ink-40 transition-colors focus-within:bg-[var(--surface-ctrl-hi)] focus-within:text-ink-65">
        <Search size={13} strokeWidth={1.8} />
        <input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t('offline.searchPlaceholder')}
          aria-label={t('offline.searchPlaceholder')}
          className="w-full bg-transparent text-[12.5px] font-medium text-ink-90 placeholder:text-ink-30 focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQuery('')}
            aria-label="clear"
            className="flex size-5 flex-none cursor-pointer items-center justify-center rounded-full text-ink-40 hover:bg-ink/[0.08] hover:text-ink-80"
          >
            <X size={11} strokeWidth={2.2} />
          </button>
        )}
      </label>

      <SortMenu section={section} sort={sort} onSort={onSort} />
    </div>
  );
});
