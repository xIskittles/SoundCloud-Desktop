import { openUrl } from '@tauri-apps/plugin-opener';
import { useTranslation } from 'react-i18next';
import { GITHUB_OWNER, GITHUB_REPO } from '../../../lib/constants';
import { trackedInvoke } from '../../../lib/diagnostics';
import { helpUrl } from '../../../lib/help-url';
import { Activity, BookOpen, ExternalLink, FolderOpen, LifeBuoy } from '../../../lib/icons';
import { useNetCheckStore } from '../../../lib/net/check';
import { notifyError } from '../../../lib/notify';
import { ActionButton } from '../ActionButton';
import { Card, Row } from '../primitives';

const UPSTREAM_GITHUB_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;

export function HelpCard() {
  const { t, i18n } = useTranslation();

  const revealLog = () => {
    trackedInvoke('diagnostics_reveal_log').catch(() => notifyError(t('settings.helpLogFailed')));
  };

  return (
    <Card title={t('settings.help')} desc={t('settings.helpDesc')} icon={<LifeBuoy size={17} />}>
      <Row title={t('settings.helpErrors')} desc={t('settings.helpErrorsDesc')}>
        <ActionButton
          icon={<BookOpen size={13} />}
          label={t('settings.helpErrorsOpen')}
          onClick={() => openUrl(helpUrl('errors', i18n.language))}
        />
      </Row>
      <Row title={t('settings.helpNetCheck')} desc={t('settings.helpNetCheckDesc')}>
        <ActionButton
          icon={<Activity size={13} />}
          label={t('settings.helpNetCheckOpen')}
          onClick={() => useNetCheckStore.getState().openCheck()}
        />
      </Row>
      <Row title={t('settings.helpLog')} desc={t('settings.helpLogDesc')}>
        <ActionButton
          icon={<FolderOpen size={13} />}
          label={t('settings.helpLogOpen')}
          onClick={revealLog}
        />
      </Row>
      <Row title={t('settings.helpUpstream')} desc={t('settings.helpUpstreamDesc')}>
        <ActionButton
          icon={<ExternalLink size={13} />}
          label={t('settings.helpUpstreamOpen')}
          onClick={() => openUrl(UPSTREAM_GITHUB_URL)}
        />
      </Row>
    </Card>
  );
}
