import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import { QUALITY_LABEL_KEYS } from '../../../lib/playback-quality';
import { usePlayerStore } from '../../../stores/player';
import { type StreamQuality, useSettingsStore } from '../../../stores/settings';
import { Row, Segmented } from '../primitives';

type PickerQuality = Exclude<StreamQuality, 'uq'>;

const DESC_KEYS: Record<PickerQuality, string> = {
  auto: 'settings.streamQualityAutoDesc',
  sq: 'settings.streamQualitySqDesc',
  hq: 'settings.streamQualityHqDesc',
};

function NowPlayingQuality() {
  const { t } = useTranslation();
  const { quality, source } = usePlayerStore(
    useShallow((s) => ({ quality: s.playbackQuality, source: s.playbackSource })),
  );
  if (!quality) return null;

  return (
    <span
      title={t('settings.streamQualityNow')}
      className="set-chip ml-1 h-5 gap-1.5 px-2 text-[10px] tracking-[0.08em] text-ink-60"
    >
      {t(QUALITY_LABEL_KEYS[quality])}
      {source === 'storage' && <span className="text-mint-ink">{t('player.qualityCDN')}</span>}
    </span>
  );
}

export function StreamQualityPicker() {
  const { t } = useTranslation();
  const chosen = useSettingsStore((s) => s.streamQuality);
  const setStreamQuality = useSettingsStore((s) => s.setStreamQuality);
  const streamQuality: PickerQuality = chosen === 'uq' ? 'hq' : chosen;

  return (
    <Row
      title={
        <>
          {t('settings.streamQuality')}
          <NowPlayingQuality />
        </>
      }
      info={t(DESC_KEYS[streamQuality])}
    >
      <Segmented<PickerQuality>
        value={streamQuality}
        onChange={setStreamQuality}
        options={[
          { id: 'auto', label: t('settings.streamQualityAuto') },
          { id: 'sq', label: t('settings.streamQualitySq') },
          { id: 'hq', label: t('settings.streamQualityHq') },
        ]}
      />
    </Row>
  );
}
