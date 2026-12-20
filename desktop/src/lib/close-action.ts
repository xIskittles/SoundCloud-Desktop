import { useEffect, useState } from 'react';
import { useSettingsStore } from '../stores/settings';
import { trackedInvoke as invoke } from './diagnostics';
import { isAndroid } from './platform';

export interface CloseBehavior {
  quitOnClose: boolean;
  trayAvailable: boolean;
}

function pushCloseAction(quitOnClose: boolean) {
  if (isAndroid()) return Promise.resolve({ quitOnClose: true, trayAvailable: false });
  return invoke<CloseBehavior>('close_action_set', { quitOnClose });
}

export function getCloseBehavior() {
  if (isAndroid()) return Promise.resolve({ quitOnClose: true, trayAvailable: false });
  return invoke<CloseBehavior>('close_action_get');
}

export function useTrayAvailable(): boolean {
  const android = isAndroid();
  const [trayAvailable, setTrayAvailable] = useState(!android);

  useEffect(() => {
    if (android) return;
    getCloseBehavior()
      .then((behavior) => setTrayAvailable(behavior.trayAvailable))
      .catch(() => setTrayAvailable(true));
  }, [android]);

  return android ? false : trayAvailable;
}

export function initCloseAction() {
  if (isAndroid()) return;
  void pushCloseAction(useSettingsStore.getState().closeAction === 'quit').catch(() => {});
  useSettingsStore.subscribe((state, prev) => {
    if (state.closeAction !== prev.closeAction) {
      void pushCloseAction(state.closeAction === 'quit').catch(() => {});
    }
  });
}
