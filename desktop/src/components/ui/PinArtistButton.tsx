import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import { MapPin } from '../../lib/icons';
import { type SidebarPinnedArtist, useSettingsStore } from '../../stores/settings';

export function PinArtistButton({ artist }: { artist: SidebarPinnedArtist }) {
  const { t } = useTranslation();
  const { pinned, pinArtist, unpinArtist, refreshPinnedArtist } = useSettingsStore(
    useShallow((s) => ({
      pinned: s.pinnedArtists.find((item) => item.id === artist.id),
      pinArtist: s.pinArtist,
      unpinArtist: s.unpinArtist,
      refreshPinnedArtist: s.refreshPinnedArtist,
    })),
  );

  const { id, name, avatarUrl, path } = artist;
  const stale =
    !!pinned && (pinned.name !== name || pinned.avatarUrl !== avatarUrl || pinned.path !== path);

  useEffect(() => {
    if (stale) refreshPinnedArtist({ id, name, avatarUrl, path });
  }, [stale, refreshPinnedArtist, id, name, avatarUrl, path]);

  const toggle = useCallback(() => {
    if (pinned) {
      unpinArtist(id);
      toast.success(t('sidebar.artistUnpinned'));
      return;
    }
    pinArtist({ id, name, avatarUrl, path });
    toast.success(t('sidebar.artistPinned'));
  }, [pinned, unpinArtist, pinArtist, id, name, avatarUrl, path, t]);

  const label = pinned ? t('sidebar.unpinArtist') : t('sidebar.pinArtist');

  return (
    <button
      type="button"
      onClick={toggle}
      title={label}
      aria-label={label}
      aria-pressed={!!pinned}
      className={`inline-flex items-center gap-1.5 h-11 px-5 rounded-full text-[12px] font-medium transition-colors duration-200 ease-[var(--ease-apple)] cursor-pointer ${
        pinned
          ? 'bg-accent/15 text-accent hover:bg-accent/20'
          : 'bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] text-ink-55 hover:text-ink-85'
      }`}
    >
      <MapPin size={15} />
      {pinned ? t('sidebar.pinnedArtist') : t('sidebar.pinArtistShort')}
    </button>
  );
}
