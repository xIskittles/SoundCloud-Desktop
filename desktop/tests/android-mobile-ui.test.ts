import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { buildSettingsIndex } from '../scripts/settings-index.mjs';

const DESKTOP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_ROOT = join(DESKTOP_ROOT, 'src');
const DIST_ROOT = join(DESKTOP_ROOT, 'dist');
const LANGUAGES = ['en', 'ru', 'es', 'fr', 'ko', 'pt', 'tr'] as const;

function readSrc(rel: string): string {
  return readFileSync(join(SRC_ROOT, rel), 'utf8');
}

function readJson<T>(rel: string): T {
  return JSON.parse(readSrc(rel)) as T;
}

/* ── Minimal DOM + MatchMedia + Module Hooks for React 19 Component Rendering ── */

interface MockMediaQueryEntry {
  query: string;
  matches: boolean;
  changeListeners: Set<(e: { matches: boolean; media: string }) => void>;
  legacyListeners: Set<(e: { matches: boolean; media: string }) => void>;
}

let envHooksInstalled = false;
let currentViewportWidth = 360;
const mediaQueries = new Map<string, MockMediaQueryEntry>();

function queryMatchesWidth(query: string, width: number): boolean {
  const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query);
  if (maxMatch) return width <= Number(maxMatch[1]);
  const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
  if (minMatch) return width >= Number(minMatch[1]);
  return false;
}

function setMockViewportWidth(width: number): void {
  currentViewportWidth = width;
  for (const entry of mediaQueries.values()) {
    const next = queryMatchesWidth(entry.query, width);
    if (next !== entry.matches) {
      entry.matches = next;
      const ev = { matches: next, media: entry.query };
      for (const fn of [...entry.changeListeners]) fn(ev);
      for (const fn of [...entry.legacyListeners]) fn(ev);
    }
  }
}

function installDomShim() {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.__APP_VERSION__ ??= '9.1.0';

  if (!g.navigator) {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        language: 'en-US',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Win32',
        onLine: true,
        clipboard: { writeText: async () => {} },
      },
      configurable: true,
    });
  }

  if (!g.localStorage) {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, String(v)),
        removeItem: (k: string) => store.delete(k),
        clear: () => store.clear(),
      },
      configurable: true,
    });
  }

  if (!g.requestAnimationFrame) {
    g.requestAnimationFrame = (cb: FrameRequestCallback) =>
      setTimeout(() => cb(Date.now()), 0) as unknown as number;
    g.cancelAnimationFrame = (id: number) =>
      clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
  }

  const docTarget = new EventTarget();
  const winTarget = new EventTarget();
  const doc: Record<string, unknown> = { nodeType: 9 };

  class FakeNode {
    nodeType: number;
    nodeName: string;
    childNodes: FakeNode[] = [];
    parentNode: FakeNode | null = null;
    ownerDocument = doc;
    captureListeners = new Map<string, Set<(ev: unknown) => void>>();
    bubbleListeners = new Map<string, Set<(ev: unknown) => void>>();
    constructor(nodeType: number, nodeName: string) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
    }
    appendChild(child: FakeNode) {
      return this.insertBefore(child, null);
    }
    insertBefore(child: FakeNode, ref: FakeNode | null) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!ref) {
        this.childNodes.push(child);
        return child;
      }
      const idx = this.childNodes.indexOf(ref);
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child: FakeNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    contains(other: FakeNode | null) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
  }

  class FakeText extends FakeNode {
    nodeValue: string;
    constructor(data: string) {
      super(3, '#text');
      this.nodeValue = data;
    }
    get data() {
      return this.nodeValue;
    }
    set data(v: string) {
      this.nodeValue = String(v);
    }
    get textContent() {
      return this.nodeValue;
    }
    set textContent(v: string) {
      this.nodeValue = String(v);
    }
  }

  class FakeComment extends FakeNode {
    data: string;
    constructor(data: string) {
      super(8, '#comment');
      this.data = data;
    }
  }

  class FakeElement extends FakeNode {
    tagName: string;
    attributes = new Map<string, string>();
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    styleMap = new Map<string, string>();
    style: Record<string, unknown>;
    dataset: Record<string, string> = {};
    classList = {
      add: () => {},
      remove: () => {},
      contains: () => false,
    };
    constructor(tag: string) {
      super(1, tag.toUpperCase());
      this.tagName = tag.toUpperCase();
      const map = this.styleMap;
      this.style = new Proxy(
        {
          setProperty: (k: string, v: string) => map.set(k, String(v ?? '')),
          getPropertyValue: (k: string) => map.get(k) ?? '',
          removeProperty: (k: string) => map.delete(k),
        } as Record<string, unknown>,
        {
          set(target, prop, value) {
            if (typeof prop === 'string') map.set(prop, String(value ?? ''));
            target[prop as string] = value;
            return true;
          },
          get(target, prop) {
            if (prop in target) return target[prop as string];
            if (typeof prop === 'string') return map.get(prop) ?? '';
            return undefined;
          },
        },
      );
    }
    setAttribute(k: string, v: string) {
      this.attributes.set(k, String(v));
    }
    removeAttribute(k: string) {
      this.attributes.delete(k);
    }
    getAttribute(k: string) {
      return this.attributes.get(k) ?? null;
    }
    hasAttribute(k: string) {
      return this.attributes.has(k);
    }
    get className() {
      return this.attributes.get('class') ?? '';
    }
    set className(v: string) {
      this.attributes.set('class', String(v));
    }
    addEventListener(
      type: string,
      fn: (ev: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) {
      const isCap = opts === true || (typeof opts === 'object' && Boolean(opts?.capture));
      const map = isCap ? this.captureListeners : this.bubbleListeners;
      let set = map.get(type);
      if (!set) {
        set = new Set();
        map.set(type, set);
      }
      set.add(fn);
    }
    removeEventListener(
      type: string,
      fn: (ev: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) {
      const isCap = opts === true || (typeof opts === 'object' && Boolean(opts?.capture));
      const map = isCap ? this.captureListeners : this.bubbleListeners;
      map.get(type)?.delete(fn);
    }
    dispatchEvent(ev: Event) {
      if (!ev.target) {
        Object.defineProperty(ev, 'target', { value: this, configurable: true });
      }
      const path: FakeNode[] = [];
      for (let cur: FakeNode | null = this; cur; cur = cur.parentNode) {
        path.push(cur);
      }
      for (let i = path.length - 1; i >= 0; i--) {
        Object.defineProperty(ev, 'currentTarget', { value: path[i], configurable: true });
        for (const fn of [...(path[i].captureListeners.get(ev.type) ?? [])]) fn(ev);
      }
      for (let i = 0; i < path.length; i++) {
        if (i > 0 && !ev.bubbles) break;
        Object.defineProperty(ev, 'currentTarget', { value: path[i], configurable: true });
        for (const fn of [...(path[i].bubbleListeners.get(ev.type) ?? [])]) fn(ev);
      }
      return true;
    }
    focus() {}
    blur() {}
    scrollTo() {}
    setPointerCapture() {}
    releasePointerCapture() {}
    canPlayType() {
      return '';
    }
    get clientWidth() {
      return currentViewportWidth;
    }
    get clientHeight() {
      return 800;
    }
    get scrollWidth() {
      return currentViewportWidth;
    }
    get scrollHeight() {
      return 800;
    }
    getBoundingClientRect() {
      return {
        left: 0,
        top: 0,
        right: currentViewportWidth,
        bottom: 800,
        width: currentViewportWidth,
        height: 800,
      };
    }
    closest() {
      return null;
    }
    get textContent(): string {
      return this.childNodes.map((c) => (c as FakeText).textContent ?? '').join('');
    }
    set textContent(v: string) {
      this.childNodes = v ? [new FakeText(String(v))] : [];
    }
  }

  function findAll(
    node: FakeNode,
    predicate: (el: FakeElement) => boolean,
    out: FakeElement[] = [],
  ): FakeElement[] {
    for (const child of node.childNodes) {
      if (child instanceof FakeElement) {
        if (predicate(child)) out.push(child);
      }
      findAll(child, predicate, out);
    }
    return out;
  }

  function matchesSimpleSelector(el: FakeElement, sel: string): boolean {
    const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel.trim());
    if (attrMatch) {
      const val = el.getAttribute(attrMatch[1]);
      return attrMatch[2] === undefined ? val !== null : val === attrMatch[2];
    }
    return el.tagName.toLowerCase() === sel.trim().toLowerCase();
  }

  const head = new FakeElement('head');
  const body = new FakeElement('body');
  Object.assign(doc, {
    defaultView: globalThis,
    activeElement: null,
    oninput: null,
    onchange: null,
    visibilityState: 'visible',
    head,
    body,
    documentElement: new FakeElement('html'),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (t: string) => new FakeText(t),
    createComment: (t: string) => new FakeComment(t),
    getElementById: (id: string) => findAll(body, (el) => el.getAttribute('id') === id)[0] ?? null,
    getElementsByTagName: (tag: string) => {
      const t = tag.toUpperCase();
      if (t === 'HEAD') return [head];
      if (t === 'BODY') return [body];
      return findAll(body, (el) => el.tagName === t);
    },
    querySelectorAll: (sel: string) => findAll(body, (el) => matchesSimpleSelector(el, sel)),
    querySelector: (sel: string) =>
      findAll(body, (el) => matchesSimpleSelector(el, sel))[0] ?? null,
    addEventListener: docTarget.addEventListener.bind(docTarget),
    removeEventListener: docTarget.removeEventListener.bind(docTarget),
  });

  const matchMedia = (query: string) => {
    let entry = mediaQueries.get(query);
    if (!entry) {
      entry = {
        query,
        matches: queryMatchesWidth(query, currentViewportWidth),
        changeListeners: new Set(),
        legacyListeners: new Set(),
      };
      mediaQueries.set(query, entry);
    }
    return {
      get matches() {
        return entry!.matches;
      },
      media: query,
      addEventListener: (_type: string, fn: (e: { matches: boolean; media: string }) => void) => {
        entry!.changeListeners.add(fn);
      },
      removeEventListener: (
        _type: string,
        fn: (e: { matches: boolean; media: string }) => void,
      ) => {
        entry!.changeListeners.delete(fn);
      },
      addListener: (fn: (e: { matches: boolean; media: string }) => void) => {
        entry!.legacyListeners.add(fn);
      },
      removeListener: (fn: (e: { matches: boolean; media: string }) => void) => {
        entry!.legacyListeners.delete(fn);
      },
    };
  };

  Object.defineProperty(globalThis, 'window', {
    value: {
      document: doc,
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
      matchMedia,
      get innerWidth() {
        return currentViewportWidth;
      },
      get innerHeight() {
        return 800;
      },
    },
    configurable: true,
  });

  g.document = doc;
  g.Element = FakeElement;
  g.HTMLElement = FakeElement;
  g.HTMLInputElement = class HTMLInputElement extends FakeElement {};
  g.HTMLTextAreaElement = class HTMLTextAreaElement extends FakeElement {};
  g.HTMLIFrameElement = class HTMLIFrameElement extends FakeElement {};
  g.Node = FakeNode;
  if (!g.MutationObserver) {
    g.MutationObserver = class MutationObserver {
      observe() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
  }

  return {
    createContainer: () => {
      const div = new FakeElement('div');
      body.appendChild(div);
      return div;
    },
    findAll: (root: FakeNode, attr: string, val?: string) =>
      findAll(root, (el) =>
        val === undefined ? el.hasAttribute(attr) : el.getAttribute(attr) === val,
      ),
  };
}

let domHelpers: ReturnType<typeof installDomShim>;

function ensureUiHooks() {
  if (envHooksInstalled) return;
  envHooksInstalled = true;
  domHelpers = installDomShim();

  const noopComponent = (name: string) =>
    `export const ${name} = () => null; export default ${name};`;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('.css')) {
        return { url: 'virtual:empty-css', shortCircuit: true };
      }
      if (specifier === 'react-i18next') {
        return { url: 'virtual:react-i18next', shortCircuit: true };
      }
      if (specifier === '../i18n' || specifier === '../../i18n' || specifier.endsWith('/i18n')) {
        return { url: 'virtual:app-i18n', shortCircuit: true };
      }
      if (specifier.startsWith('@tauri-apps/')) {
        return { url: `virtual:tauri:${encodeURIComponent(specifier)}`, shortCircuit: true };
      }
      if (specifier.endsWith('/tauri-storage') || specifier === '../lib/tauri-storage') {
        return { url: 'virtual:tauri-storage', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/audio') || specifier === '../../lib/audio') {
        return { url: 'virtual:audio', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/app-icon')) {
        return { url: 'virtual:app-icon', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/likes')) {
        return { url: 'virtual:likes', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/like-toggle')) {
        return { url: 'virtual:like-toggle', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/cover-palette')) {
        return { url: 'virtual:cover-palette', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/perf')) {
        return { url: 'virtual:perf', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/cache')) {
        return { url: 'virtual:cache', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/use-oauth-flow')) {
        return { url: 'virtual:oauth-flow', shortCircuit: true };
      }
      if (
        specifier.endsWith('/lib/desktop-wallpaper') ||
        specifier.endsWith('/lib/wall-tone') ||
        specifier.endsWith('/lib/wallpaper-rotation') ||
        specifier.endsWith('/lib/custom-css') ||
        specifier.endsWith('/lib/window') ||
        specifier.endsWith('/lib/clicked-button') ||
        specifier.endsWith('/lib/scroll-activity')
      ) {
        return { url: `virtual:noop-lib:${encodeURIComponent(specifier)}`, shortCircuit: true };
      }
      if (specifier.endsWith('/lib/use-layout')) {
        return { url: 'virtual:use-layout', shortCircuit: true };
      }
      if (specifier.endsWith('/AppContextMenu')) {
        return { url: 'virtual:app-context-menu', shortCircuit: true };
      }
      if (specifier.endsWith('/queue/use-queue-dock')) {
        return { url: 'virtual:use-queue-dock', shortCircuit: true };
      }
      if (specifier.endsWith('/SidebarChrome')) {
        return { url: 'virtual:sidebar-chrome', shortCircuit: true };
      }
      if (specifier.endsWith('/queue/QueueList')) {
        return { url: 'virtual:queue-list', shortCircuit: true };
      }
      if (
        specifier.endsWith('/queue/QueueHero') ||
        specifier.endsWith('/queue/QueueHeader') ||
        specifier.endsWith('/queue/QueueEmpty') ||
        specifier.endsWith('/queue/use-hero-gone')
      ) {
        return { url: `virtual:queue-sub:${encodeURIComponent(specifier)}`, shortCircuit: true };
      }
      if (
        specifier.endsWith('/LyricsHeader') ||
        specifier.endsWith('/LyricsPane') ||
        specifier.endsWith('/LyricsVisualizer') ||
        specifier.endsWith('/SplitDivider') ||
        specifier.endsWith('/TimedComments') ||
        specifier.endsWith('/TrackColumn') ||
        specifier.endsWith('/TrackVideo')
      ) {
        return { url: `virtual:lyrics-sub:${encodeURIComponent(specifier)}`, shortCircuit: true };
      }
      if (
        specifier.endsWith('/ImportHost') ||
        specifier.endsWith('/MobileLinkHost') ||
        specifier.endsWith('/AddToPlaylistHost') ||
        specifier.endsWith('/SelectionBar') ||
        specifier.endsWith('/SuperlikeLimitHost') ||
        specifier.endsWith('/TrackContextMenu') ||
        specifier.endsWith('/DropImportOverlay') ||
        specifier.endsWith('/ContextMenu') ||
        specifier.endsWith('/CrossfadeImage') ||
        specifier.endsWith('/UploadTrackDialog') ||
        specifier.endsWith('/BackToTop') ||
        specifier.endsWith('/CoverTint') ||
        specifier.endsWith('/GlobalBindingsGroup') ||
        specifier.endsWith('/NowPlayingBar') ||
        specifier.endsWith('/PageGlow') ||
        specifier.endsWith('/ScrollReset') ||
        specifier.endsWith('/Sidebar') ||
        specifier.endsWith('/ThemeTryBar') ||
        specifier.endsWith('/Titlebar') ||
        specifier.endsWith('/AuthBackdrop') ||
        specifier.endsWith('/BrandMark') ||
        specifier.endsWith('/OfflineEntryCard') ||
        specifier.endsWith('/QrLinkSheet') ||
        specifier.endsWith('/KeychainCard') ||
        specifier.endsWith('/oauth-error')
      ) {
        return { url: `virtual:stub-comp:${encodeURIComponent(specifier)}`, shortCircuit: true };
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
      if (url === 'virtual:react-i18next') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `export const useTranslation = () => ({ t: (k) => k, i18n: { language: 'en' } }); export const initReactI18next = { type: '3rdParty', init() {} };`,
        };
      }
      if (url === 'virtual:app-i18n') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `export default { t: (k) => k, language: 'en' }; export const changeAppLanguage = async () => {};`,
        };
      }
      if (url.startsWith('virtual:tauri:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const invoke = async () => null;
            export const convertFileSrc = (s) => s;
            export const listen = async () => () => {};
            export const emit = async () => {};
            export const openUrl = async () => {};
            export const appDataDir = async () => '';
            export const appCacheDir = async () => '';
            export const join = async (...p) => p.join('/');
            export const BaseDirectory = { AppData: 1, AppCache: 2 };
            export const exists = async () => false;
            export const readTextFile = async () => '';
            export const writeTextFile = async () => {};
            export const writeFile = async () => {};
            export const mkdir = async () => {};
            export const remove = async () => {};
            export const rename = async () => {};
          `,
        };
      }
      if (url === 'virtual:tauri-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'export const tauriStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }; export const createThrottledJsonStorage = () => tauriStorage;',
        };
      }
      if (url === 'virtual:audio') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const listeners = new Set();
            globalThis.__mockAudioSubscribers = listeners;
            export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
            export const getCurrentTime = () => 30;
            export const getDuration = () => 180;
            export const handlePrev = () => {};
            export const seek = () => {};
            export const alignTo = () => {};
            export const playAt = () => {};
            export const isTrackLoaded = () => true;
            export const subscribeSeek = () => () => {};
            export const subscribePlaySession = () => () => {};
          `,
        };
      }
      if (url === 'virtual:app-icon') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const useAppIconUrl = () => "/icon.png";',
        };
      }
      if (url === 'virtual:likes') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const useLiked = () => false; export const applyLikeLocally = () => {};',
        };
      }
      if (url === 'virtual:like-toggle') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const setTrackLiked = async () => {};',
        };
      }
      if (url === 'virtual:cover-palette') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const coverSrc = (u) => u || null;
            export const tintFromRgb = (rgb) => rgb;
            export const extractPalette = async () => ({ average: [10, 20, 30], primary: [255, 85, 0], secondary: [30, 40, 80], accent: '#ff5500' });
            export const useCoverPalette = () => null;
          `,
        };
      }
      if (url === 'virtual:perf') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            "export const usePerfMode = () => ({ mode: 'beauty', blur: (n) => n, particles: (n) => n, idleAnim: false, atmosphere: false, glow: false, bloom: false });",
        };
      }
      if (url === 'virtual:cache') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const getWallpaperUrl = () => null;',
        };
      }
      if (url === 'virtual:oauth-flow') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'export const useOAuthFlow = () => ({ startLogin: async () => {}, retry: () => {}, reopen: () => {}, authUrl: null, isPolling: false, step: "waiting", error: null, browserFailed: false, callbackSlow: false, keychain: null, checking: false, cancel: () => {} });',
        };
      }
      if (url.startsWith('virtual:noop-lib:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const useDesktopWallpaper = () => {};
            export const useWallTone = () => {};
            export const useWallpaperRotation = () => {};
            export const customCssHotkeyLabel = () => ['Ctrl', 'Alt'];
            export const toggleWindowFullscreen = async () => {};
            export const ownsSpace = () => false;
            export const watchClickedButton = () => () => {};
            export const markMainScrolling = () => {};
          `,
        };
      }
      if (url === 'virtual:use-layout') {
        return {
          format: 'module',
          shortCircuit: true,
          source: "export const useVisibleBlocks = () => ['river'];",
        };
      }
      if (url === 'virtual:app-context-menu') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const useAppContextMenu = () => {};',
        };
      }
      if (url === 'virtual:use-queue-dock') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const useQueueDock = () => ({ beside: false, right: 0, width: 320 });',
        };
      }
      if (url === 'virtual:sidebar-chrome') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'export const useSidebarCollapsed = () => false; export const sidebarWidth = () => 240;',
        };
      }
      if (url === 'virtual:queue-list') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const QueueList = () => null;',
        };
      }
      if (url.startsWith('virtual:queue-sub:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const QueueHero = () => null;
            export const QueueHeader = () => null;
            export const QueueEmpty = () => null;
            export const useHeroGone = () => ({ gone: false, sentinelRef: { current: null } });
          `,
        };
      }
      if (url.startsWith('virtual:lyrics-sub:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export const LyricsHeader = () => null;
            export const LyricsPane = () => null;
            export const LyricsVisualizer = () => null;
            export const SplitDivider = () => null;
            export const TimedCommentsRail = () => null;
            export const TrackColumn = () => null;
            export const PlayerVideo = () => null;
            export const useTrackVideos = () => undefined;
          `,
        };
      }
      if (url.startsWith('virtual:stub-comp:')) {
        const spec = decodeURIComponent(url.slice('virtual:stub-comp:'.length));
        const baseName = spec.split('/').pop()!;
        if (baseName === 'oauth-error') {
          return {
            format: 'module',
            shortCircuit: true,
            source: 'export const oauthErrorText = () => null;',
          };
        }
        const map: Record<string, string> = {
          ContextMenu: noopComponent('ContextMenuHost'),
          GlobalBindingsGroup: noopComponent('GlobalBindingsGroup'),
          NowPlayingBar: 'export const NowPlayingBar = () => null;',
          Sidebar: 'export const Sidebar = () => null;',
          Titlebar: 'export const Titlebar = () => null;',
          BackToTop: 'export const BackToTop = () => null;',
          CoverTint: 'export const CoverTint = () => null;',
          PageGlow: 'export const PageGlow = () => null;',
          ScrollReset: 'export const ScrollReset = () => null;',
          ThemeTryBar: 'export const ThemeTryBar = () => null;',
          CrossfadeImage: 'export const CrossfadeImage = () => null;',
          AuthBackdrop: 'export const AuthBackdrop = () => null;',
          BrandMark: 'export const BrandMark = () => null;',
          OfflineEntryCard: 'export const OfflineEntryCard = () => null;',
          QrLinkSheet: 'export const QrLinkSheet = () => null;',
          KeychainCard: 'export const KeychainCard = () => null;',
        };
        return {
          format: 'module',
          shortCircuit: true,
          source: map[baseName] ?? noopComponent(baseName),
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

function findHeadlessBrowser(): string | null {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

describe('Mobile viewport, components, theme tokens & overflow guards', () => {
  test('useIsMobileLayout() & isMobileViewport() at 360x800, 412x915, 1280x800 + MediaQueryList cleanup', async () => {
    ensureUiHooks();
    const React = (await import('react')).default;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { isMobileViewport, useIsMobileLayout, MOBILE_BREAKPOINT_PX } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/mobile-layout.ts')).href
    );

    assert.equal(MOBILE_BREAKPOINT_PX, 767);
    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;
    g.__SCD_ANDROID__ = false;
    mediaQueries.clear();

    try {
      setMockViewportWidth(360);
      assert.equal(isMobileViewport(), true, '360x800 must be mobile');

      setMockViewportWidth(412);
      assert.equal(isMobileViewport(), true, '412x915 must be mobile');

      setMockViewportWidth(1280);
      assert.equal(isMobileViewport(), false, '1280x800 must be desktop');

      function Probe() {
        const mobile = useIsMobileLayout();
        return React.createElement('div', { 'data-mobile-probe': mobile ? '1' : '0' });
      }

      const container = domHelpers.createContainer();
      const root = createRoot(container as unknown as Element);

      setMockViewportWidth(1280);
      await act(async () => {
        root.render(React.createElement(Probe));
      });
      assert.equal(container.firstChild?.getAttribute('data-mobile-probe'), '0');

      const mqEntry = mediaQueries.get('(max-width: 767px)');
      assert.ok(
        mqEntry && mqEntry.changeListeners.size === 1,
        'must attach 1 MediaQueryList listener',
      );

      await act(async () => {
        setMockViewportWidth(360);
      });
      assert.equal(container.firstChild?.getAttribute('data-mobile-probe'), '1');

      await act(async () => {
        setMockViewportWidth(412);
      });
      assert.equal(container.firstChild?.getAttribute('data-mobile-probe'), '1');

      await act(async () => {
        root.unmount();
      });
      assert.equal(
        mqEntry.changeListeners.size,
        0,
        'MediaQueryList listener must be removed on unmount',
      );
    } finally {
      g.__SCD_ANDROID__ = prevFlag;
    }
  });

  test('renders AppShell, MobileTopBar, MobileBottomNav, MobileMiniPlayer, MobilePlayerSheet, QueuePanel, LyricsPanel & Login', async () => {
    ensureUiHooks();
    const React = (await import('react')).default;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter, Routes, Route } = await import('react-router-dom');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');

    const { AppShell } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/layout/AppShell.tsx')).href
    );
    const { MobileMiniPlayer } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/layout/MobileMiniPlayer.tsx')).href
    );
    const { MobilePlayerSheet } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/layout/MobilePlayerSheet.tsx')).href
    );
    const { QueuePanel } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/music/QueuePanel.tsx')).href
    );
    const { LyricsPanel } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/music/LyricsPanel.tsx')).href
    );
    const { Login } = await import(pathToFileURL(join(SRC_ROOT, 'pages/Login.tsx')).href);
    const { usePlayerStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/player.ts')).href);
    const { useLyricsStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/lyrics.ts')).href);
    const { useAuthStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/auth.ts')).href);

    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;
    g.__SCD_ANDROID__ = true;
    setMockViewportWidth(360);

    const sampleTrack = {
      id: 42,
      urn: 'soundcloud:tracks:42',
      title: 'Mobile Test Track',
      duration: 180_000,
      artwork_url: 'https://i1.sndcdn.com/artworks-42-large.jpg',
      user: {
        id: 7,
        urn: 'soundcloud:users:7',
        username: 'Tester',
        avatar_url: 'https://i1.sndcdn.com/avatars-7-large.jpg',
      },
    };

    const qc = new QueryClient();
    const container = domHelpers.createContainer();
    const root = createRoot(container as unknown as Element);

    try {
      useAuthStore.setState({ isAuthenticated: true, hasSession: true, user: null });
      usePlayerStore.setState({
        currentTrack: sampleTrack,
        queue: [sampleTrack],
        queueIndex: 0,
        isPlaying: false,
      });
      useLyricsStore.setState({ open: false });

      // 1. Render AppShell on /settings (secondary route -> PageCoverBackdrop active, MobileTopBar, MobileBottomNav, MobileMiniPlayer)
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(
              MemoryRouter,
              { initialEntries: ['/settings'] },
              React.createElement(
                Routes,
                null,
                React.createElement(
                  Route,
                  { element: React.createElement(AppShell) },
                  React.createElement(Route, {
                    path: 'settings',
                    element: React.createElement('div', {
                      'data-ui': 'page',
                      'data-page': 'settings',
                    }),
                  }),
                ),
              ),
            ),
          ),
        );
      });

      const appEl = domHelpers.findAll(container, 'data-ui', 'app')[0];
      assert.ok(appEl, 'AppShell must render [data-ui="app"]');
      assert.equal(appEl.getAttribute('data-mobile'), '1');
      assert.equal(domHelpers.findAll(container, 'data-ui', 'mobile-topbar').length, 1);
      assert.equal(domHelpers.findAll(container, 'data-ui', 'mobile-bottom-nav').length, 1);
      assert.equal(domHelpers.findAll(container, 'data-ui', 'mobile-nav-tab').length, 5);
      assert.equal(domHelpers.findAll(container, 'data-ui', 'mobile-mini-player').length, 1);
      const coverBackdrops = domHelpers.findAll(container, 'class', 'page-cover-backdrop');
      assert.equal(coverBackdrops.length, 1);
      assert.equal(coverBackdrops[0].hasAttribute('data-active'), true);

      // 2. Render MobilePlayerSheet (has LyricsBackdrop aura + seek + play button)
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(
              MemoryRouter,
              null,
              React.createElement(MobilePlayerSheet, {
                open: true,
                onClose: () => {},
                onOpenQueue: () => {},
              }),
            ),
          ),
        );
      });
      const sheet = domHelpers.findAll(container, 'data-ui', 'mobile-player-sheet')[0];
      assert.ok(sheet, 'MobilePlayerSheet must render');
      assert.equal(sheet.getAttribute('role'), 'dialog');
      assert.equal(domHelpers.findAll(container, 'data-ui', 'lyrics-backdrop').length, 1);
      assert.equal(domHelpers.findAll(container, 'data-ui', 'mobile-seek').length, 1);
      assert.equal(domHelpers.findAll(container, 'data-ui', 'play-button').length, 1);

      // 3. Render QueuePanel in mobile mode
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(
              MemoryRouter,
              null,
              React.createElement(QueuePanel, {
                open: true,
                beside: true,
                right: 24,
                abovePlayer: true,
                onClose: () => {},
              }),
            ),
          ),
        );
      });
      const queueEl = domHelpers.findAll(container, 'data-ui', 'queue')[0];
      assert.ok(queueEl, 'QueuePanel must render');
      assert.equal(queueEl.getAttribute('data-mobile'), '1');
      assert.match(queueEl.getAttribute('class') ?? '', /rounded-t-\[16px\]/);

      // 4. Render LyricsPanel in mobile mode (single-column + dark scheme + LyricsBackdrop)
      useLyricsStore.setState({ open: true, rightPanelOpen: true });
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(MemoryRouter, null, React.createElement(LyricsPanel)),
          ),
        );
      });
      const lyricsEl = domHelpers.findAll(container, 'data-ui', 'lyrics')[0];
      assert.ok(lyricsEl, 'LyricsPanel must render');
      assert.equal(lyricsEl.getAttribute('data-mobile'), '1');
      assert.equal(lyricsEl.getAttribute('data-scheme'), 'dark');
      const lyricsSplit = domHelpers.findAll(container, 'data-ui', 'lyrics-split')[0];
      assert.equal(lyricsSplit?.style.gridTemplateColumns, '1fr');

      // 5. Render MobileMiniPlayer & verify audio subscriber cleanup on unmount
      const subs = g.__mockAudioSubscribers as Set<unknown>;
      const beforeCount = subs.size;
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(MobileMiniPlayer, {
              onOpenPlayer: () => {},
              onQueueToggle: () => {},
              queueOpen: false,
            }),
          ),
        );
      });
      assert.equal(subs.size, beforeCount + 1);
      await act(async () => {
        root.render(React.createElement('div'));
      });
      assert.equal(
        subs.size,
        beforeCount,
        'MobileMiniPlayer must unsubscribe from audio on unmount',
      );

      // 6. Render Login in mobile mode
      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(MemoryRouter, null, React.createElement(Login)),
          ),
        );
      });
      const loginEl = domHelpers.findAll(container, 'data-page', 'login')[0];
      assert.ok(loginEl, 'Login must render');
      assert.equal(loginEl.getAttribute('data-ui'), 'page');
      assert.equal(loginEl.getAttribute('data-mobile'), '1');

      await act(async () => {
        root.unmount();
      });
    } finally {
      g.__SCD_ANDROID__ = prevFlag;
    }
  });

  test('MobilePlayerSheet --paper background, zero-rerender pointer scrubbing & swipe-down dismiss', async () => {
    ensureUiHooks();
    const React = (await import('react')).default;
    const { act, Profiler } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter } = await import('react-router-dom');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { MobilePlayerSheet } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/layout/MobilePlayerSheet.tsx')).href
    );
    const { usePlayerStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/player.ts')).href);

    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;
    g.__SCD_ANDROID__ = true;
    setMockViewportWidth(360);

    const sampleTrack = {
      id: 99,
      urn: 'soundcloud:tracks:99',
      title: 'Scrub & Swipe Track',
      duration: 180_000,
      artwork_url: 'https://i1.sndcdn.com/artworks-99-large.jpg',
      user: { id: 9, urn: 'soundcloud:users:9', username: 'Artist', avatar_url: '' },
    };

    const qc = new QueryClient();
    const container = domHelpers.createContainer();
    const root = createRoot(container as unknown as Element);

    try {
      usePlayerStore.setState({ currentTrack: sampleTrack, queue: [sampleTrack], queueIndex: 0 });
      let closeCalls = 0;
      let renderCount = 0;

      await act(async () => {
        root.render(
          React.createElement(
            QueryClientProvider,
            { client: qc },
            React.createElement(
              MemoryRouter,
              null,
              React.createElement(
                Profiler,
                {
                  id: 'mobile-player-sheet',
                  onRender: () => {
                    renderCount++;
                  },
                },
                React.createElement(MobilePlayerSheet, {
                  open: true,
                  onClose: () => {
                    closeCalls++;
                  },
                  onOpenQueue: () => {},
                }),
              ),
            ),
          ),
        );
      });

      const sheet = domHelpers.findAll(container, 'data-ui', 'mobile-player-sheet')[0];
      assert.ok(sheet);
      assert.match(sheet.getAttribute('class') ?? '', /bg-\[rgb\(var\(--paper\)\)\]/);
      assert.equal((sheet.getAttribute('class') ?? '').includes('--surface-pop'), false);

      // Pointer scrubbing updates DOM fill + aria-valuenow with 0 extra React re-renders
      const seekEl = domHelpers.findAll(container, 'data-ui', 'mobile-seek')[0];
      assert.ok(seekEl);
      const fillEl = seekEl.childNodes[0]?.childNodes[0] as unknown as {
        style: { transform?: string };
      };
      renderCount = 0;

      const makePointerEvent = (type: string, x: number, y: number) =>
        Object.assign(new Event(type, { bubbles: true }), {
          clientX: x,
          clientY: y,
          pointerId: 1,
        });

      seekEl.dispatchEvent(makePointerEvent('pointerdown', 90, 400));
      seekEl.dispatchEvent(makePointerEvent('pointermove', 180, 400));
      seekEl.dispatchEvent(makePointerEvent('pointermove', 270, 400));
      assert.equal(renderCount, 0, 'pointer scrubbing must NOT trigger extra React re-renders');
      assert.equal(seekEl.getAttribute('aria-valuenow'), '135');
      assert.equal(fillEl.style.transform, 'scaleX(0.75)');
      seekEl.dispatchEvent(makePointerEvent('pointerup', 270, 400));

      // Swipe-down (dy > 96) dismisses sheet
      const dragHeader = sheet.childNodes[1] as unknown as EventTarget;
      dragHeader.dispatchEvent(makePointerEvent('pointerdown', 180, 50));
      dragHeader.dispatchEvent(makePointerEvent('pointermove', 180, 170));
      dragHeader.dispatchEvent(makePointerEvent('pointerup', 180, 170));
      assert.equal(closeCalls, 1, 'swipe-down with dy > 96 must dismiss MobilePlayerSheet');

      await act(async () => {
        root.unmount();
      });
    } finally {
      g.__SCD_ANDROID__ = prevFlag;
    }
  });

  test('MobileTopBar secondary route titles & >=44px clear button + LyricsHeader/Controls + secondary route overflow guards', async () => {
    ensureUiHooks();
    const React = (await import('react')).default;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { MemoryRouter } = await import('react-router-dom');
    const { MobileTopBar } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/layout/MobileTopBar.tsx')).href
    );
    const { LyricsHeader } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/music/lyrics/LyricsHeader.tsx')).href
    );
    const { useSearchQueryStore } = await import(
      pathToFileURL(join(SRC_ROOT, 'stores/searchQuery.ts')).href
    );

    const g = globalThis as Record<string, unknown>;
    const prevFlag = g.__SCD_ANDROID__;
    g.__SCD_ANDROID__ = true;
    setMockViewportWidth(360);

    const container = domHelpers.createContainer();
    const root = createRoot(container as unknown as Element);

    try {
      const routeExpectations: Array<[string, string]> = [
        ['/discover', 'nav.discover'],
        ['/offline', 'nav.offline'],
        ['/library/likes', 'library.likedTracks'],
        ['/library/playlists', 'search.playlists'],
        ['/library/history', 'library.history'],
        ['/track/soundcloud%3Atracks%3A1', 'mobile.route.track'],
        ['/playlist/soundcloud%3Aplaylists%3A1', 'mobile.route.playlist'],
        ['/user/soundcloud%3Ausers%3A1', 'mobile.route.user'],
        ['/artist/123', 'mobile.route.artist'],
        ['/album/456', 'mobile.route.album'],
      ];

      for (const [route, expectedTitle] of routeExpectations) {
        await act(async () => {
          root.render(
            React.createElement(
              MemoryRouter,
              { key: route, initialEntries: [route] },
              React.createElement(MobileTopBar),
            ),
          );
        });
        const topbar = domHelpers.findAll(container, 'data-ui', 'mobile-topbar')[0];
        assert.ok(
          topbar?.textContent.includes(expectedTitle),
          `MobileTopBar on ${route} must display ${expectedTitle}`,
        );
      }

      // /search clear button >= 44px
      await act(async () => {
        useSearchQueryStore.setState({ q: 'acid' });
      });
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            { key: '/search-clear', initialEntries: ['/search'] },
            React.createElement(MobileTopBar),
          ),
        );
      });
      const clearBtn = domHelpers.findAll(container, 'aria-label', 'search.clear')[0];
      assert.ok(clearBtn, 'MobileTopBar on /search with query must render clear button');
      assert.match(clearBtn.getAttribute('class') ?? '', /min-h-\[44px\]/);
      assert.match(clearBtn.getAttribute('class') ?? '', /min-w-\[44px\]/);

      // LyricsHeader at 360x800: safe-area offset + >=44px buttons
      await act(async () => {
        root.render(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(LyricsHeader, {
              track: {
                id: 1,
                urn: 'soundcloud:tracks:1',
                title: 'Track 1',
                duration: 180_000,
                artwork_url: null,
                user: { id: 1, urn: 'soundcloud:users:1', username: 'A', avatar_url: '' },
              },
              tab: 'lyrics',
              rightPanelOpen: true,
              onSelectTab: () => {},
              onTogglePanel: () => {},
              onClose: () => {},
            }),
          ),
        );
      });
      const headerDiv = container.firstChild as unknown as {
        style: Record<string, string>;
      };
      assert.match(headerDiv.style.paddingTop ?? '', /safe-area-inset-top/);
      assert.match(headerDiv.style.minHeight ?? '', /safe-area-inset-top/);
      const headerBtns = domHelpers.findAll(container, 'type', 'button');
      assert.ok(headerBtns.length >= 4);
      for (const btn of headerBtns) {
        const cls = btn.getAttribute('class') ?? '';
        assert.match(cls, /min-h-\[44px\]/, 'LyricsHeader mobile buttons must be >=44px tall');
        assert.match(cls, /min-w-\[44px\]/, 'LyricsHeader mobile buttons must be >=44px wide');
      }

      // Source assertions for LyricsControls, QueuePanel, secondary routes & .set-tip
      const lyricsControls = readSrc('components/music/lyrics/LyricsControls.tsx');
      assert.match(lyricsControls, /min-w-\[44px\] min-h-\[44px\]/);
      const albumHero = readSrc('components/album/AlbumHero.tsx');
      assert.match(albumHero, /min-w-0/);
      assert.match(albumHero, /max-w-full/);
      assert.match(albumHero, /break-words/);
      const libSub = readSrc('components/library/LibrarySubHeader.tsx');
      assert.match(libSub, /min-w-0/);
      assert.match(libSub, /max-w-full/);
      const offTb = readSrc('components/offline/OfflineToolbar.tsx');
      assert.match(offTb, /max-w-full min-w-0/);
      const seqFilter = readSrc('components/playlist/SequenceFilter.tsx');
      assert.match(seqFilter, /min-w-0 max-w-full/);
      const settingsCss = readSrc('settings.css');
      assert.match(settingsCss, /\[data-ui="app"\]\[data-mobile="1"\]\s*\.set-tip/);
      assert.match(settingsCss, /max-width:\s*min\(260px,\s*calc\(100vw - 48px\)\)/);

      await act(async () => {
        root.unmount();
      });
    } finally {
      g.__SCD_ANDROID__ = prevFlag;
      useSearchQueryStore.setState({ q: '' });
    }
  });

  test('theme.css, scheme.css & mobile.css tokens, concentric radii, cover aura/gradient, and page overflow guards', () => {
    const schemeCss = readSrc('scheme.css');
    const themeCss = readSrc('theme.css');
    const mobileCss = readSrc('mobile.css');

    // Exact palette tokens in scheme.css & theme.css
    for (const [label, css] of [
      ['scheme.css', schemeCss],
      ['theme.css', themeCss],
    ] as const) {
      assert.match(css, /--paper:\s*8 8 10/, `${label} dark canvas #08080a`);
      assert.match(css, /--surface:\s*20 20 22/, `${label} dark surface #141416`);
      assert.match(css, /--surface-panel:\s*#141416/, `${label} dark panel #141416`);
      assert.match(css, /--surface-ctrl:\s*#1d1d20/, `${label} dark ctrl #1d1d20`);
      assert.match(css, /--surface-pop:\s*#252529/, `${label} dark pop #252529`);
      assert.match(css, /\[data-scheme="white"\]/, `${label} preserves white scheme`);
    }

    // mobile.css flat borderless + zero shadow + zero backdrop blur + concentric radii
    assert.match(mobileCss, /border:\s*0/);
    assert.match(mobileCss, /box-shadow:\s*none/);
    assert.match(mobileCss, /backdrop-filter:\s*none\s*!important/);
    assert.match(mobileCss, /border-radius:\s*16px/);
    assert.match(mobileCss, /border-radius:\s*12px/);
    assert.match(mobileCss, /border-radius:\s*9999px/);
    assert.match(mobileCss, /\[data-ui="page"\]/);
    assert.match(mobileCss, /overflow-x:\s*hidden\s*!important/);

    // Concentric radii in mobile components
    const miniPlayer = readSrc('components/layout/MobileMiniPlayer.tsx');
    const playerSheet = readSrc('components/layout/MobilePlayerSheet.tsx');
    const bottomNav = readSrc('components/layout/MobileBottomNav.tsx');
    assert.match(miniPlayer, /rounded-\[16px\]/);
    assert.match(miniPlayer, /rounded-\[8px\]/);
    assert.match(miniPlayer, /rounded-full/);
    assert.match(playerSheet, /rounded-\[12px\]/);
    assert.match(playerSheet, /rounded-\[16px\]/);
    assert.match(playerSheet, /rounded-full/);
    assert.match(bottomNav, /rounded-\[8px\]/);

    // Localized cover aura on Home & Lyrics + PageCoverBackdrop on secondary routes
    const appShell = readSrc('components/layout/AppShell.tsx');
    assert.match(appShell, /className="deck-backdrop"/);
    assert.match(appShell, /<PageCoverBackdrop\s*\/>/);
    const indexCss = readSrc('index.css');
    assert.match(indexCss, /\.deck-backdrop\s*\{/);
    const lyricsCss = readSrc('components/music/lyrics/lyrics-backdrop.css');
    assert.match(lyricsCss, /\.lyrics-backdrop-aura\s*\{/);

    // All primary & secondary routes expose [data-ui="page"] or [data-ui="moments"] for mobile.css overflow guards
    const pageRoutes = [
      'Home.tsx',
      'Search.tsx',
      'Settings.tsx',
      'OfflinePage.tsx',
      'PlaylistPage.tsx',
      'TrackPage.tsx',
      'UserPage.tsx',
      'ArtistPage.tsx',
      'AlbumPage.tsx',
      'Discover.tsx',
      'Login.tsx',
    ];
    for (const file of pageRoutes) {
      const content = readSrc(`pages/${file}`);
      assert.match(content, /data-ui="page"/, `${file} must expose data-ui="page"`);
    }
    assert.match(readSrc('pages/Moments.tsx'), /data-ui="moments"/);
    assert.match(readSrc('components/library/LibraryFrame.tsx'), /data-ui="page"/);
    assert.match(readSrc('pages/Library.tsx'), /LibraryFrame/);
    assert.match(readSrc('pages/LibraryCollection.tsx'), /LibraryFrame/);
  });

  test('headless browser viewport check (360x800 & 412x915) against built desktop/dist/', async (t) => {
    const browserPath = findHeadlessBrowser();
    if (!browserPath || !existsSync(join(DIST_ROOT, 'index.html'))) {
      t.skip('Headless browser or desktop/dist/index.html not present');
      return;
    }

    const userDataDir = mkdtempSync(join(tmpdir(), 'scd-mobile-ui-'));
    const server = createServer((req, res) => {
      const cleanUrl = (req.url ?? '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      let filePath = join(DIST_ROOT, rel);
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        filePath = join(DIST_ROOT, 'index.html');
      }
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });

    let proc: ChildProcess | null = null;
    let ws: WebSocket | null = null;

    try {
      await new Promise<void>((resolveListen) =>
        server.listen(0, '127.0.0.1', () => resolveListen()),
      );
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      proc = spawn(
        browserPath,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-first-run',
          '--no-default-browser-check',
          '--remote-debugging-port=0',
          `--user-data-dir=${userDataDir}`,
          'about:blank',
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );

      const wsEndpoint = await new Promise<string>((resolveWs, rejectWs) => {
        const timer = setTimeout(
          () => rejectWs(new Error('Browser DevTools startup timed out')),
          6000,
        );
        let stderrBuf = '';
        proc!.stderr!.on('data', (chunk: Buffer) => {
          stderrBuf += chunk.toString('utf8');
          const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
          if (m) {
            clearTimeout(timer);
            resolveWs(m[1]);
          }
        });
        proc!.once('exit', (code) => {
          clearTimeout(timer);
          rejectWs(new Error(`Browser exited early with code ${code}`));
        });
      });

      const devPort = new URL(wsEndpoint).port;
      const targets = (await (
        await fetch(`http://127.0.0.1:${devPort}/json/list`)
      ).json()) as Array<{
        type: string;
        webSocketDebuggerUrl: string;
      }>;
      const pageTarget = targets.find((x) => x.type === 'page') ?? targets[0];
      assert.ok(pageTarget?.webSocketDebuggerUrl, 'CDP page target must exist');

      ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
      await new Promise<void>((resolveOpen, rejectOpen) => {
        ws!.addEventListener('open', () => resolveOpen(), { once: true });
        ws!.addEventListener('error', () => rejectOpen(new Error('CDP WS error')), { once: true });
      });

      let cdpId = 1;
      const pending = new Map<
        number,
        { resolve: (v: unknown) => void; reject: (e: Error) => void }
      >();
      const cdpErrors: string[] = [];
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data)) as {
          id?: number;
          method?: string;
          params?: {
            args?: Array<{ value?: unknown; description?: string }>;
            exceptionDetails?: { text?: string; exception?: { description?: string } };
          };
          result?: unknown;
          error?: { message: string };
        };
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.args) {
          const line = msg.params.args.map((a) => String(a.description ?? a.value ?? '')).join(' ');
          if (line.includes('Error') || line.includes('Boundary')) cdpErrors.push(line);
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          cdpErrors.push(
            msg.params?.exceptionDetails?.exception?.description ??
              msg.params?.exceptionDetails?.text ??
              'exceptionThrown',
          );
        }
        if (msg.id && pending.has(msg.id)) {
          const p = pending.get(msg.id)!;
          pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message));
          else p.resolve(msg.result);
        }
      });

      const cdp = (method: string, params: Record<string, unknown> = {}) =>
        new Promise<Record<string, unknown>>((resolveCmd, rejectCmd) => {
          const id = cdpId++;
          const timer = setTimeout(() => {
            pending.delete(id);
            rejectCmd(new Error(`CDP timeout: ${method}`));
          }, 5000);
          pending.set(id, {
            resolve: (v) => {
              clearTimeout(timer);
              resolveCmd((v ?? {}) as Record<string, unknown>);
            },
            reject: (e) => {
              clearTimeout(timer);
              rejectCmd(e);
            },
          });
          ws!.send(JSON.stringify({ id, method, params }));
        });

      await cdp('Page.enable');
      await cdp('Runtime.enable');

      // Inject Android UA/seam & minimal Tauri v2 IPC mock before first script runs
      await cdp('Page.addScriptToEvaluateOnNewDocument', {
        source: `
          const params = new URLSearchParams(location.search);
          const cdpAuth = params.get('cdp_auth') === '1';
          const cdpScheme = params.get('cdp_scheme') || 'dark';
          const makeTrack = (i) => ({
            id: i,
            urn: 'soundcloud:tracks:' + i,
            title: 'Track Title ' + i + ' Long Enough To Test Truncation',
            duration: 180000,
            artwork_url: null,
            user: {
              id: 100 + i,
              urn: 'soundcloud:users:' + (100 + i),
              username: 'Artist ' + i,
              avatar_url: '',
              permalink_url: 'https://soundcloud.com/artist-' + i,
            },
          });
          const tracks80 = Array.from({ length: 80 }, (_, idx) => makeTrack(idx + 1));
          const mockFiles = cdpAuth
            ? {
                'sc-player.json': JSON.stringify({
                  state: {
                    volume: 70,
                    volumeBeforeMute: 70,
                    currentTrack: tracks80[0],
                    queue: tracks80,
                    queueIndex: 0,
                    shuffle: false,
                    repeat: 'off',
                    playbackRate: 1,
                    pitchSemitones: 0,
                    pitchControlMode: 'auto',
                  },
                  version: 4,
                }),
                'sc-settings.json': JSON.stringify({
                  state: { scheme: cdpScheme },
                  version: 29,
                }),
              }
            : {};

          function encodeNetFrame(status, jsonObj) {
            const enc = new TextEncoder();
            const head = enc.encode(JSON.stringify({
              status,
              statusText: 'OK',
              headers: [['content-type', 'application/json']],
              url: 'https://api.mock/',
            }));
            const body = enc.encode(JSON.stringify(jsonObj));
            const out = new Uint8Array(4 + head.length + body.length);
            new DataView(out.buffer).setUint32(0, head.length, false);
            out.set(head, 4);
            out.set(body, 4 + head.length);
            return Array.from(out);
          }

          function mockNetResponse(url) {
            let pathname = '';
            try {
              pathname = new URL(url, 'https://api.mock').pathname;
            } catch {
              pathname = String(url);
            }
            if (
              pathname.includes('/blocked-artists') ||
              pathname.includes('/dislikes') ||
              pathname.includes('/superlikes')
            ) {
              return { collection: [], items: [], ids: [], has_more: false };
            }
            if (pathname.includes('/news')) {
              return { items: [] };
            }
            if (pathname.includes('/subscription')) {
              return { active: true, plan: 'pro' };
            }
            if (pathname.endsWith('/me')) {
              return {
                id: 1,
                urn: 'soundcloud:users:1',
                username: 'MobileTester',
                avatar_url: '',
                permalink_url: 'https://soundcloud.com/mobile',
                followers_count: 10,
                followings_count: 5,
                track_count: 2,
                playlist_count: 1,
                likes_count: 20,
              };
            }
            if (pathname.includes('/discover/summary')) {
              return { artists_count: 12, albums_count: 18, fresh_count: 4, fresh_window_days: 7 };
            }
            if (pathname.includes('/discover/spotlight')) {
              return {
                items: [
                  {
                    kind: 'album',
                    album: {
                      id: 'test-album-1',
                      title: 'Test Album Spotlight',
                      type: 'album',
                      release_year: 2025,
                      confidence: 0.9,
                      primary_artist: { id: 'artist-1', name: 'Primary Artist' },
                      track_count: 8,
                      total_duration_ms: 1440000,
                      popularity: 95,
                      star: true,
                    },
                  },
                  {
                    kind: 'artist',
                    artist: {
                      id: 'artist-1',
                      name: 'Primary Artist',
                      confidence: 0.9,
                      track_count_primary: 12,
                      track_count_featured: 3,
                      album_count: 2,
                      monthly_listeners: 10000,
                      trending: 10,
                      popularity: 90,
                      tags: ['electronic'],
                      star: true,
                    },
                  },
                ],
              };
            }
            if (pathname.includes('/discover/albums/by-year')) {
              return {
                buckets: [
                  {
                    year: 2025,
                    items: [
                      {
                        id: 'test-album-1',
                        title: 'Test Album By Year',
                        type: 'album',
                        release_year: 2025,
                        confidence: 0.9,
                        primary_artist: { id: 'artist-1', name: 'Primary Artist' },
                        track_count: 8,
                        total_duration_ms: 1440000,
                        popularity: 95,
                        star: false,
                      },
                    ],
                  },
                ],
              };
            }
            if (pathname.endsWith('/discover/albums')) {
              return {
                items: [
                  {
                    id: 'test-album-1',
                    title: 'Test Album Flat',
                    type: 'album',
                    release_year: 2025,
                    confidence: 0.9,
                    primary_artist: { id: 'artist-1', name: 'Primary Artist' },
                    track_count: 8,
                    total_duration_ms: 1440000,
                    popularity: 95,
                    star: false,
                  },
                ],
                next_cursor: null,
              };
            }
            if (pathname.includes('/discover/artists')) {
              return {
                items: [
                  {
                    id: 'artist-1',
                    name: 'Primary Artist',
                    confidence: 0.9,
                    track_count_primary: 12,
                    track_count_featured: 3,
                    album_count: 2,
                    monthly_listeners: 10000,
                    trending: 10,
                    popularity: 90,
                    tags: ['electronic'],
                    star: false,
                  },
                ],
                next_cursor: null,
              };
            }
            if (pathname.includes('/discover/tags')) {
              return { items: [{ id: 'electronic', label: 'Electronic', count: 10 }], next_cursor: null };
            }
            if (pathname.includes('/albums/')) {
              return {
                id: 'test-album-1',
                title: 'Test Album With Very Long Title For Mobile Wrapping Guard',
                cover_url: null,
                type: 'album',
                confidence: 0.9,
                primary_artist: { id: 'artist-1', name: 'Primary Artist', verified: true },
                artists: [{ id: 'artist-1', name: 'Primary Artist', role: 'primary' }],
                tracks: tracks80.slice(0, 4),
              };
            }
            if (pathname.includes('/playlists/')) {
              if (pathname.endsWith('/tracks')) {
                return { collection: tracks80.slice(0, 12), page: 0, page_size: 200, has_more: false };
              }
              return {
                kind: 'playlist',
                id: 1,
                urn: 'soundcloud:playlists:1',
                title: 'Roadtrip Playlist Long Title',
                description: 'Test playlist',
                duration: 720000,
                artwork_url: null,
                genre: 'Electronic',
                tag_list: '',
                track_count: 12,
                created_at: new Date().toISOString(),
                last_modified: new Date().toISOString(),
                sharing: 'public',
                playlist_type: '',
                tracks: tracks80.slice(0, 12),
                user: { id: 1, urn: 'soundcloud:users:1', username: 'MobileTester', avatar_url: '' },
              };
            }
            if (pathname.includes('/comments')) {
              return {
                collection: [
                  {
                    id: 1,
                    body: 'Great track on mobile viewport!',
                    created_at: new Date().toISOString(),
                    timestamp: 10000,
                    user: { id: 1, urn: 'soundcloud:users:1', username: 'MobileTester', avatar_url: '' },
                  },
                ],
                has_more: false,
              };
            }
            if (new RegExp('/tracks/[^/]+$').test(pathname)) {
              return tracks80[0];
            }
            if (pathname.includes('/users/')) {
              if (
                pathname.endsWith('/tracks') ||
                pathname.endsWith('/likes') ||
                pathname.endsWith('/playlists')
              ) {
                return { collection: tracks80.slice(0, 4), has_more: false };
              }
              return {
                id: 1,
                urn: 'soundcloud:users:1',
                username: 'MobileTester',
                avatar_url: '',
                permalink_url: 'https://soundcloud.com/mobile',
                followers_count: 10,
                followings_count: 5,
                track_count: 2,
                playlist_count: 1,
              };
            }
            if (pathname.includes('/history')) {
              return { collection: [], total: 0, has_more: false };
            }
            return { collection: tracks80.slice(0, 6), items: tracks80.slice(0, 6), has_more: false };
          }

          window.__SCD_ANDROID__ = true;
          window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
          window.__TAURI_INTERNALS__ = {
            metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
            unregisterCallback: () => {},
            transformCallback: (cb) => {
              const id = Math.floor(Math.random() * 1e9);
              window['_' + id] = cb;
              return id;
            },
            convertFileSrc: (p) => p,
            invoke: async (cmd, args) => {
              if (cmd === 'get_server_ports') return [0, 0];
              if (cmd === 'auth_status') return { token: cdpAuth ? 'cdp-token' : null, premium: cdpAuth };
              if (cmd === 'edge_config') return { host: 'main' };
              if (cmd === 'net_status_verdict') return null;
              if (cmd === 'net_fetch') {
                return encodeNetFrame(200, mockNetResponse(args?.request?.url || ''));
              }
              if (cmd === 'plugin:event|listen') return 1;
              if (cmd === 'plugin:fs|exists') {
                const path = String(args?.path || '');
                return path in mockFiles;
              }
              if (cmd === 'plugin:fs|read_text_file') {
                const path = String(args?.path || '');
                return new TextEncoder().encode(mockFiles[path] || '').buffer;
              }
              return null;
            },
          };
        `,
      });

      const routeFailures: string[] = [];

      for (const [width, height] of [
        [360, 800],
        [412, 915],
      ] as const) {
        await cdp('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 2,
          mobile: true,
        });
        await cdp('Page.navigate', { url: `${baseUrl}/` });

        // Poll up to 4s until React mounts [data-ui="page"]
        const deadline = Date.now() + 4000;
        let metrics: {
          mounted: boolean;
          scrollWidth: number;
          innerWidth: number;
          pageMobile: string | null;
          bodyBg: string;
          paperVar: string;
          surfaceVar: string;
          ctrlVar: string;
          popVar: string;
          cardRadius: string | null;
          cardShadow: string | null;
          cardBackdrop: string | null;
        } | null = null;

        while (Date.now() < deadline) {
          const evalRes = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const page = document.querySelector('[data-ui="page"]');
              if (!page) return { mounted: false };
              const rs = getComputedStyle(document.documentElement);
              const rootEl = document.getElementById('root');
              const rootStyle = rootEl ? getComputedStyle(rootEl) : getComputedStyle(document.body);
              const card = page.querySelector('.rounded-\\\\[16px\\\\]');
              const cs = card ? getComputedStyle(card) : null;
              return {
                mounted: true,
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                pageMobile: page.getAttribute('data-mobile'),
                bodyBg: rootStyle.backgroundColor,
                paperVar: rs.getPropertyValue('--paper').trim(),
                surfaceVar: rs.getPropertyValue('--surface').trim(),
                ctrlVar: rs.getPropertyValue('--surface-ctrl').trim(),
                popVar: rs.getPropertyValue('--surface-pop').trim(),
                cardRadius: cs ? cs.borderRadius : null,
                cardShadow: cs ? cs.boxShadow : null,
                cardBackdrop: cs ? (cs.backdropFilter || cs.webkitBackdropFilter || 'none') : null,
              };
            })()`,
          });
          const val = (evalRes.result as { value?: typeof metrics })?.value;
          if (val?.mounted) {
            metrics = val;
            break;
          }
          await new Promise((r) => setTimeout(r, 80));
        }

        assert.ok(metrics?.mounted, `Page did not mount at ${width}x${height}`);
        assert.ok(
          metrics.scrollWidth <= metrics.innerWidth,
          `Horizontal overflow on Login at ${width}x${height}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
        );
        assert.equal(metrics.pageMobile, '1');
        assert.equal(metrics.bodyBg, 'rgb(8, 8, 10)');
        assert.equal(metrics.paperVar, '8 8 10');
        assert.equal(metrics.surfaceVar, '20 20 22');
        assert.equal(metrics.ctrlVar, '#1d1d20');
        assert.equal(metrics.popVar, '#252529');
        assert.equal(metrics.cardRadius, '16px');
        assert.equal(metrics.cardShadow, 'none');
        assert.equal(metrics.cardBackdrop, 'none');

        // Enter AppShell via OfflineEntryCard -> verify AppShell, MobileTopBar, MobileBottomNav & Settings
        await cdp('Runtime.evaluate', {
          expression: `(() => {
            const btns = document.querySelectorAll('[data-page="login"] button');
            const offlineBtn = btns[btns.length - 1];
            if (offlineBtn) offlineBtn.click();
          })()`,
        });

        const shellDeadline = Date.now() + 4000;
        let shellMetrics: {
          mounted: boolean;
          scrollWidth: number;
          innerWidth: number;
          appMobile: string | null;
          hasTopBar: boolean;
          navTabCount: number;
          navBg: string | null;
        } | null = null;
        while (Date.now() < shellDeadline) {
          const evalRes = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const app = document.querySelector('[data-ui="app"][data-mobile="1"]');
              const offlinePage = document.querySelector('[data-ui="page"][data-page="offline"]');
              if (!app || !offlinePage) return { mounted: false };
              const nav = document.querySelector('[data-ui="mobile-bottom-nav"]');
              return {
                mounted: true,
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                appMobile: app.getAttribute('data-mobile'),
                hasTopBar: !!document.querySelector('[data-ui="mobile-topbar"]'),
                navTabCount: document.querySelectorAll('[data-ui="mobile-nav-tab"]').length,
                navBg: nav ? getComputedStyle(nav).backgroundColor : null,
              };
            })()`,
          });
          const val = (evalRes.result as { value?: typeof shellMetrics })?.value;
          if (val?.mounted) {
            shellMetrics = val;
            break;
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.ok(shellMetrics?.mounted, `AppShell/Offline did not mount at ${width}x${height}`);
        assert.ok(
          shellMetrics.scrollWidth <= shellMetrics.innerWidth,
          `Horizontal overflow on Offline shell at ${width}x${height}: scrollWidth=${shellMetrics.scrollWidth} > innerWidth=${shellMetrics.innerWidth}`,
        );
        assert.equal(shellMetrics.appMobile, '1');
        assert.equal(shellMetrics.hasTopBar, true);
        assert.equal(shellMetrics.navTabCount, 5);
        assert.equal(shellMetrics.navBg, 'rgb(20, 20, 22)');

        // Navigate to Settings via bottom nav link and verify zero horizontal overflow
        await cdp('Runtime.evaluate', {
          expression: `document.querySelector('[data-ui="mobile-bottom-nav"] a[href="/settings"]')?.click()`,
        });
        const setDeadline = Date.now() + 4000;
        let setMetrics: { mounted: boolean; scrollWidth: number; innerWidth: number } | null = null;
        while (Date.now() < setDeadline) {
          const evalRes = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const p = document.querySelector('[data-ui="page"][data-page="settings"]');
              if (!p) return { mounted: false };
              return { mounted: true, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
            })()`,
          });
          const val = (evalRes.result as { value?: typeof setMetrics })?.value;
          if (val?.mounted) {
            setMetrics = val;
            break;
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.ok(setMetrics?.mounted, `Settings page did not mount at ${width}x${height}`);
        assert.ok(
          setMetrics.scrollWidth <= setMetrics.innerWidth,
          `Horizontal overflow on Settings at ${width}x${height}: scrollWidth=${setMetrics.scrollWidth} > innerWidth=${setMetrics.innerWidth}`,
        );

        // Pass B (Authenticated Dark): verify primary & secondary routes, QueuePanel virtualization,
        // MobilePlayerSheet --paper bg, Moments nav clearance, LyricsPanel header/controls/TrackColumn, & Settings .set-tip
        await cdp('Page.navigate', { url: `${baseUrl}/home?cdp_auth=1&cdp_scheme=dark` });

        const authDeadline = Date.now() + 5000;
        let authMounted = false;
        while (Date.now() < authDeadline) {
          const evalRes = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `Boolean(document.querySelector('[data-ui="app"][data-mobile="1"]') && document.querySelector('[data-ui="mobile-mini-player"]'))`,
          });
          if ((evalRes.result as { value?: boolean })?.value) {
            authMounted = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 80));
        }
        assert.ok(
          authMounted,
          `Authenticated AppShell + MiniPlayer did not mount at ${width}x${height}`,
        );

        const checkRouteOverflow = async (routePath: string, waitSelector: string) => {
          await cdp('Runtime.evaluate', {
            expression: `(() => {
              window.history.pushState({}, '', ${JSON.stringify(routePath)});
              window.dispatchEvent(new PopStateEvent('popstate'));
            })()`,
          });
          const dl = Date.now() + 4000;
          let res: {
            mounted: boolean;
            scrollWidth: number;
            targetScrollWidth: number;
            innerWidth: number;
            overflowingChildren: string[];
            debug?: string;
          } | null = null;
          while (Date.now() < dl) {
            const evalRes = await cdp('Runtime.evaluate', {
              returnByValue: true,
              expression: `(() => {
                const target = document.querySelector(${JSON.stringify(waitSelector)});
                if (!target) {
                  const uis = [...document.querySelectorAll('[data-ui],[data-page]')].map(e => e.getAttribute('data-ui') + ':' + e.getAttribute('data-page')).join(',');
                  return { mounted: false, debug: location.pathname + ' uis=[' + uis + '] text=' + (document.body.innerText || '').slice(0, 140) };
                }
                const overflowing = [];
                const vw = window.innerWidth;
                const hasClippedOrScrollAncestor = (node) => {
                  let cur = node.parentElement;
                  while (cur && cur !== target) {
                    const ox = getComputedStyle(cur).overflowX;
                    if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true;
                    cur = cur.parentElement;
                  }
                  return false;
                };
                for (const el of target.querySelectorAll('*')) {
                  const cs = getComputedStyle(el);
                  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
                  const r = el.getBoundingClientRect();
                  if (r.width === 0 || r.height === 0) continue;
                  if (r.right > vw + 2 && !hasClippedOrScrollAncestor(el)) {
                    overflowing.push(el.tagName + '.' + String(el.className || '').slice(0, 40) + '@' + Math.round(r.right));
                    if (overflowing.length >= 5) break;
                  }
                }
                return {
                  mounted: true,
                  scrollWidth: document.documentElement.scrollWidth,
                  targetScrollWidth: target.scrollWidth,
                  innerWidth: vw,
                  overflowingChildren: overflowing,
                };
              })()`,
            });
            const val = (evalRes.result as { value?: typeof res })?.value;
            if (val) res = val;
            if (val?.mounted) {
              break;
            }
            await new Promise((r) => setTimeout(r, 80));
          }
          assert.ok(
            res?.mounted,
            `Route ${routePath} did not mount (${waitSelector}) at ${width}x${height}: ${res?.debug} | errors=${cdpErrors.slice(-5).join(' ; ')}`,
          );
          assert.ok(
            res.scrollWidth <= res.innerWidth && res.targetScrollWidth <= res.innerWidth,
            `Overflow on ${routePath} at ${width}x${height}: doc=${res.scrollWidth}, target=${res.targetScrollWidth} > ${res.innerWidth}`,
          );
          assert.deepEqual(
            res.overflowingChildren,
            [],
            `Child element clipped/overflowed past viewport on ${routePath} at ${width}x${height}: ${res.overflowingChildren.join(', ')}`,
          );
        };

        for (const [routePath, sel] of [
          ['/home', '[data-ui="page"][data-page="home"]'],
          ['/search', '[data-ui="page"][data-page="search"]'],
          ['/library', '[data-ui="page"][data-page="library"]'],
          ['/library/likes', '[data-ui="page"][data-page="library"]'],
          ['/offline', '[data-ui="page"][data-page="offline"]'],
          ['/discover', '[data-ui="page"][data-page="discover"]'],
          ['/track/soundcloud%3Atracks%3A1', '[data-ui="page"][data-page="track"]'],
          ['/user/soundcloud%3Ausers%3A1', '[data-ui="page"][data-page="user"]'],
          ['/playlist/soundcloud%3Aplaylists%3A1', '[data-ui="page"][data-page="playlist"]'],
          ['/album/test-album-1', '[data-ui="album-hero"]'],
          ['/settings', '[data-ui="page"][data-page="settings"]'],
          ['/moments', '[data-ui="moments"]'],
        ] as const) {
          try {
            await checkRouteOverflow(routePath, sel);
          } catch (err) {
            routeFailures.push(err instanceof Error ? err.message : String(err));
          }
        }

        // Moments clears MobileBottomNav with zero overlap
        try {
          const momentsOverlap = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const m = document.querySelector('[data-ui="moments"]');
              const nav = document.querySelector('[data-ui="mobile-bottom-nav"]');
              if (!m || !nav) return null;
              return {
                momentsBottom: m.getBoundingClientRect().bottom,
                navTop: nav.getBoundingClientRect().top,
              };
            })()`,
          });
          const moVal = (
            momentsOverlap.result as { value?: { momentsBottom: number; navTop: number } }
          )?.value;
          assert.ok(moVal, 'Moments and MobileBottomNav rects must exist');
          assert.ok(
            moVal.momentsBottom <= moVal.navTop + 1,
            `Moments (${moVal.momentsBottom}) overlapped MobileBottomNav (${moVal.navTop})`,
          );
        } catch (err) {
          routeFailures.push(err instanceof Error ? err.message : String(err));
        }

        // Navigate back to /home so MobileMiniPlayer is visible for QueuePanel / Sheet / Lyrics checks
        try {
          await checkRouteOverflow('/home', '[data-ui="page"][data-page="home"]');
        } catch (err) {
          routeFailures.push(err instanceof Error ? err.message : String(err));
        }

        // Open QueuePanel -> verify 82dvh bounded height, scrollable [data-scroll-root], and @tanstack/react-virtual virtualization
        try {
          await cdp('Runtime.evaluate', {
            expression: `(() => {
              const btns = [...document.querySelectorAll('[data-ui="mobile-mini-player"] button[aria-pressed]')];
              btns[btns.length - 1]?.click();
            })()`,
          });
          const qDeadline = Date.now() + 4000;
          let qMetrics: {
            open: boolean;
            height: number;
            cssHeight: string;
            cssMaxHeight: string;
            cssTop: string;
            cssBottom: string;
            winH: number;
            scrollOverflowY: string;
            scrollHeight: number;
            clientHeight: number;
            renderedRows: number;
          } | null = null;
          while (Date.now() < qDeadline) {
            const evalRes = await cdp('Runtime.evaluate', {
              returnByValue: true,
              expression: `(() => {
                const q = document.querySelector('[data-ui="queue"][data-mobile="1"][data-state="open"]');
                if (!q) return null;
                const sr = q.querySelector('[data-scroll-root]');
                const rows = q.querySelectorAll('[data-ui="queue-item"]').length;
                if (!sr || rows === 0) return null;
                const cs = getComputedStyle(q);
                return {
                  open: true,
                  height: q.getBoundingClientRect().height,
                  cssHeight: cs.height,
                  cssMaxHeight: cs.maxHeight,
                  cssTop: cs.top,
                  cssBottom: cs.bottom,
                  winH: window.innerHeight,
                  scrollOverflowY: getComputedStyle(sr).overflowY,
                  scrollHeight: sr.scrollHeight,
                  clientHeight: sr.clientHeight,
                  renderedRows: rows,
                };
              })()`,
            });
            const val = (evalRes.result as { value?: typeof qMetrics })?.value;
            if (val?.open) {
              qMetrics = val;
              break;
            }
            await new Promise((r) => setTimeout(r, 80));
          }
          assert.ok(qMetrics?.open, `QueuePanel did not open at ${width}x${height}`);
          assert.ok(
            qMetrics.height <= Math.ceil(height * 0.83),
            `QueuePanel height ${qMetrics.height} exceeded 82dvh (${height * 0.82}) [cssH=${qMetrics.cssHeight}, maxH=${qMetrics.cssMaxHeight}, top=${qMetrics.cssTop}, bottom=${qMetrics.cssBottom}, winH=${qMetrics.winH}]`,
          );
          assert.equal(qMetrics.scrollOverflowY, 'auto');
          assert.ok(
            qMetrics.scrollHeight > qMetrics.clientHeight,
            'QueuePanel scroll root must be scrollable',
          );
          assert.ok(
            qMetrics.renderedRows > 0 && qMetrics.renderedRows < 80,
            `QueuePanel must virtualize 80 tracks (rendered ${qMetrics.renderedRows})`,
          );
        } catch (err) {
          routeFailures.push(err instanceof Error ? err.message : String(err));
        }

        // Close QueuePanel, open MobilePlayerSheet -> verify --paper background (#08080a)
        await cdp('Runtime.evaluate', {
          expression: `document.querySelector('.queue-scrim')?.click()`,
        });
        await new Promise((r) => setTimeout(r, 150));
        await cdp('Runtime.evaluate', {
          expression: `document.querySelector('[data-ui="mobile-mini-player"] button')?.click()`,
        });
        try {
          const sheetBgRes = await cdp('Runtime.evaluate', {
            returnByValue: true,
            expression: `(() => {
              const s = document.querySelector('[data-ui="mobile-player-sheet"]');
              return s ? getComputedStyle(s).backgroundColor : null;
            })()`,
          });
          assert.equal(
            (sheetBgRes.result as { value?: string })?.value,
            'rgb(8, 8, 10)',
            'MobilePlayerSheet dark background must use --paper (#08080a)',
          );
        } catch (err) {
          routeFailures.push(err instanceof Error ? err.message : String(err));
        }

        // Open LyricsPanel at 360x800 -> verify no header tab/button overlap, >=44px buttons, no TrackColumn clipping
        if (width === 360) {
          try {
            await cdp('Runtime.evaluate', {
              expression: `(() => {
                const s = document.querySelector('[data-ui="mobile-player-sheet"]');
                const btns = s ? s.querySelectorAll('.rounded-\\\\[16px\\\\] button') : [];
                if (btns[1]) btns[1].click();
              })()`,
            });
            const lyrDeadline = Date.now() + 4000;
            let lyrMetrics: {
              mounted: boolean;
              tabRight: number;
              clusterLeft: number;
              minBtnWidth: number;
              minBtnHeight: number;
              trackColScrollW: number;
              trackColClientW: number;
            } | null = null;
            while (Date.now() < lyrDeadline) {
              const evalRes = await cdp('Runtime.evaluate', {
                returnByValue: true,
                expression: `(() => {
                  const l = document.querySelector('[data-ui="lyrics"][data-mobile="1"]');
                  const tc = document.querySelector('[data-ui="lyrics-track-col"]');
                  if (!l || !tc) return { mounted: false };
                  const header = l.children[1];
                  const pills = header ? [...header.children] : [];
                  const tabRect = pills[0]?.getBoundingClientRect();
                  const clusterRect = pills[1]?.getBoundingClientRect();
                  const btns = [...l.querySelectorAll('button.rounded-full')].filter((b) => {
                    const r = b.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 && !b.className.includes('opacity-0');
                  });
                  const widths = btns.map((b) => b.getBoundingClientRect().width);
                  const heights = btns.map((b) => b.getBoundingClientRect().height);
                  return {
                    mounted: true,
                    tabRight: tabRect ? tabRect.right : 0,
                    clusterLeft: clusterRect ? clusterRect.left : 999,
                    minBtnWidth: Math.min(...widths),
                    minBtnHeight: Math.min(...heights),
                    trackColScrollW: tc.scrollWidth,
                    trackColClientW: tc.clientWidth,
                  };
                })()`,
              });
              const val = (evalRes.result as { value?: typeof lyrMetrics })?.value;
              if (val?.mounted) {
                lyrMetrics = val;
                break;
              }
              await new Promise((r) => setTimeout(r, 80));
            }
            assert.ok(lyrMetrics?.mounted, 'LyricsPanel did not mount at 360x800');
            assert.ok(
              lyrMetrics.tabRight <= lyrMetrics.clusterLeft + 1,
              `LyricsHeader tabs (${lyrMetrics.tabRight}) overlapped right cluster (${lyrMetrics.clusterLeft})`,
            );
            assert.ok(
              lyrMetrics.minBtnWidth >= 43.5 && lyrMetrics.minBtnHeight >= 43.5,
              `Lyrics mobile button smaller than 44px: ${lyrMetrics.minBtnWidth}x${lyrMetrics.minBtnHeight}`,
            );
            assert.ok(
              lyrMetrics.trackColScrollW <= lyrMetrics.trackColClientW,
              `TrackColumn clipped at 360x800: ${lyrMetrics.trackColScrollW} > ${lyrMetrics.trackColClientW}`,
            );
          } catch (err) {
            routeFailures.push(err instanceof Error ? err.message : String(err));
          }
        }
      }

      // Pass C: White scheme verification at 360x800
      await cdp('Emulation.setDeviceMetricsOverride', {
        width: 360,
        height: 800,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await cdp('Page.navigate', { url: `${baseUrl}/home?cdp_auth=1&cdp_scheme=white` });
      const whiteDeadline = Date.now() + 5000;
      let whiteMetrics: {
        ready: boolean;
        scheme: string | null;
        paperVar: string;
        scrollWidth: number;
        innerWidth: number;
      } | null = null;
      while (Date.now() < whiteDeadline) {
        const evalRes = await cdp('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const scheme = document.documentElement.getAttribute('data-scheme');
            const mp = document.querySelector('[data-ui="mobile-mini-player"]');
            if (scheme !== 'white' || !mp) return { ready: false };
            return {
              ready: true,
              scheme,
              paperVar: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(),
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
            };
          })()`,
        });
        const val = (evalRes.result as { value?: typeof whiteMetrics })?.value;
        if (val?.ready) {
          whiteMetrics = val;
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }
      assert.ok(whiteMetrics?.ready, 'White scheme mobile shell did not mount at 360x800');
      assert.equal(whiteMetrics.scheme, 'white');
      assert.equal(whiteMetrics.paperVar, '245 245 247');
      assert.ok(whiteMetrics.scrollWidth <= whiteMetrics.innerWidth);
      await cdp('Runtime.evaluate', {
        expression: `document.querySelector('[data-ui="mobile-mini-player"] button')?.click()`,
      });
      const whiteSheetBg = await cdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const s = document.querySelector('[data-ui="mobile-player-sheet"]');
          return s ? getComputedStyle(s).backgroundColor : null;
        })()`,
      });
      try {
        assert.equal(
          (whiteSheetBg.result as { value?: string })?.value,
          'rgb(245, 245, 247)',
          'MobilePlayerSheet white scheme background must use --paper (#f5f5f7)',
        );
      } catch (err) {
        routeFailures.push(err instanceof Error ? err.message : String(err));
      }
      assert.deepEqual(
        routeFailures,
        [],
        `Mobile viewport route overflow/mount failures:\n${routeFailures.join('\n')}`,
      );
    } finally {
      try {
        ws?.close();
      } catch {}
      if (proc && !proc.killed) {
        try {
          proc.kill('SIGKILL');
        } catch {}
        if (process.platform === 'win32' && proc.pid) {
          try {
            execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
          } catch {}
        }
      }
      server.close();
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {}
    }
  });
});

describe('Resource/performance audit, 7-locale parity & check-scheme', () => {
  test('QueuePanel uses @tanstack/react-virtual; zero unnecessary polling timers; visibilityState gating', () => {
    const queueList = readSrc('components/music/queue/QueueList.tsx');
    assert.match(queueList, /@tanstack\/react-virtual/);
    assert.match(queueList, /useVirtualizer/);

    // No polling setInterval in mobile UI or audio-android or sync engine/bindings/outbox/clock
    for (const rel of [
      'lib/sync/engine.ts',
      'lib/sync/bindings.ts',
      'lib/sync/outbox.ts',
      'lib/sync/clock.ts',
      'lib/audio-android.ts',
      'components/layout/MobileMiniPlayer.tsx',
      'components/layout/MobilePlayerSheet.tsx',
      'components/layout/AppShell.tsx',
    ]) {
      const src = readSrc(rel);
      assert.equal(/\bsetInterval\b/.test(src), false, `${rel} must not spawn polling setInterval`);
    }

    // supabase-transport heartbeat is visibility-gated
    const transport = readSrc('lib/sync/supabase-transport.ts');
    assert.match(transport, /visibilityState\s*===\s*['"]visible['"]/);

    // audio.ts, engine.ts, bindings.ts gate on visibilityState
    const audioTs = readSrc('lib/audio.ts');
    assert.match(audioTs, /visibilityState\s*===\s*['"]hidden['"]/);
    assert.match(audioTs, /visibilityState\s*===\s*['"]visible['"]/);
    assert.match(audioTs, /resyncAndroidAudio\(\)/);
    assert.match(readSrc('lib/sync/engine.ts'), /visibilityState\s*===\s*['"]visible['"]/);
    assert.match(readSrc('lib/sync/bindings.ts'), /visibilityState\s*===\s*['"]hidden['"]/);
  });

  test('7-locale parity for mobile.* and sync.cloud.* keys + settings-index + check-scheme', () => {
    const enLocale = readJson<{
      mobile: Record<string, string>;
      sync: { cloud: Record<string, string> };
    }>('i18n/locales/en.json');
    const mobileKeys = Object.keys(enLocale.mobile);
    const syncCloudKeys = Object.keys(enLocale.sync.cloud).filter(
      (k) => !k.startsWith('outboxCount'),
    );
    assert.ok(mobileKeys.length >= 10, 'en.json must define mobile.* keys');
    assert.ok(syncCloudKeys.length >= 20, 'en.json must define sync.cloud.* keys');

    for (const lang of LANGUAGES) {
      const loc = readJson<{
        mobile?: Record<string, string>;
        sync?: { cloud?: Record<string, string> };
      }>(`i18n/locales/${lang}.json`);
      for (const k of mobileKeys) {
        assert.ok(loc.mobile?.[k], `${lang}.json missing mobile.${k}`);
      }
      for (const k of syncCloudKeys) {
        assert.ok(loc.sync?.cloud?.[k], `${lang}.json missing sync.cloud.${k}`);
      }
      const hasOutboxPlural = Object.keys(loc.sync?.cloud ?? {}).some((k) =>
        k.startsWith('outboxCount'),
      );
      assert.ok(hasOutboxPlural, `${lang}.json missing sync.cloud.outboxCount plural form`);
    }

    const built = buildSettingsIndex(DESKTOP_ROOT);
    assert.deepEqual(built.problems, [], 'settings-index must report 0 problems');
    const syncIds = built.entries
      .filter((e: { id: string }) => e.id.startsWith('sync.cloud'))
      .map((e: { id: string }) => e.id);
    assert.ok(syncIds.length >= 6, 'SyncCard entries must be indexed by settings-index');

    for (const lang of LANGUAGES) {
      const searchPhrases = readJson<Record<string, string[]>>(`i18n/search/${lang}.json`);
      for (const id of syncIds) {
        assert.ok(
          (searchPhrases[id]?.length ?? 0) >= 5,
          `search/${lang}.json must have >=5 phrases for ${id}`,
        );
      }
    }

    // Run check-scheme.mjs logic across M1/M2/M3 files: zero violations allowed
    const checkRules = [
      /(^|[\s"'`:!])(?:[\w-]+:)*(text|bg|border|border-[trblxy]|ring|divide|from|via|to)-white\/[\d[]/,
      /^(?!.*(shadow|inset|glow|filter)).*rgba?\(\s*255\s*,\s*255\s*,\s*255\s*,/i,
    ];
    const touchedUiFiles = [
      'components/layout/AppShell.tsx',
      'components/layout/MobileTopBar.tsx',
      'components/layout/MobileBottomNav.tsx',
      'components/layout/MobileMiniPlayer.tsx',
      'components/layout/MobilePlayerSheet.tsx',
      'components/music/QueuePanel.tsx',
      'components/music/LyricsPanel.tsx',
      'components/settings/cards/SyncCard.tsx',
      'components/settings/registry.tsx',
      'pages/Home.tsx',
      'pages/Search.tsx',
      'pages/Library.tsx',
      'pages/Settings.tsx',
      'pages/Login.tsx',
      'lib/platform.ts',
      'lib/mobile-layout.ts',
      'lib/audio-android.ts',
      'lib/scproxy.ts',
      'lib/asset-url.ts',
      'lib/sync/types.ts',
      'lib/sync/clock.ts',
      'lib/sync/outbox.ts',
      'lib/sync/supabase-transport.ts',
      'lib/sync/engine.ts',
      'lib/sync/bindings.ts',
    ];
    for (const rel of touchedUiFiles) {
      const lines = readSrc(rel).split('\n');
      lines.forEach((line, idx) => {
        for (const pat of checkRules) {
          assert.equal(pat.test(line), false, `${rel}:${idx + 1} violates check-scheme rule`);
        }
      });
    }
  });
});
