import { useTranslation } from 'react-i18next';
import { SlidersVertical } from '../../../lib/icons';
import { openSound } from '../../../stores/sound-window';

/**
 * Кнопка эквалайзера в деке: открывает ту же консоль звука, что и кнопка
 * в полосе плеера. Сама консоль живёт в SoundBtn (одна на приложение).
 */
export function DeckEqBtn() {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => openSound('eq')}
      title={t('sound.title')}
      aria-label={t('sound.title')}
      data-ui="deck-eq"
      className="pbtn flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full"
    >
      <SlidersVertical size={14} />
    </button>
  );
}
