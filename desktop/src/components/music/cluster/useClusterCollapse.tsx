import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CollapseToggle } from '../../ui/CollapseToggle';

/**
 * Сворачивание блока ИИ-подборок: возвращает состояние и готовую ghost-кнопку
 * с шевроном (кладётся в шапку блока справа).
 */
export function useClusterCollapse() {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const panelId = useId();

  const action = useMemo(
    () => (
      <CollapseToggle
        expanded={!collapsed}
        onToggle={() => setCollapsed((value) => !value)}
        controls={panelId}
        label={
          collapsed
            ? t('soundwave.collapseCluster.expand')
            : t('soundwave.collapseCluster.collapse')
        }
      />
    ),
    [collapsed, panelId, t],
  );

  return { collapsed, action, panelId };
}
