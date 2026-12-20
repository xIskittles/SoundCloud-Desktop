import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const DESKTOP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = resolve(DESKTOP_ROOT, '..');
const SRC_ROOT = join(DESKTOP_ROOT, 'src');
const TAURI_ROOT = join(DESKTOP_ROOT, 'src-tauri');

let hooksInstalled = false;
interface AndroidTestCtrl {
  writtenFiles: Array<{ path: string; bytes: Uint8Array }>;
  removedFiles: string[];
  invokedCommands: Array<{ cmd: string; args: unknown }>;
  edgeFetchHandler: ((url: string, init?: RequestInit) => Promise<Response>) | null;
  createdAudioElements: Array<Record<string, unknown>>;
  reset(): void;
}
const androidTestCtrl: AndroidTestCtrl = {
  writtenFiles: [],
  removedFiles: [],
  invokedCommands: [],
  edgeFetchHandler: null,
  createdAudioElements: [],
  reset() {
    this.writtenFiles.length = 0;
    this.removedFiles.length = 0;
    this.invokedCommands.length = 0;
    this.edgeFetchHandler = null;
  },
};
(globalThis as Record<string, unknown>).__SCD_ANDROID_TEST_CTRL__ = androidTestCtrl;

function ensureTsHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  (globalThis as Record<string, unknown>).__APP_VERSION__ ??= '9.1.0';
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('.css')) {
        return { url: 'virtual:empty-css', shortCircuit: true };
      }
      if (specifier === 'sonner') {
        return { url: 'virtual:sonner', shortCircuit: true };
      }
      if (specifier.startsWith('@tauri-apps/')) {
        return { url: `virtual:tauri:${encodeURIComponent(specifier)}`, shortCircuit: true };
      }
      if (specifier.endsWith('/i18n') || specifier === '../i18n' || specifier === '../../i18n') {
        return { url: 'virtual:app-i18n', shortCircuit: true };
      }
      if (specifier.endsWith('/tauri-storage') || specifier === '../lib/tauri-storage') {
        return { url: 'virtual:tauri-storage', shortCircuit: true };
      }
      if (
        (specifier.endsWith('/lib/diagnostics') ||
          specifier === './diagnostics' ||
          specifier === '../lib/diagnostics') &&
        context.parentURL?.includes('/src/')
      ) {
        return { url: 'virtual:diagnostics', shortCircuit: true };
      }
      if (
        (specifier.endsWith('/lib/edge') ||
          specifier === './edge' ||
          specifier === '../edge' ||
          specifier === '../lib/edge') &&
        context.parentURL?.includes('/src/')
      ) {
        return { url: 'virtual:edge', shortCircuit: true };
      }
      if (
        (specifier.endsWith('/lib/api') || specifier === '../lib/api' || specifier === './api') &&
        context.parentURL?.includes('/src/')
      ) {
        return { url: 'virtual:api', shortCircuit: true };
      }
      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        !/\.[a-z]+$/i.test(specifier) &&
        context.parentURL?.startsWith('file:')
      ) {
        const base = resolve(dirname(fileURLToPath(context.parentURL)), specifier);
        for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
          if (existsSync(base + ext)) {
            return nextResolve(pathToFileURL(base + ext).href, context);
          }
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'virtual:empty-css') {
        return { format: 'module', shortCircuit: true, source: 'export default {};' };
      }
      if (url === 'virtual:sonner') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'const fn = () => "toast-id"; export const toast = Object.assign(fn, { success: fn, error: fn, warning: fn, info: fn, dismiss: () => {} });',
        };
      }
      if (url === 'virtual:app-i18n') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            "export default { t: (k) => k, language: 'en' }; export const changeAppLanguage = async () => {};",
        };
      }
      if (url.startsWith('virtual:tauri:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_ANDROID_TEST_CTRL__;
            export const invoke = async (cmd, args) => { ctrl().invokedCommands.push({ cmd, args }); return null; };
            export const convertFileSrc = (p) => 'http://asset.localhost/' + p.replace(/^\\/+/, '');
            export const listen = async () => () => {};
            export const emit = async () => {};
            export const openUrl = async () => {};
            export const getCurrentWindow = () => ({ label: 'main' });
            export const appDataDir = async () => '/mock/appdata';
            export const appCacheDir = async () => '/mock/appcache';
            export const join = async (...p) => p.join('/');
            export const BaseDirectory = { AppData: 1, AppCache: 2 };
            export const exists = async () => false;
            export const readDir = async () => [];
            export const readFile = async () => new Uint8Array();
            export const readTextFile = async () => '';
            export const writeTextFile = async () => {};
            export const writeFile = async (path, bytes) => { ctrl().writtenFiles.push({ path, bytes }); };
            export const mkdir = async () => {};
            export const remove = async (path) => { ctrl().removedFiles.push(path); };
            export const rename = async () => {};
            export const stat = async () => ({ size: 0 });
          `,
        };
      }
      if (url === 'virtual:tauri-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const tauriStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
            export const createThrottledJsonStorage = () => ({
              getItem: async () => null,
              setItem: () => {},
              removeItem: () => {},
            });
          `,
        };
      }
      if (url === 'virtual:diagnostics') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_ANDROID_TEST_CTRL__;
            export const trackedInvoke = async (cmd, args) => { ctrl().invokedCommands.push({ cmd, args }); return null; };
            export const reportError = () => {};
            export const logInfo = () => {};
            export const logError = () => {};
            export const newTraceId = () => 'trace-1';
            export const onDiagQueueFull = () => {};
            export const reportRequestFailure = () => {};
            export const setupUiWatchdog = () => {};
            export const describeError = (e) => String(e ?? '');
            export const logHttpError = () => {};
            export const logHttpFailure = () => {};
            export const trackAsync = async (_name, fn) => await fn();
          `,
        };
      }
      if (url === 'virtual:edge') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export class EdgeTransportError extends Error {}
            export class EdgeUnreachableError extends Error {}
            export const initEdge = () => {};
            export const tierOf = () => 'direct';
            export const edgeProbe = async () => ({ kind: 'unreachable' });
            export const edgeFetch = async (url, init) => {
              const handler = globalThis.__SCD_ANDROID_TEST_CTRL__?.edgeFetchHandler;
              if (handler) return await handler(url, init);
              return new Response(new Uint8Array([1, 2, 3, 4]), {
                status: 200,
                headers: { 'content-type': 'audio/mp4' },
              });
            };
          `,
        };
      }
      if (url === 'virtual:api') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export class ApiError extends Error {
              constructor(status, code = '', message = '') {
                super(message || ('HTTP ' + status));
                this.status = status;
                this.code = code;
              }
            }
            export const isRefreshPending = () => false;
            export const getSessionId = () => 'android-test-session';
            export const setSessionId = () => {};
            export const fetchWithAuthFallback = async () => new Response(null, { status: 200 });
            export const requestedQuality = () => 'hq';
            export const wantsUpgrade = () => false;
            export const streamFallbackUrls = (urn) => ['https://api.example/stream/' + encodeURIComponent(urn)];
            export const downloadFallbackUrls = (urn) => ['https://api.example/download/' + encodeURIComponent(urn)];
            export const buildStorageUrls = (urn) => ['https://api.example/storage/' + encodeURIComponent(urn)];
            export const resolveTrackFromStreaming = async () => { throw new Error('stub'); };
            export const api = async () => ({});
            export const apiRequest = api;
          `,
        };
      }
      if (url.startsWith('file:') && (url.endsWith('.tsx') || url.endsWith('.ts'))) {
        const filePath = fileURLToPath(url);
        if (filePath.startsWith(SRC_ROOT)) {
          const raw = readFileSync(filePath, 'utf8');
          const transpiled = ts
            .transpileModule(raw, {
              fileName: filePath,
              compilerOptions: {
                jsx: ts.JsxEmit.ReactJSX,
                module: ts.ModuleKind.ESNext,
                target: ts.ScriptTarget.ES2022,
              },
            })
            .outputText.replace(/\bimport\.meta\.env\b/g, '({ DEV: false, PROD: true })');
          return { format: 'module', shortCircuit: true, source: transpiled };
        }
      }
      return nextLoad(url, context);
    },
  });
}

function readRel(base: string, rel: string): string {
  return readFileSync(join(base, rel), 'utf8');
}

function parseIniSection(toml: string, sectionHeader: string): string {
  const escaped = sectionHeader.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`^\\[${escaped}\\]\\s*$([\\s\\S]*?)(?=^\\[|\\Z)`, 'm').exec(toml);
  return match?.[1] ?? '';
}

function collectSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) return collectSources(p);
    return /\.tsx?$/.test(entry.name) ? [p] : [];
  });
}

function coversAppData(pattern: string, file: string): boolean {
  const path = `$APPDATA/${file}`;
  if (pattern.endsWith('/**')) return path.startsWith(pattern.slice(0, -2));
  const parts = pattern.split('*').map((part) => part.replace(/[.$^+?()[\]{}|\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('[^/]*')}$`).test(path);
}

describe('Android isolation: Rust Cargo.toml & src-tauri cfg gating', () => {
  test('Cargo.toml gates desktop-only crates and keyring under cfg(not(target_os = "android"))', () => {
    const cargo = readRel(TAURI_ROOT, 'Cargo.toml');
    const baseDeps = parseIniSection(cargo, 'dependencies');
    const nonAndroidDeps = parseIniSection(
      cargo,
      `target.'cfg(not(target_os = "android"))'.dependencies`,
    );
    const nonWinNonAndroidDeps = parseIniSection(
      cargo,
      `target.'cfg(all(not(windows), not(target_os = "android")))'.dependencies`,
    );

    assert.ok(baseDeps.includes('tauri = '), 'base tauri dependency must stay in [dependencies]');
    assert.equal(
      /tray-icon|macos-private-api/.test(baseDeps),
      false,
      'desktop tauri features must not be unconditional',
    );
    assert.match(nonAndroidDeps, /tauri\s*=\s*\{[^}]*tray-icon/);
    assert.match(nonAndroidDeps, /tauri\s*=\s*\{[^}]*macos-private-api/);

    const desktopOnlyCrates = [
      'discord-rich-presence',
      'tauri-plugin-global-shortcut',
      'tauri-plugin-single-instance',
      'tauri-plugin-updater',
      'souvlaki',
      'ffmpeg-sidecar',
      'warp',
      'cpal',
      'rodio',
      'symphonia',
      'biquad',
      'signalsmith-stretch',
      'rustfft',
      'ogg',
      'audiopus',
      'if-addrs',
      'pay-card',
      'call-client',
      'decrypt-client',
      'voice-audio',
      'voice-chat',
      'voice-engine',
      'voice-models',
      'voice-nlu',
      'voice-resolve',
      'sc-chat',
    ];

    for (const crate of desktopOnlyCrates) {
      const re = new RegExp(`^${crate}\\s*=`, 'm');
      assert.equal(
        re.test(baseDeps),
        false,
        `${crate} must not be in unconditional [dependencies]`,
      );
      assert.equal(
        re.test(nonAndroidDeps),
        true,
        `${crate} must be gated under cfg(not(target_os = "android"))`,
      );
    }

    assert.equal(/^keyring\s*=/m.test(baseDeps), false);
    assert.equal(
      cargo.includes(`[target.'cfg(not(windows))'.dependencies]`),
      false,
      'keyring must not use cfg(not(windows)) without excluding android',
    );
    assert.match(nonWinNonAndroidDeps, /^keyring\s*=/m);
  });

  test('build.rs, lib.rs, app/*, auth/mod.rs, network/server.rs, and desktop modules gate properly for Android', () => {
    const buildRs = readRel(TAURI_ROOT, 'build.rs');
    assert.match(buildRs, /target_os\s*==\s*"windows"/);
    assert.match(buildRs, /WindowsAttributes/);

    const libRs = readRel(TAURI_ROOT, 'src/lib.rs');
    assert.match(libRs, /#\[cfg_attr\(mobile,\s*tauri::mobile_entry_point\)\]\s*pub fn run\(\)/);

    for (const modName of [
      'audio',
      'chat',
      'discord',
      'local_library',
      'obs',
      'pay_card',
      'track_cache',
      'upload',
      'video_cache',
      'voice',
    ]) {
      assert.match(
        libRs,
        new RegExp(`#\\[cfg\\(not\\(target_os\\s*=\\s*"android"\\)\\)\\]\\s*mod\\s+${modName};`),
        `lib.rs must gate mod ${modName} with #[cfg(not(target_os = "android"))]`,
      );
    }

    assert.match(
      libRs,
      /#\[cfg\(target_os\s*=\s*"android"\)\]\s*let\s*\(static_port,\s*proxy_port\)\s*=\s*\(0u16,\s*0u16\)/,
    );
    assert.match(libRs, /#\[cfg\(target_os\s*=\s*"android"\)\]\s*app::diagnostics::init_for_app/);
    assert.match(
      libRs,
      /#\[cfg\(target_os\s*=\s*"android"\)\]\s*let builder = builder\.invoke_handler/,
    );

    const appMod = readRel(TAURI_ROOT, 'src/app/mod.rs');
    assert.match(appMod, /#\[cfg\(target_os\s*=\s*"android"\)\]\s*mod\s+android_stubs;/);
    for (const modName of [
      'app_icon',
      'autostart',
      'close_action',
      'desktop_wallpaper',
      'hotkeys',
      'popover',
      'render_mode',
      'storage',
      'taskbar',
      'tray',
      'updater',
      'visibility',
      'webview_data',
    ]) {
      assert.match(
        appMod,
        new RegExp(`#\\[cfg\\(not\\(target_os\\s*=\\s*"android"\\)\\)\\]\\s*pub mod ${modName};`),
        `app/mod.rs must gate pub mod ${modName}`,
      );
    }

    const navRs = readRel(TAURI_ROOT, 'src/app/navigation.rs');
    assert.match(
      navRs,
      /#\[cfg\(target_os\s*=\s*"android"\)\][\s\S]*?"http"\s*\|\s*"https"[\s\S]*?"tauri\.localhost"/,
    );
    assert.match(
      navRs,
      /#\[cfg\(not\(target_os\s*=\s*"android"\)\)\]\s*if webview\.label\(\)\s*==\s*crate::pay_card::page::LABEL/,
    );
    assert.match(navRs, /#\[cfg\(dev\)\]/);

    const diagRs = readRel(TAURI_ROOT, 'src/app/diagnostics.rs');
    assert.match(diagRs, /#\[cfg\(target_os\s*=\s*"android"\)\][\s\S]*?ANDROID_LOG_DIR/);
    assert.match(diagRs, /app_log_dir\(\)/);
    assert.match(
      diagRs,
      /#\[cfg\(all\(not\(target_os\s*=\s*"macos"\),\s*not\(target_os\s*=\s*"android"\)\)\)\][\s\S]*?dirs::data_local_dir\(\)/,
    );

    const authRs = readRel(TAURI_ROOT, 'src/auth/mod.rs');
    assert.match(
      authRs,
      /#\[cfg\(not\(target_os\s*=\s*"android"\)\)\][\s\S]*?AudioState[\s\S]*?voice::star_changed/,
    );
    assert.match(
      authRs,
      /#\[cfg\(not\(target_os\s*=\s*"android"\)\)\]\s*crate::track_cache::premium_changed/,
    );

    const serverRs = readRel(TAURI_ROOT, 'src/network/server.rs');
    assert.match(serverRs, /pub fn get_server_ports/);
    assert.match(serverRs, /#\[cfg\(not\(target_os\s*=\s*"android"\)\)\]\s*pub async fn start_all/);

    const desktopModuleFiles = [
      'src/audio/mod.rs',
      'src/discord/mod.rs',
      'src/pay_card/mod.rs',
      'src/track_cache/mod.rs',
      'src/voice/mod.rs',
      'src/local_library/mod.rs',
      'src/upload/mod.rs',
      'src/chat/mod.rs',
      'src/chat/keychain.rs',
      'src/obs/mod.rs',
      'src/obs/server.rs',
      'src/video_cache/mod.rs',
      'src/video_cache/server.rs',
      'src/network/proxy_server.rs',
      'src/network/static_server.rs',
    ];
    for (const rel of desktopModuleFiles) {
      const content = readRel(TAURI_ROOT, rel);
      assert.match(
        content,
        /not\(target_os\s*=\s*"android"\)/,
        `${rel} must gate desktop code with not(target_os = "android")`,
      );
    }

    const systemProxyRs = readRel(TAURI_ROOT, 'src/network/system_proxy.rs');
    assert.match(systemProxyRs, /target_os\s*=\s*"android"/);
  });
});

describe('Android config, capabilities (Windows-safe fs:scope parity), CSP & gen/android', () => {
  test('tauri.conf.json, tauri.android.conf.json, capabilities/default.json, mobile.json & dev/remote.json', () => {
    const desktopConf = JSON.parse(readRel(TAURI_ROOT, 'tauri.conf.json')) as {
      app: { security: { csp: Record<string, string> } };
    };
    const connectSrc = desktopConf.app.security.csp['connect-src'];
    assert.ok(
      connectSrc.includes('https://*.supabase.co'),
      'Desktop CSP must allow Supabase HTTPS',
    );
    assert.ok(connectSrc.includes('wss://*.supabase.co'), 'Desktop CSP must allow Supabase WSS');
    assert.equal(
      /(?:^|\s)(?:https:|\*)(?:\s|$)/.test(connectSrc),
      false,
      'Desktop CSP must not open broad wildcard https: or *',
    );

    const androidConf = JSON.parse(readRel(TAURI_ROOT, 'tauri.android.conf.json')) as {
      app: {
        macOSPrivateApi: boolean;
        windows: Array<{
          visible?: boolean;
          decorations?: boolean;
          minWidth?: number;
          minHeight?: number;
        }>;
        security: {
          assetProtocol?: { enable?: boolean; scope?: string[] };
          csp: Record<string, string>;
        };
      };
      bundle: { targets: string; android: { minSdkVersion: number } };
    };
    assert.equal(androidConf.app.macOSPrivateApi, false);
    assert.equal(androidConf.app.windows[0].visible, true);
    assert.equal(androidConf.app.windows[0].decorations, true);
    assert.equal(androidConf.app.windows[0].minWidth, undefined);
    assert.equal(androidConf.app.windows[0].minHeight, undefined);
    assert.equal(androidConf.bundle.targets, 'all');
    assert.equal(androidConf.bundle.android.minSdkVersion, 24);
    assert.equal(androidConf.app.security.assetProtocol?.enable, true);
    assert.ok(
      androidConf.app.security.assetProtocol?.scope?.includes(
        '$APPCACHE/android-current-track*.m4a',
      ),
      'tauri.android.conf.json assetProtocol.scope must allow $APPCACHE/android-current-track*.m4a',
    );
    assert.ok(androidConf.app.security.csp['connect-src'].includes('https:'));
    assert.ok(androidConf.app.security.csp['connect-src'].includes('wss:'));
    assert.ok(androidConf.app.security.csp['media-src'].includes('http://asset.localhost'));

    // Windows-safe fs:scope parity across default.json, dev/remote.json & mobile.json
    const discoveredStores = new Set<string>();
    for (const filePath of collectSources(SRC_ROOT)) {
      const text = readFileSync(filePath, 'utf8');
      if (text.includes('tauri-storage')) {
        for (const m of text.matchAll(/name:\s*'([^']+)',[^}]{0,160}?storage:/gs)) {
          discoveredStores.add(`${m[1]}.json`);
        }
        for (const m of text.matchAll(/const [A-Z_]+_KEY = '([^']+)'/g)) {
          discoveredStores.add(`${m[1]}.json`);
        }
      }
      if (text.includes('BaseDirectory.AppData')) {
        for (const m of text.matchAll(/= '([\w./-]+\.json)'/g)) discoveredStores.add(m[1]);
      }
    }
    assert.ok(discoveredStores.has('sc-sync.json'), 'sc-sync.json store must be discovered');

    for (const capRel of [
      'capabilities/default.json',
      'dev/remote.json',
      'capabilities/mobile.json',
    ]) {
      const cap = JSON.parse(readRel(TAURI_ROOT, capRel)) as {
        platforms?: string[];
        windows: string[];
        permissions: Array<
          | string
          | { identifier: string; allow?: Array<{ path: string }>; deny?: Array<{ path: string }> }
        >;
      };
      const fsScope = cap.permissions.find(
        (
          p,
        ): p is {
          identifier: string;
          allow?: Array<{ path: string }>;
          deny?: Array<{ path: string }>;
        } => typeof p === 'object' && p.identifier === 'fs:scope',
      );
      assert.ok(fsScope, `${capRel} must declare fs:scope`);
      const allow = (fsScope.allow ?? []).map((x) => x.path);
      const deny = (fsScope.deny ?? []).map((x) => x.path);

      for (const storeFile of discoveredStores) {
        assert.ok(
          allow.some((pat) => coversAppData(pat, storeFile)),
          `${capRel} must allow ${storeFile}`,
        );
      }

      for (const denied of [
        '$APPDATA/sc-auth.json',
        '$APPDATA/chat',
        '$APPDATA/chat/**',
        '$APPDATA/chat-dev',
        '$APPDATA/chat-dev/**',
      ]) {
        assert.ok(deny.includes(denied), `${capRel} must deny ${denied}`);
      }

      if (capRel === 'capabilities/mobile.json') {
        assert.deepEqual(cap.windows, ['main']);
        assert.ok(cap.platforms?.includes('android'));
        assert.ok(allow.includes('$APPCACHE/android-current-track.m4a'));
        assert.ok(allow.includes('$APPCACHE/android-current-track*.m4a'));
      }
      if (capRel === 'capabilities/mobile.json' || capRel === 'dev/remote.json') {
        assert.ok(
          allow.includes('$APPCACHE/android-current-track*.m4a'),
          `${capRel} must allow $APPCACHE/android-current-track*.m4a`,
        );
        const mkdirPerm = cap.permissions.find(
          (p): p is { identifier: string; allow?: Array<{ path: string }> } =>
            typeof p === 'object' && p.identifier === 'fs:allow-mkdir',
        );
        assert.ok(
          mkdirPerm?.allow?.some((x) => x.path === '$APPCACHE'),
          `${capRel} fs:allow-mkdir must allow $APPCACHE`,
        );
      }
    }
  });

  test('gen/android Gradle project, AndroidManifest, MainActivity & network_security_config', () => {
    const requiredFiles = [
      'gen/android/settings.gradle',
      'gen/android/build.gradle.kts',
      'gen/android/gradle.properties',
      'gen/android/app/build.gradle.kts',
      'gen/android/app/tauri.build.gradle.kts',
      'gen/android/app/tauri.properties',
      'gen/android/app/proguard-rules.pro',
      'gen/android/app/src/main/AndroidManifest.xml',
      'gen/android/app/src/main/java/com/soundcloud/desktop/MainActivity.kt',
      'gen/android/app/src/main/res/xml/network_security_config.xml',
    ];
    for (const rel of requiredFiles) {
      assert.equal(existsSync(join(TAURI_ROOT, rel)), true, `Missing ${rel}`);
    }

    const manifest = readRel(TAURI_ROOT, 'gen/android/app/src/main/AndroidManifest.xml');
    assert.match(manifest, /android\.permission\.INTERNET/);
    assert.match(manifest, /android\.permission\.WAKE_LOCK/);
    assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
    assert.match(manifest, /android:launchMode="singleTask"/);
    assert.match(manifest, /android:scheme="sc"\s+android:host="auth"/);
    assert.equal(
      manifest.includes('FOREGROUND_SERVICE_MEDIA_PLAYBACK'),
      false,
      'Must not declare dead FOREGROUND_SERVICE_MEDIA_PLAYBACK without a Service class',
    );

    const mainActivity = readRel(
      TAURI_ROOT,
      'gen/android/app/src/main/java/com/soundcloud/desktop/MainActivity.kt',
    );
    assert.match(mainActivity, /class MainActivity : TauriActivity\(\)/);
    assert.match(mainActivity, /#08080A/i);
    assert.match(mainActivity, /setDecorFitsSystemWindows/);

    const appGradle = readRel(TAURI_ROOT, 'gen/android/app/build.gradle.kts');
    assert.match(appGradle, /applicationId = "com\.soundcloud\.desktop"/);
    assert.match(appGradle, /apply\(from = "tauri\.build\.gradle\.kts"\)/);

    const settingsGradle = readRel(TAURI_ROOT, 'gen/android/settings.gradle');
    assert.match(settingsGradle, /include ':app'/);
    assert.match(settingsGradle, /tauri\.settings\.gradle/);

    const netSec = readRel(
      TAURI_ROOT,
      'gen/android/app/src/main/res/xml/network_security_config.xml',
    );
    assert.match(netSec, /cleartextTrafficPermitted="false"/);
    assert.match(netSec, /tauri\.localhost/);
    assert.match(netSec, /ipc\.localhost/);

    // Pre-API-26 mipmap launcher fallbacks (mdpi..xxxhdpi)
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const icon of ['ic_launcher.png', 'ic_launcher_round.png']) {
        const rel = `gen/android/app/src/main/res/mipmap-${density}/${icon}`;
        assert.equal(existsSync(join(TAURI_ROOT, rel)), true, `Missing pre-API-26 fallback ${rel}`);
      }
    }
  });
});

describe('Frontend Android runtime isolation, Vite entries & build docs', () => {
  test('platform.ts: isAndroid() detects Android UA / seam and excludes isLinux()', async () => {
    ensureTsHooks();
    const g = globalThis as Record<string, unknown>;
    const prevNav = g.navigator;
    const prevFlag = g.__SCD_ANDROID__;

    try {
      const platform = await import(pathToFileURL(join(SRC_ROOT, 'lib/platform.ts')).href);

      g.__SCD_ANDROID__ = false;
      Object.defineProperty(globalThis, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
          platform: 'Linux armv8l',
        },
        configurable: true,
      });
      assert.equal(platform.isAndroid(), true);
      assert.equal(platform.isMobile(), true);
      assert.equal(platform.isLinux(), false, 'Android WebView UA must NOT match isLinux()');

      Object.defineProperty(globalThis, 'navigator', {
        value: {
          userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
          platform: 'Linux x86_64',
        },
        configurable: true,
      });
      assert.equal(platform.isAndroid(), false);
      assert.equal(platform.isLinux(), true);

      g.__SCD_ANDROID__ = true;
      assert.equal(platform.isAndroid(), true);
      assert.equal(platform.isLinux(), false);
    } finally {
      if (prevFlag === undefined) delete g.__SCD_ANDROID__;
      else g.__SCD_ANDROID__ = prevFlag;
      if (prevNav === undefined) delete g.navigator;
      else Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
    }
  });

  test('asset-url.ts & scproxy.ts: Android bypasses scproxy and whitelists Supabase / syncBaseOrigin', async () => {
    ensureTsHooks();
    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;

    try {
      const assetUrl = await import(pathToFileURL(join(SRC_ROOT, 'lib/asset-url.ts')).href);
      const constants = await import(pathToFileURL(join(SRC_ROOT, 'lib/constants.ts')).href);

      constants.setServerPorts(18000, 18001);
      g.__SCD_ANDROID__ = false;

      // Desktop whitelists supabase.co and dynamic syncBaseOrigin
      assert.equal(
        assetUrl.isWhitelistedAssetUrl('https://xyz.supabase.co/rest/v1/sync_likes'),
        true,
      );
      assetUrl.setSyncBaseOrigin('http://192.168.1.50:54321/rest/v1');
      assert.equal(
        assetUrl.isWhitelistedAssetUrl('http://192.168.1.50:54321/rest/v1/sync_likes'),
        true,
      );
      assetUrl.setSyncBaseOrigin(null);

      // Android bypasses scproxy even if ports are nonzero
      g.__SCD_ANDROID__ = true;
      const sampleImg = 'https://i1.sndcdn.com/artworks-abc-large.jpg';
      assert.equal(assetUrl.toScproxyUrl(sampleImg), sampleImg);
      assert.equal(assetUrl.toImageCacheUrl(sampleImg), sampleImg);
      assert.equal(assetUrl.proxiedAssetUrl(sampleImg), sampleImg);

      const scproxySrc = readRel(SRC_ROOT, 'lib/scproxy.ts');
      assert.match(scproxySrc, /if\s*\(\s*!isAndroid\(\)/);
    } finally {
      if (prevFlag === undefined) delete g.__SCD_ANDROID__;
      else g.__SCD_ANDROID__ = prevFlag;
    }
  });

  test('main.tsx & desktop-only libs gate on isAndroid(); audio-android, vite.config & ANDROID_BUILD.md', () => {
    const mainTsx = readRel(SRC_ROOT, 'main.tsx');
    assert.match(mainTsx, /isAndroid/);
    assert.match(mainTsx, /if\s*\(!android\)\s*\{\s*await initUiScale\(\)/);
    assert.match(mainTsx, /if\s*\(!android\)\s*\{\s*startDiag\(false\)/);
    assert.match(mainTsx, /if\s*\(!android\)\s*\{\s*initCloseAction\(\);\s*initAppIcon\(\);/);
    assert.match(mainTsx, /if\s*\(!android\)\s*\{\s*setupCacheMaintenance\(\)/);
    assert.match(mainTsx, /import\.meta\.env\.DEV\s*&&\s*!isAndroid\(\)/);

    const gatedLibs = [
      'lib/close-action.ts',
      'lib/app-icon.ts',
      'lib/ui-scale.ts',
      'lib/diag.ts',
      'lib/cache.ts',
      'lib/discord.ts',
      'lib/tray.ts',
      'lib/tray-menu.ts',
      'lib/window.ts',
      'lib/hotkeys/runtime.ts',
      'lib/obs/bridge.ts',
    ];
    for (const rel of gatedLibs) {
      const src = readRel(SRC_ROOT, rel);
      assert.match(src, /isAndroid\(\)/, `${rel} must guard desktop behavior with isAndroid()`);
    }

    const audioAndroid = readRel(SRC_ROOT, 'lib/audio-android.ts');
    assert.match(audioAndroid, /edgeFetch/);
    assert.match(audioAndroid, /x-session-id/);
    assert.match(audioAndroid, /android-current-track/);
    assert.match(audioAndroid, /revokeActiveBlob/);
    assert.match(audioAndroid, /navigator\.mediaSession/);

    const viteCfg = readRel(DESKTOP_ROOT, 'vite.config.ts');
    assert.match(viteCfg, /main:\s*["']index\.html["']/);
    assert.match(viteCfg, /tray:\s*["']tray\.html["']/);

    const buildDoc = readRel(REPO_ROOT, 'docs/ANDROID_BUILD.md');
    assert.match(buildDoc, /JAVA_HOME/);
    assert.match(buildDoc, /ANDROID_HOME/);
    assert.match(buildDoc, /ANDROID_NDK_HOME/);
    assert.match(buildDoc, /aarch64-linux-android/);
    assert.match(buildDoc, /android:build/);
    assert.match(buildDoc, /android:dev/);
    assert.match(buildDoc, /android:init/);
    assert.match(buildDoc, /gradlew/);
    assert.match(buildDoc, /gradlew\.bat/);
    assert.match(buildDoc, /gradle\/wrapper\//);
  });

  test('audio-android.ts, audio.ts & moments/channel.ts Android runtime regressions', async () => {
    ensureTsHooks();
    androidTestCtrl.reset();

    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;
    const prevDoc = g.document;
    const prevWin = g.window;
    const prevNav = g.navigator;
    const prevMediaMeta = g.MediaMetadata;

    const docTarget = new EventTarget();
    const winTarget = new EventTarget();
    let visibilityState: 'visible' | 'hidden' = 'visible';

    class FakeAudioElement extends EventTarget {
      preload = '';
      crossOrigin: string | null = null;
      playbackRate = 1;
      volume = 1;
      duration = 180;
      currentTime = 0;
      paused = true;
      readyState = 1;
      error: { message: string; code: number } | null = null;
      private _src = '';
      get src() {
        return this._src;
      }
      set src(v: string) {
        this._src = v;
      }
      setAttribute(k: string, v: string) {
        if (k === 'src') this._src = v;
      }
      getAttribute(k: string) {
        return k === 'src' ? this._src || null : null;
      }
      removeAttribute(k: string) {
        if (k === 'src') this._src = '';
      }
      load() {}
      async play() {
        this.paused = false;
      }
      pause() {
        this.paused = true;
      }
    }

    const createdAudios: FakeAudioElement[] = [];
    g.__SCD_ANDROID__ = true;
    Object.defineProperty(globalThis, 'document', {
      value: {
        get visibilityState() {
          return visibilityState;
        },
        createElement: (tag: string) => {
          if (tag === 'audio') {
            const el = new FakeAudioElement();
            createdAudios.push(el);
            return el;
          }
          return {};
        },
        addEventListener: docTarget.addEventListener.bind(docTarget),
        removeEventListener: docTarget.removeEventListener.bind(docTarget),
        dispatchEvent: docTarget.dispatchEvent.bind(docTarget),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        addEventListener: winTarget.addEventListener.bind(winTarget),
        removeEventListener: winTarget.removeEventListener.bind(winTarget),
        dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        onLine: true,
        userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
        platform: 'Linux armv8l',
        mediaSession: {
          metadata: null,
          playbackState: 'none',
          setActionHandler: () => {},
          setPositionState: () => {},
        },
      },
      configurable: true,
    });
    g.MediaMetadata = class MediaMetadata {
      data: unknown;
      constructor(data: unknown) {
        this.data = data;
      }
    };

    try {
      const audioAndroid = await import(pathToFileURL(join(SRC_ROOT, 'lib/audio-android.ts')).href);
      const audio = await import(pathToFileURL(join(SRC_ROOT, 'lib/audio.ts')).href);
      const { usePlayerStore } = await import(
        pathToFileURL(join(SRC_ROOT, 'stores/player.ts')).href
      );
      const { useSettingsStore } = await import(
        pathToFileURL(join(SRC_ROOT, 'stores/settings.ts')).href
      );
      const moments = await import(pathToFileURL(join(SRC_ROOT, 'lib/moments/channel.ts')).href);

      const makeTrack = (id: number) => ({
        id,
        urn: `soundcloud:tracks:${id}`,
        title: `Track ${id}`,
        duration: 180_000,
        artwork_url: null,
        user: { id: 1, urn: 'soundcloud:users:1', username: 'Artist', avatar_url: '' },
      });

      // 1. Rapid-skip alternating temp file + loadSeq/aborted guard + no crossOrigin = 'anonymous'
      let releaseSlowFetch!: () => void;
      let slowFetchStarted!: () => void;
      const slowStartedPromise = new Promise<void>((r) => {
        slowFetchStarted = r;
      });
      androidTestCtrl.edgeFetchHandler = async (url, init) => {
        if (url.includes('tracks%3A1')) {
          slowFetchStarted();
          await new Promise<void>((resolve) => {
            releaseSlowFetch = resolve;
          });
          if (init?.signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          return new Response(new Uint8Array([9, 9, 9]), {
            status: 200,
            headers: { 'content-type': 'audio/mp4' },
          });
        }
        return new Response(new Uint8Array([7, 7, 7]), {
          status: 200,
          headers: { 'content-type': 'audio/mp4' },
        });
      };

      const p1 = audioAndroid.loadAndroidTrack(makeTrack(1), () => true, 0, false);
      await slowStartedPromise;
      const p2 = audioAndroid.loadAndroidTrack(makeTrack(2), () => true, 0, false);
      await p2;
      releaseSlowFetch();
      await assert.rejects(() => p1, /Aborted/);

      assert.equal(androidTestCtrl.writtenFiles.length, 1, 'stale track 1 must NOT write file');
      assert.match(androidTestCtrl.writtenFiles[0].path, /^android-current-track-[01]\.m4a$/);
      assert.equal(createdAudios[0].crossOrigin, null, 'must NOT set crossOrigin = anonymous');

      // Sequential load alternates between 0 and 1
      await audioAndroid.loadAndroidTrack(makeTrack(3), () => true, 0, false);
      assert.equal(androidTestCtrl.writtenFiles.length, 2);
      assert.notEqual(
        androidTestCtrl.writtenFiles[0].path,
        androidTestCtrl.writtenFiles[1].path,
        'consecutive loads must alternate temp filenames',
      );

      // 2. No double callbacks.onError during load + skipUnloadable preserved
      let onErrorCount = 0;
      audioAndroid.initAndroidAudio({
        onTick: () => {},
        onLoadedDuration: () => {},
        onEnded: () => {},
        onError: () => {
          onErrorCount++;
        },
        onPrev: () => {},
        onNext: () => {},
        onSeek: () => {},
      });
      const prevHandler = androidTestCtrl.edgeFetchHandler;
      androidTestCtrl.edgeFetchHandler = async () => {
        // Trigger audio element error while isLoadingTrack === true
        createdAudios[0].error = { message: 'decode fail', code: 3 };
        createdAudios[0].dispatchEvent(new Event('error'));
        return new Response(null, { status: 500 });
      };
      useSettingsStore.setState({ skipStuckAfterSec: 15 });
      const tBad = makeTrack(901);
      const tGood = makeTrack(902);
      usePlayerStore.setState({
        currentTrack: null,
        queue: [tBad, tGood],
        queueIndex: 0,
        isPlaying: false,
      });
      usePlayerStore.getState().play(tBad, [tBad, tGood]);
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(
        onErrorCount,
        0,
        'error event during load must NOT double-fire callbacks.onError',
      );
      assert.equal(
        usePlayerStore.getState().currentTrack?.urn,
        tGood.urn,
        'skipUnloadable must advance past unloadable track on Android',
      );

      // Restore working handler & clear error on fake audio
      createdAudios[0].error = null;
      androidTestCtrl.edgeFetchHandler = prevHandler;

      // 3. playAt(..., { fromRemoteSync: true, paused: true }) contract
      const tRemote = makeTrack(500);
      audio.playAt(tRemote, 42, { fromRemoteSync: true, paused: true });
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(audio.isTrackLoaded(), true);
      assert.equal(usePlayerStore.getState().isPlaying, false);
      assert.equal(Math.round(audio.getCurrentTime()), 42);
      assert.equal(createdAudios[0].paused, true);

      // 4. Single visibilitychange notification
      let notifyCount = 0;
      const unsub = audio.subscribe(() => {
        notifyCount++;
      });
      visibilityState = 'hidden';
      docTarget.dispatchEvent(new Event('visibilitychange'));
      notifyCount = 0;
      visibilityState = 'visible';
      docTarget.dispatchEvent(new Event('visibilitychange'));
      assert.equal(notifyCount, 1, 'visibilitychange->visible must notify audio subscribers once');
      unsub();

      // 5. cancelTrackLoad() resets hasTrack and cachedTime
      audio.cancelTrackLoad();
      assert.equal(audio.isTrackLoaded(), false, 'cancelTrackLoad must reset hasTrack');
      assert.equal(audio.getCurrentTime(), 0, 'cancelTrackLoad must reset cachedTime');

      // 6. moments/channel.ts isAndroid() isolation: zero desktop IPC commands
      androidTestCtrl.invokedCommands.length = 0;
      const closeMoments = moments.openMoments(() => {});
      const playedMoment = await moments.playMoment(makeTrack(777), 0);
      assert.equal(playedMoment, true, 'Android playMoment should succeed via edgeFetch + <audio>');
      moments.pauseMoment();
      moments.resumeMoment();
      moments.prefetchMoment(makeTrack(778));
      moments.stopMoments(0);
      closeMoments();

      const forbiddenIpc = androidTestCtrl.invokedCommands.filter(
        (c) => c.cmd === 'track_ensure_cached' || c.cmd.startsWith('audio_preview_'),
      );
      assert.deepEqual(
        forbiddenIpc,
        [],
        'moments/channel.ts on Android must never invoke track_ensure_cached or audio_preview_*',
      );
    } finally {
      if (prevFlag === undefined) delete g.__SCD_ANDROID__;
      else g.__SCD_ANDROID__ = prevFlag;
      if (prevDoc === undefined) delete g.document;
      else Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true });
      if (prevWin === undefined) delete g.window;
      else Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true });
      if (prevNav === undefined) delete g.navigator;
      else Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
      if (prevMediaMeta === undefined) delete g.MediaMetadata;
      else g.MediaMetadata = prevMediaMeta;
    }
  });
});
