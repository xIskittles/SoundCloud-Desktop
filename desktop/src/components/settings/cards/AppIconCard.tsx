import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppIconUrl } from '../../../lib/app-icon';
import { APP_ICONS, type AppIconId } from '../../../lib/app-icons';
import { ImageIcon } from '../../../lib/icons';
import { isMac } from '../../../lib/platform';
import { useSettingsStore } from '../../../stores/settings';
import { Block, Card } from '../primitives';

export function AppIconCard() {
  const { t } = useTranslation();
  const appIcon = useSettingsStore((s) => s.appIcon);
  const setAppIcon = useSettingsStore((s) => s.setAppIcon);

  return (
    <Card
      title={t('settings.appIcon')}
      desc={t('settings.appIconDesc')}
      info={isMac() ? t('settings.appIconDock') : undefined}
      icon={<ImageIcon size={17} />}
      action={
        <span className="text-[12.5px] text-ink-60">{t(`settings.appIcons.${appIcon}`)}</span>
      }
    >
      <Block>
        <div
          role="radiogroup"
          aria-label={t('settings.appIcon')}
          data-ui="app-icons"
          className="grid grid-cols-3 gap-3 max-w-[360px]"
        >
          {APP_ICONS.map((id) => (
            <AppIconTile
              key={id}
              id={id}
              name={t(`settings.appIcons.${id}`)}
              active={id === appIcon}
              onPick={setAppIcon}
            />
          ))}
        </div>
      </Block>
    </Card>
  );
}

const AppIconTile = memo(function AppIconTile({
  id,
  name,
  active,
  onPick,
}: {
  id: AppIconId;
  name: string;
  active: boolean;
  onPick: (id: AppIconId) => void;
}) {
  const src = useAppIconUrl(id);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      aria-label={name}
      title={name}
      data-ui="app-icon"
      data-active={active}
      onClick={() => onPick(id)}
      className="set-tile items-center gap-2 py-2.5"
    >
      <img
        src={src}
        alt=""
        draggable={false}
        decoding="async"
        className="aspect-square w-14"
      />
      <span className="set-tile-label text-center">{name}</span>
    </button>
  );
});
