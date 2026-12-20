import i18n from '../i18n';
import { trackedInvoke as invoke } from './diagnostics';
import { isAndroid } from './platform';

function pushLabels() {
  if (isAndroid()) return;
  void invoke('tray_set_labels', {
    labels: {
      show: i18n.t('trayMenu.show'),
      mini: i18n.t('trayMenu.mini'),
      playPause: i18n.t('trayMenu.playPause'),
      prev: i18n.t('trayMenu.prev'),
      next: i18n.t('trayMenu.next'),
      quit: i18n.t('trayMenu.quit'),
    },
  }).catch(() => {});
}

export function initTrayMenu() {
  if (isAndroid()) return;
  pushLabels();
  i18n.on('languageChanged', pushLabels);
}
