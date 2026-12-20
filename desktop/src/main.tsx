import { QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErrorScreen } from './components/ui/ErrorScreen';
import { changeAppLanguage } from './i18n';
import { initAppIcon } from './lib/app-icon';
import { initAuthBridge } from './lib/auth-session';
import { setupCacheMaintenance } from './lib/cache';
import { initCloseAction } from './lib/close-action';
import { setServerPorts } from './lib/constants';
import { startDiag } from './lib/diag';
import {
  describeError,
  trackedInvoke as invoke,
  logError,
  reportError,
  setupUiWatchdog,
} from './lib/diagnostics';
import { initEdge } from './lib/edge';
import { isAndroid } from './lib/platform';
import { queryClient } from './lib/query-client';
import { initReloadKeys } from './lib/reload';
import { bootstrapPremium } from './lib/subscription';
import { initUiScale } from './lib/ui-scale';
import './fonts';
import './index.css';
import './theme.css';
import './lib/scproxy';
import { useSettingsStore } from './stores/settings';

// Нативный VSync монитора (без искусственного капа rAF, который на 144/165 Гц
// пропускал каждый второй кадр и делал прокрутку списков «дёрганой» на ~72 FPS).

// Sync language from persisted settings в†’ i18n after tauriStorage rehydration
useSettingsStore.persist.onFinishHydration((state) => {
  if (state.language) {
    void changeAppLanguage(state.language);
  }
});

if (import.meta.env.DEV && !isAndroid()) {
  const script = document.createElement('script');
  script.src = 'https://unpkg.com/react-scan/dist/auto.global.js';
  script.crossOrigin = 'anonymous';
  document.head.appendChild(script);
}

function scheduleAfterFirstPaint(task: () => void) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => task(), { timeout: 1500 });
      } else {
        setTimeout(task, 1);
      }
    });
  });
}

function startDeferredRuntime() {
  const android = isAndroid();
  scheduleAfterFirstPaint(() => {
    setupUiWatchdog();
    void import('./lib/audio');
    void import('./lib/queue-autopilot');
    void import('./lib/scrobble/tracker');
    void import('./lib/host-status').then((m) => m.initHostStatus());
    void import('./lib/own-lyrics').then((m) => m.startOwnLyricsSync());
    if (!android) {
      setupCacheMaintenance();
      void import('./lib/tray');
      void import('./lib/tray-menu').then((m) => m.initTrayMenu());
      void import('./lib/track-sound').then((m) => m.initTrackSound());
      void import('./lib/effects').then((m) => m.initEffects());
      void import('./lib/discord');
      void import('./lib/hotkeys').then((m) => m.initGlobalHotkeys());
      void import('./lib/obs/bridge');
      void import('./lib/perf-probe').then((m) => {
        void m.probeSoftwareRendering();
      });
      void import('./lib/storage-location').then((m) => m.warnIfStorageUnavailable());
    }
  });
}

async function bootstrap() {
  const android = isAndroid();
  await useSettingsStore.persist.rehydrate();
  if (!android) {
    await initUiScale();
  }
  initReloadKeys();

  const settings = useSettingsStore.getState();
  if (!android) {
    startDiag(false);
  }
  await changeAppLanguage(settings.language);
  if (!android) {
    initCloseAction();
    initAppIcon();
  }

  const [staticPort, proxyPort] = await invoke<[number, number]>('get_server_ports').catch(
    () => [0, 0] as [number, number],
  );
  setServerPorts(staticPort, proxyPort);

  // Р’РµСЂРґРёРєС‚ С‚СЂР°РЅСЃРїРѕСЂС‚Р° (РїСЂСЏРјРѕР№ / relay / РІРѕСЂРєРµСЂС‹) вЂ” РґРѕ РїРµСЂРІРѕРіРѕ Р·Р°РїСЂРѕСЃР°,
  // РёРЅР°С‡Рµ Р·Р°Р±Р°РЅРµРЅРЅС‹Р№ СЋР·РµСЂ РїР»Р°С‚РёС‚ С‚Р°Р№РјР°СѓС‚РѕРј РЅР° Р»РѕРіРёРЅРµ.
  await initEdge();

  // Seed the Rust-owned session into the frontend mirror + subscribe to
  // auth:changed before the first render so the shell/login gate is correct.
  await initAuthBridge();

  // В«Р•СЃС‚СЊ Р»Рё РїРѕРґРїРёСЃРєР°?В» вЂ” Сѓ РћР‘РћРРҐ С…РѕСЃС‚РѕРІ СЃСЂР°Р·Сѓ, РґРѕ РїРµСЂРІРѕРіРѕ СЂРµРЅРґРµСЂР°. РџРµСЂРІС‹Р№
  // СЂРµРЅРґРµСЂ РїРѕРґРЅРёРјР°РµС‚ РїР°С‡РєСѓ Р·Р°РїСЂРѕСЃРѕРІ; РµСЃР»Рё premium Рє СЌС‚РѕРјСѓ РјРѕРјРµРЅС‚Сѓ РЅРµРёР·РІРµСЃС‚РµРЅ,
  // РІСЃСЏ РїР°С‡РєР° СѓС…РѕРґРёС‚ РЅР° main, Рё РїСЂРё СЃР»РѕРјР°РЅРЅРѕРј main СЌРєСЂР°РЅ РѕСЃС‚Р°С‘С‚СЃСЏ РїСѓСЃС‚С‹Рј.
  // РћС‚РІРµС‚ РЅСѓР¶РµРЅ РґРѕ РЅРµС‘, РїРѕСЌС‚РѕРјСѓ РґРѕР¶РёРґР°РµРјСЃСЏ (СЃРІРѕР№ РєРѕСЂРѕС‚РєРёР№ Р±СЋРґР¶РµС‚ РІРЅСѓС‚СЂРё).
  await bootstrapPremium();

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ErrorBoundary fullscreen>
          <App />
        </ErrorBoundary>
      </QueryClientProvider>
    </React.StrictMode>,
  );

  void startDeferredRuntime();
}

function startApp() {
  bootstrap().catch((error) => {
    const message = describeError(error);
    logError(`[Boot] ${message}`);
    reportError('unhandled', error, { context: { stage: 'bootstrap' } });
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <ErrorScreen error={new Error(message)} fullscreen />,
    );
  });
}

startApp();
