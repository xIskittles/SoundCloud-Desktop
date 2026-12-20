import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { MockSyncServer, sha256Hex } from './helpers/mock-sync-server.ts';

const DESKTOP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_ROOT = join(DESKTOP_ROOT, 'src');

interface MockStorageController {
  files: Map<string, string>;
  deferredReads: Map<string, Promise<string | null>>;
  apiCalls: Array<{ path: string; method: string; body: unknown }>;
  apiHandler: ((path: string, init?: RequestInit) => unknown) | null;
  emittedEvents: Array<{ name: string; payload: unknown }>;
  invokedCommands: Array<{ cmd: string; args: unknown }>;
  reset(): void;
}

const gl = globalThis as Record<string, unknown>;
const mockCtrl: MockStorageController = {
  files: new Map<string, string>(),
  deferredReads: new Map<string, Promise<string | null>>(),
  apiCalls: [],
  apiHandler: null,
  emittedEvents: [],
  invokedCommands: [],
  reset() {
    this.files.clear();
    this.deferredReads.clear();
    this.apiCalls.length = 0;
    this.apiHandler = null;
    this.emittedEvents.length = 0;
    this.invokedCommands.length = 0;
  },
};
gl.__SCD_SYNC_TEST_CTRL__ = mockCtrl;
gl.__APP_VERSION__ ??= '9.1.0';
gl.IS_REACT_ACT_ENVIRONMENT = true;

let hooksInstalled = false;
function ensureTsHooks() {
  if (hooksInstalled) return;
  hooksInstalled = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('.css')) {
        return { url: 'virtual:empty-css', shortCircuit: true };
      }
      if (specifier === 'react-i18next') {
        return { url: 'virtual:react-i18next', shortCircuit: true };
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
        (specifier.endsWith('/lib/api') || specifier === '../lib/api' || specifier === './api') &&
        context.parentURL?.includes('/src/')
      ) {
        return { url: 'virtual:api', shortCircuit: true };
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
          source:
            "export const useTranslation = () => ({ t: (k) => k, i18n: { language: 'en' } }); export const initReactI18next = { type: '3rdParty', init() {} };",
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
      if (url === 'virtual:sonner') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'const fn = () => "toast-id"; export const toast = Object.assign(fn, { success: fn, error: fn, warning: fn, info: fn, dismiss: () => {} });',
        };
      }
      if (url.startsWith('virtual:tauri:')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_SYNC_TEST_CTRL__;
            export const invoke = async (cmd, args) => { ctrl().invokedCommands.push({ cmd, args }); return null; };
            export const convertFileSrc = (s) => s;
            export const listen = async () => () => {};
            export const emit = async (name, payload) => { ctrl().emittedEvents.push({ name, payload }); };
            export const openUrl = async () => {};
            export const getCurrentWindow = () => ({ label: 'main' });
            export const appDataDir = async () => '';
            export const appCacheDir = async () => '';
            export const join = async (...p) => p.join('/');
            export const BaseDirectory = { AppData: 1, AppCache: 2 };
            export const exists = async (p) => ctrl().files.has(p);
            export const readDir = async () => [];
            export const readFile = async () => new Uint8Array();
            export const readTextFile = async (p) => ctrl().files.get(p) ?? '';
            export const writeTextFile = async (p, v) => { ctrl().files.set(p, String(v)); };
            export const writeFile = async () => {};
            export const mkdir = async () => {};
            export const remove = async (p) => { ctrl().files.delete(p); };
            export const rename = async (a, b) => { const v = ctrl().files.get(a); if (v !== undefined) { ctrl().files.set(b, v); ctrl().files.delete(a); } };
            export const stat = async () => ({ size: 0 });
          `,
        };
      }
      if (url === 'virtual:tauri-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_SYNC_TEST_CTRL__;
            export const tauriStorage = {
              getItem: async (name) => {
                const key = name + '.json';
                const deferred = ctrl().deferredReads.get(key);
                if (deferred) return await deferred;
                return ctrl().files.get(key) ?? null;
              },
              setItem: async (name, value) => {
                ctrl().files.set(name + '.json', String(value));
              },
              removeItem: async (name) => {
                ctrl().files.delete(name + '.json');
              },
            };
            export const createThrottledJsonStorage = () => ({
              getItem: async (name) => {
                const raw = await tauriStorage.getItem(name);
                if (!raw) return null;
                try { return JSON.parse(raw); } catch { return null; }
              },
              setItem: (name, value) => { void tauriStorage.setItem(name, JSON.stringify(value)); },
              removeItem: (name) => { void tauriStorage.removeItem(name); },
            });
          `,
        };
      }
      if (url === 'virtual:api') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_SYNC_TEST_CTRL__;
            export class ApiError extends Error {
              constructor(status, code = '', message = '') {
                super(message || ('HTTP ' + status));
                this.status = status;
                this.code = code;
              }
            }
            export const isRefreshPending = () => false;
            export const getSessionId = () => 'test-session';
            export const setSessionId = () => {};
            export const fetchWithAuthFallback = async () => new Response(null, { status: 200 });
            export const requestedQuality = () => 'hq';
            export const wantsUpgrade = () => false;
            export const streamFallbackUrls = () => [];
            export const downloadFallbackUrls = () => [];
            export const buildStorageUrls = () => [];
            export const resolveTrackFromStreaming = async () => { throw new Error('stub'); };
            export const api = async (path, init = {}) => {
              let body = null;
              if (typeof init.body === 'string') {
                try { body = JSON.parse(init.body); } catch { body = init.body; }
              }
              ctrl().apiCalls.push({ path, method: init.method ?? 'GET', body });
              if (ctrl().apiHandler) return await ctrl().apiHandler(path, init);
              return {};
            };
            export const apiRequest = api;
          `,
        };
      }
      if (url === 'virtual:diagnostics') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            const ctrl = () => globalThis.__SCD_SYNC_TEST_CTRL__;
            export const trackedInvoke = async (cmd, args) => {
              ctrl().invokedCommands.push({ cmd, args });
              if (cmd === 'track_get_cache_info' || cmd === 'track_ensure_cached') {
                return { path: '/mock/track.m4a', quality: 'hq', source: 'api', acceptedShort: false };
              }
              if (cmd === 'audio_load_file') return { duration_secs: 180 };
              return null;
            };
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

interface PhoenixEnvelope {
  topic: string;
  event: string;
  payload: Record<string, unknown>;
  ref: string | null;
}

async function connectWs(wsUrl: string): Promise<{
  ws: WebSocket;
  nextMessage: (timeoutMs?: number) => Promise<PhoenixEnvelope>;
  send: (msg: Record<string, unknown>) => void;
  close: () => Promise<void>;
}> {
  const url = new URL(wsUrl);
  const ws = new WebSocket(url.toString());
  const queue: PhoenixEnvelope[] = [];
  const waiters: Array<(msg: PhoenixEnvelope) => void> = [];

  ws.addEventListener('message', (ev) => {
    const parsed = JSON.parse(String(ev.data)) as PhoenixEnvelope;
    const waiter = waiters.shift();
    if (waiter) waiter(parsed);
    else queue.push(parsed);
  });

  await new Promise<void>((resolve, reject) => {
    const onOpen = () => {
      ws.removeEventListener('error', onError);
      resolve();
    };
    const onError = () => {
      ws.removeEventListener('open', onOpen);
      reject(new Error('WebSocket failed to open'));
    };
    ws.addEventListener('open', onOpen, { once: true });
    ws.addEventListener('error', onError, { once: true });
  });

  return {
    ws,
    nextMessage(timeoutMs = 2000) {
      if (queue.length > 0) {
        return Promise.resolve(queue.shift()!);
      }
      return new Promise<PhoenixEnvelope>((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(onMsg);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for WS message (${timeoutMs}ms)`));
        }, timeoutMs);
        const onMsg = (msg: PhoenixEnvelope) => {
          clearTimeout(timer);
          resolve(msg);
        };
        waiters.push(onMsg);
      });
    },
    send(msg: Record<string, unknown>) {
      ws.send(JSON.stringify(msg));
    },
    async close() {
      if (ws.readyState === WebSocket.CLOSED) return;
      await new Promise<void>((resolve) => {
        ws.addEventListener('close', () => resolve(), { once: true });
        ws.close();
      });
    },
  };
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 3000,
  label = 'condition',
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Timed out waiting for ${label} (${timeoutMs}ms)`);
}

function makeEnvShim() {
  const winTarget = new EventTarget();
  const docTarget = new EventTarget();
  let online = true;
  let visibilityState: 'visible' | 'hidden' = 'visible';

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevNavigator = (globalThis as Record<string, unknown>).navigator;
  const prevNode = (globalThis as Record<string, unknown>).Node;
  const prevElement = (globalThis as Record<string, unknown>).Element;
  const prevHtmlElement = (globalThis as Record<string, unknown>).HTMLElement;
  const prevHtmlInputElement = (globalThis as Record<string, unknown>).HTMLInputElement;
  const prevHtmlTextAreaElement = (globalThis as Record<string, unknown>).HTMLTextAreaElement;
  const prevHtmlIFrameElement = (globalThis as Record<string, unknown>).HTMLIFrameElement;

  const docObj: Record<string, unknown> = { nodeType: 9 };

  class MiniNode {
    nodeType: number;
    nodeName: string;
    childNodes: MiniNode[] = [];
    parentNode: MiniNode | null = null;
    ownerDocument = docObj;
    private captureListeners = new Map<string, Set<(ev: unknown) => void>>();
    private bubbleListeners = new Map<string, Set<(ev: unknown) => void>>();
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
    appendChild(child: MiniNode) {
      return this.insertBefore(child, null);
    }
    insertBefore(child: MiniNode, ref: MiniNode | null) {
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
    removeChild(child: MiniNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    addEventListener(
      type: string,
      fn: (ev: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) {
      const isCapture = opts === true || (typeof opts === 'object' && Boolean(opts?.capture));
      const map = isCapture ? this.captureListeners : this.bubbleListeners;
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
      const isCapture = opts === true || (typeof opts === 'object' && Boolean(opts?.capture));
      const map = isCapture ? this.captureListeners : this.bubbleListeners;
      map.get(type)?.delete(fn);
    }
    dispatchEvent(ev: {
      type: string;
      bubbles?: boolean;
      target?: unknown;
      currentTarget?: unknown;
    }) {
      const eventObj =
        ev instanceof Event ? ev : new Event(ev.type, { bubbles: Boolean(ev.bubbles) });
      if (!eventObj.target) {
        Object.defineProperty(eventObj, 'target', { value: this, configurable: true });
      }
      const path: MiniNode[] = [];
      for (let cur: MiniNode | null = this; cur; cur = cur.parentNode) {
        path.push(cur);
      }
      for (let i = path.length - 1; i >= 0; i--) {
        Object.defineProperty(eventObj, 'currentTarget', { value: path[i], configurable: true });
        const set = path[i].captureListeners.get(eventObj.type);
        if (set) {
          for (const fn of [...set]) fn(eventObj);
        }
      }
      for (let i = 0; i < path.length; i++) {
        if (i > 0 && !eventObj.bubbles) break;
        Object.defineProperty(eventObj, 'currentTarget', { value: path[i], configurable: true });
        const set = path[i].bubbleListeners.get(eventObj.type);
        if (set) {
          for (const fn of [...set]) fn(eventObj);
        }
      }
      return true;
    }
  }

  class MiniText extends MiniNode {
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

  class MiniComment extends MiniNode {
    data: string;
    constructor(data: string) {
      super(8, '#comment');
      this.data = data;
    }
  }

  class MiniElement extends MiniNode {
    tagName: string;
    attributes = new Map<string, string>();
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    style: Record<string, string> = {};
    constructor(tag: string) {
      super(1, tag.toUpperCase());
      this.tagName = tag.toUpperCase();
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
    focus() {}
    blur() {}
    get textContent(): string {
      return this.childNodes.map((c) => (c as MiniText).textContent ?? '').join('');
    }
    set textContent(v: string) {
      this.childNodes = v ? [new MiniText(String(v))] : [];
    }
  }

  class MiniInputElement extends MiniElement {
    private _value = '';
    get type() {
      return this.getAttribute('type') ?? 'text';
    }
    set type(v: string) {
      this.setAttribute('type', String(v ?? 'text'));
    }
    get value() {
      return this._value;
    }
    set value(v: string) {
      this._value = String(v ?? '');
    }
  }

  class MiniTextAreaElement extends MiniElement {
    private _value = '';
    get value() {
      return this._value;
    }
    set value(v: string) {
      this._value = String(v ?? '');
    }
  }

  const body = new MiniElement('body');
  Object.assign(docObj, {
    defaultView: globalThis,
    activeElement: null,
    oninput: null,
    onchange: null,
    body,
    documentElement: new MiniElement('html'),
    get visibilityState() {
      return visibilityState;
    },
    createElement: (tag: string) =>
      tag.toLowerCase() === 'input'
        ? new MiniInputElement(tag)
        : tag.toLowerCase() === 'textarea'
          ? new MiniTextAreaElement(tag)
          : new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag),
    createTextNode: (t: string) => new MiniText(t),
    createComment: (t: string) => new MiniComment(t),
    addEventListener: docTarget.addEventListener.bind(docTarget),
    removeEventListener: docTarget.removeEventListener.bind(docTarget),
    dispatchEvent: docTarget.dispatchEvent.bind(docTarget),
  });

  Object.defineProperty(globalThis, 'window', {
    value: {
      document: docObj,
      addEventListener: winTarget.addEventListener.bind(winTarget),
      removeEventListener: winTarget.removeEventListener.bind(winTarget),
      dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
    },
    configurable: true,
  });

  Object.defineProperty(globalThis, 'document', {
    value: docObj,
    configurable: true,
  });

  Object.defineProperty(globalThis, 'navigator', {
    value: {
      get onLine() {
        return online;
      },
      userAgent: 'NodeTest',
      clipboard: { writeText: async () => {} },
    },
    configurable: true,
  });

  const glRef = globalThis as Record<string, unknown>;
  glRef.Node = MiniNode;
  glRef.Element = MiniElement;
  glRef.HTMLElement = MiniElement;
  glRef.HTMLInputElement = MiniInputElement;
  glRef.HTMLTextAreaElement = MiniTextAreaElement;
  glRef.HTMLIFrameElement = class MiniIFrameElement extends MiniElement {};

  return {
    createContainer: () => {
      const div = new MiniElement('div');
      body.appendChild(div);
      return div;
    },
    findAll(root: MiniNode, predicate: (el: MiniElement) => boolean, out: MiniElement[] = []) {
      for (const c of root.childNodes) {
        if (c instanceof MiniElement) {
          if (predicate(c)) out.push(c);
        }
        this.findAll(c, predicate, out);
      }
      return out;
    },
    setOnline(next: boolean) {
      online = next;
      winTarget.dispatchEvent(new Event(next ? 'online' : 'offline'));
    },
    setVisibility(next: 'visible' | 'hidden') {
      visibilityState = next;
      docTarget.dispatchEvent(new Event('visibilitychange'));
    },
    restore() {
      const restoreProp = (key: string, prev: unknown) => {
        if (prev === undefined) delete glRef[key];
        else Object.defineProperty(globalThis, key, { value: prev, configurable: true });
      };
      restoreProp('window', prevWindow);
      restoreProp('document', prevDocument);
      restoreProp('navigator', prevNavigator);
      restoreProp('Node', prevNode);
      restoreProp('Element', prevElement);
      restoreProp('HTMLElement', prevHtmlElement);
      restoreProp('HTMLInputElement', prevHtmlInputElement);
      restoreProp('HTMLTextAreaElement', prevHtmlTextAreaElement);
      restoreProp('HTMLIFrameElement', prevHtmlIFrameElement);
    },
  };
}

function makeTrackSummary(id: number, title = `Track ${id}`) {
  return {
    id,
    urn: `soundcloud:tracks:${id}`,
    title,
    duration: 180_000 + id * 1000,
    artwork_url: `https://i1.sndcdn.com/artworks-${id}-large.jpg`,
    user: {
      id: 1000 + id,
      urn: `soundcloud:users:${1000 + id}`,
      username: `Artist ${id}`,
      avatar_url: `https://i1.sndcdn.com/avatars-${id}-large.jpg`,
    },
  };
}

describe('MockSyncServer contract (HTTP PostgREST, RLS, clock offset & Phoenix WS)', () => {
  const server = new MockSyncServer();

  before(async () => {
    await server.start();
  });

  after(async () => {
    await server.close();
  });

  test('register_sync_account, PostgREST upsert/get, Date clock offset, and x-sync-key RLS isolation', async () => {
    server.resetData();
    server.setClockOffsetMs(12_000);

    const userA = 'soundcloud:users:101';
    const keyA = 'sync-secret-a';
    const userB = 'soundcloud:users:202';
    const keyB = 'sync-secret-b';

    const regA = await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_user_urn: userA, p_sync_key: keyA }),
    });
    assert.equal(regA.status, 200);
    const dateHeader = regA.headers.get('date');
    assert.ok(dateHeader, 'HTTP Date header must be present');
    const headerMs = Date.parse(dateHeader);
    assert.ok(headerMs - Date.now() >= 9_000, 'Date header should reflect simulated server offset');

    const regB = await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_user_urn: userB, p_sync_key: keyB }),
    });
    assert.equal(regB.status, 200);

    const hijack = await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_user_urn: userA, p_sync_key: 'wrong-key' }),
    });
    assert.equal(hijack.status, 403);

    const noKeyGet = await fetch(
      `${server.baseUrl}/rest/v1/sync_likes?user_urn=eq.${encodeURIComponent(userA)}`,
    );
    assert.equal(noKeyGet.status, 401);

    const crossUserWrite = await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates',
        'x-sync-key': keyB,
      },
      body: JSON.stringify({
        user_urn: userA,
        track_urn: 'soundcloud:tracks:999',
        liked: true,
        track_json: { id: 999, urn: 'soundcloud:tracks:999', title: 'Track 999' },
        updated_at: 1000,
        device_id: 'dev-b',
      }),
    });
    assert.equal(crossUserWrite.status, 403);

    const insertLike = await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates',
        'x-sync-key': keyA,
      },
      body: JSON.stringify({
        user_urn: userA,
        track_urn: 'soundcloud:tracks:1',
        liked: true,
        track_json: { id: 1, urn: 'soundcloud:tracks:1', title: 'One' },
        updated_at: 2000,
        device_id: 'desktop-1',
      }),
    });
    assert.equal(insertLike.status, 201);

    const updateLike = await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates',
        'x-sync-key': keyA,
      },
      body: JSON.stringify({
        user_urn: userA,
        track_urn: 'soundcloud:tracks:1',
        liked: false,
        track_json: { id: 1, urn: 'soundcloud:tracks:1', title: 'One' },
        updated_at: 3000,
        device_id: 'android-1',
      }),
    });
    assert.equal(updateLike.status, 201);

    const filtered = await fetch(
      `${server.baseUrl}/rest/v1/sync_likes?user_urn=eq.${encodeURIComponent(userA)}&updated_at=gt.2500`,
      { headers: { 'x-sync-key': keyA } },
    );
    assert.equal(filtered.status, 200);
    const rows = (await filtered.json()) as Array<{ liked: boolean; updated_at: number }>;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].liked, false);
    assert.equal(rows[0].updated_at, 3000);

    const crossGet = await fetch(
      `${server.baseUrl}/rest/v1/sync_likes?user_urn=eq.${encodeURIComponent(userA)}`,
      { headers: { 'x-sync-key': keyB } },
    );
    assert.equal(crossGet.status, 403);
  });

  test('Phoenix WebSocket enforces zero x-sync-key in URL, handles Broadcast sync_nudge, phx_join errors, phx_heartbeat & offline toggle', async () => {
    server.resetData();
    server.setOffline(false);

    const userA = 'soundcloud:users:101';
    const keyA = 'sync-secret-a';
    const userB = 'soundcloud:users:202';
    const keyB = 'sync-secret-b';

    for (const [u, k] of [
      [userA, keyA],
      [userB, keyB],
    ]) {
      await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ p_user_urn: u, p_sync_key: k }),
      });
    }

    for (const leakyParam of [`x-sync-key=${keyA}`, `sync_key=${keyA}`]) {
      await assert.rejects(
        () => connectWs(`${server.wsUrl}?${leakyParam}`),
        /WebSocket failed to open/,
        `WS URL containing ${leakyParam} must be rejected`,
      );
    }

    const clientA = await connectWs(server.wsUrl);
    const clientA2 = await connectWs(server.wsUrl);
    const clientB = await connectWs(server.wsUrl);

    try {
      const topicA = `realtime:sync:${sha256Hex(`${userA}:${keyA}`)}`;
      const topicB = `realtime:sync:${sha256Hex(`${userB}:${keyB}`)}`;

      server.setSimulateJoinError('simulated_join_rejected', { once: true });
      clientA.send({
        topic: topicA,
        event: 'phx_join',
        ref: '0',
        payload: { config: { broadcast: { self: false, ack: false } } },
      });
      const errJoinReply = await clientA.nextMessage();
      assert.equal(errJoinReply.event, 'phx_reply');
      assert.equal(errJoinReply.payload.status, 'error');

      clientA.send({
        topic: topicA,
        event: 'phx_join',
        ref: '1',
        payload: {
          headers: { 'x-sync-key': keyA },
          config: {
            broadcast: { self: false, ack: false },
            postgres_changes: [
              {
                event: '*',
                schema: 'public',
                table: 'sync_playback',
                filter: `user_urn=eq.${userA}`,
              },
              { event: '*', schema: 'public', table: 'sync_queue', filter: `user_urn=eq.${userA}` },
            ],
          },
        },
      });
      const joinReplyA = await clientA.nextMessage();
      assert.equal(joinReplyA.event, 'phx_reply');
      assert.equal(joinReplyA.payload.status, 'ok');

      clientA2.send({
        topic: topicA,
        event: 'phx_join',
        ref: '1',
        payload: { config: { broadcast: { self: false, ack: false } } },
      });
      const joinReplyA2 = await clientA2.nextMessage();
      assert.equal(joinReplyA2.payload.status, 'ok');

      clientB.send({
        topic: topicB,
        event: 'phx_join',
        ref: '1',
        payload: { config: { broadcast: { self: false, ack: false } } },
      });
      const joinReplyB = await clientB.nextMessage();
      assert.equal(joinReplyB.payload.status, 'ok');

      clientA.send({
        topic: topicA,
        event: 'broadcast',
        ref: '2',
        payload: {
          type: 'broadcast',
          event: 'sync_nudge',
          payload: { table: 'sync_likes', updated_at: 1234, device_id: 'desktop-1' },
        },
      });
      const nudgeOnA2 = await clientA2.nextMessage();
      assert.equal(nudgeOnA2.event, 'broadcast');
      assert.equal(nudgeOnA2.topic, topicA);
      assert.equal(nudgeOnA2.payload.event, 'sync_nudge');

      clientA.send({ topic: 'phoenix', event: 'phx_heartbeat', ref: '3', payload: {} });
      const hbReply = await clientA.nextMessage();
      assert.equal(hbReply.event, 'phx_reply');
      assert.equal(hbReply.ref, '3');

      await assert.rejects(
        () => clientB.nextMessage(80),
        /Timed out/,
        'Client B on different topic must not receive Client A broadcast',
      );

      clientB.send({
        topic: 'realtime:hijack',
        event: 'phx_join',
        ref: '2',
        payload: {
          headers: { 'x-sync-key': keyB },
          config: {
            postgres_changes: [
              {
                event: '*',
                schema: 'public',
                table: 'sync_playback',
                filter: `user_urn=eq.${userA}`,
              },
            ],
          },
        },
      });
      const hijackReply = await clientB.nextMessage();
      assert.equal(hijackReply.event, 'phx_reply');
      assert.equal(hijackReply.payload.status, 'error');

      await fetch(`${server.baseUrl}/rest/v1/sync_playback`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
          'x-sync-key': keyA,
        },
        body: JSON.stringify({
          user_urn: userA,
          track_urn: 'soundcloud:tracks:55',
          track_json: { id: 55, urn: 'soundcloud:tracks:55', title: 'Track 55' },
          position_ms: 42000,
          is_playing: true,
          playback_rate: 1.0,
          updated_at: 5000,
          device_id: 'desktop-1',
        }),
      });

      const insertMsg = await clientA.nextMessage();
      assert.equal(insertMsg.event, 'postgres_changes');
      const insertData = insertMsg.payload.data as Record<string, unknown>;
      assert.equal(insertData.table, 'sync_playback');
      assert.equal(insertData.eventType, 'INSERT');
      assert.equal((insertData.new as Record<string, unknown>).position_ms, 42000);

      const closedPromise = new Promise<void>((resolve) => {
        clientA.ws.addEventListener('close', () => resolve(), { once: true });
      });
      server.setOffline(true);
      await closedPromise;

      const offlineRes = await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
        headers: { 'x-sync-key': keyA },
      });
      assert.equal(offlineRes.status, 503);

      server.setOffline(false);
    } finally {
      await clientA.close();
      await clientA2.close();
      await clientB.close();
    }
  });
});

describe('Two-way sync client-engine integration (Desktop <-> Android)', () => {
  const server = new MockSyncServer();
  let env: ReturnType<typeof makeEnvShim>;

  before(async () => {
    ensureTsHooks();
    env = makeEnvShim();
    await server.start();
  });

  after(async () => {
    await server.close();
    env.restore();
  });

  test('clock.ts & outbox.ts: server-offset LWW, deterministic deviceId tie-break, and coalescing', async () => {
    const { estimateClockOffsetMs, nextSyncTimestamp, winsLww } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/clock.ts')).href
    );
    const { coalesceMutation, makeEntityKey, markAttemptFailed, removeSettledMutations } =
      await import(pathToFileURL(join(SRC_ROOT, 'lib/sync/outbox.ts')).href);
    const { HISTORY_SYNC_LIMIT } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/types.ts')).href
    );

    const serverDate = new Date(Date.UTC(2026, 11, 19, 12, 0, 30)).toUTCString();
    const localNow = Date.UTC(2026, 11, 19, 12, 0, 0);
    assert.equal(estimateClockOffsetMs(serverDate, localNow), 30_000);
    assert.equal(estimateClockOffsetMs(null, localNow), null);

    // Monotonic even when wall clock goes backward
    const t1 = nextSyncTimestamp(10_000, 30_000, 5_000); // 35_000
    assert.equal(t1, 35_000);
    const t2 = nextSyncTimestamp(35_000, 0, 20_000); // must be >= prev + 1
    assert.equal(t2, 35_001);

    // LWW timestamp + deterministic deviceId tie-breaker
    assert.equal(
      winsLww({ updatedAt: 200, deviceId: 'android-1' }, { updatedAt: 100, deviceId: 'desktop-1' }),
      true,
    );
    assert.equal(
      winsLww({ updatedAt: 100, deviceId: 'desktop-1' }, { updatedAt: 200, deviceId: 'android-1' }),
      false,
    );
    assert.equal(
      winsLww({ updatedAt: 500, deviceId: 'desktop-1' }, { updatedAt: 500, deviceId: 'android-1' }),
      true,
      'desktop-1 > android-1 breaks ties deterministically',
    );
    assert.equal(
      winsLww({ updatedAt: 500, deviceId: 'android-1' }, { updatedAt: 500, deviceId: 'desktop-1' }),
      false,
    );

    // Outbox coalescing by (table, entityKey)
    const userUrn = 'soundcloud:users:1';
    const track1 = makeTrackSummary(1);
    const key1 = makeEntityKey('sync_likes', { user_urn: userUrn, track_urn: track1.urn });
    let outbox = coalesceMutation([], {
      table: 'sync_likes',
      entityKey: key1,
      row: {
        user_urn: userUrn,
        track_urn: track1.urn,
        liked: true,
        track_json: track1,
        updated_at: 1000,
        device_id: 'desktop-1',
      },
      enqueuedAt: 1000,
      attempts: 0,
    });
    outbox = coalesceMutation(outbox, {
      table: 'sync_likes',
      entityKey: key1,
      row: {
        user_urn: userUrn,
        track_urn: track1.urn,
        liked: false,
        track_json: track1,
        updated_at: 1500,
        device_id: 'desktop-1',
      },
      enqueuedAt: 1500,
      attempts: 0,
    });
    assert.equal(outbox.length, 1);
    assert.equal((outbox[0].row as { liked: boolean }).liked, false);

    // Playlist tombstone prevents stale lower-revision non-deleted overwrite
    const plKey = makeEntityKey('sync_playlists', {
      user_urn: userUrn,
      playlist_urn: 'soundcloud:playlists:10',
    });
    let plOutbox = coalesceMutation([], {
      table: 'sync_playlists',
      entityKey: plKey,
      row: {
        user_urn: userUrn,
        playlist_urn: 'soundcloud:playlists:10',
        title: 'Pl',
        description: null,
        sharing: 'public',
        artwork_url: null,
        track_urns: [],
        tracks_json: [],
        deleted: true,
        revision: 3,
        updated_at: 2000,
        device_id: 'desktop-1',
      },
      enqueuedAt: 2000,
      attempts: 0,
    });
    plOutbox = coalesceMutation(plOutbox, {
      table: 'sync_playlists',
      entityKey: plKey,
      row: {
        user_urn: userUrn,
        playlist_urn: 'soundcloud:playlists:10',
        title: 'Stale Revive',
        description: null,
        sharing: 'public',
        artwork_url: null,
        track_urns: [],
        tracks_json: [],
        deleted: false,
        revision: 2,
        updated_at: 2500,
        device_id: 'android-1',
      },
      enqueuedAt: 2500,
      attempts: 0,
    });
    assert.equal((plOutbox[0].row as { deleted: boolean }).deleted, true);

    // History cap at HISTORY_SYNC_LIMIT (200)
    let histOutbox = [] as typeof outbox;
    for (let i = 0; i < HISTORY_SYNC_LIMIT + 15; i++) {
      const entryId = `soundcloud:tracks:${i}:${1000 + i}`;
      histOutbox = coalesceMutation(histOutbox, {
        table: 'sync_history',
        entityKey: makeEntityKey('sync_history', { user_urn: userUrn, entry_id: entryId }),
        row: {
          user_urn: userUrn,
          entry_id: entryId,
          track_urn: `soundcloud:tracks:${i}`,
          title: `T${i}`,
          artist_name: 'A',
          artist_urn: null,
          artwork_url: null,
          duration_ms: 1000,
          played_at: 1000 + i,
          updated_at: 1000 + i,
          device_id: 'desktop-1',
        },
        enqueuedAt: 1000 + i,
        attempts: 0,
      });
    }
    assert.equal(histOutbox.length, HISTORY_SYNC_LIMIT);

    // Attempt tracking & removeSettledMutations keeps newer concurrent edits
    const failed = markAttemptFailed(outbox, [outbox[0]]);
    assert.equal(failed[0].attempts, 1);
    const newerOutbox = coalesceMutation(failed, {
      ...failed[0],
      row: { ...failed[0].row, updated_at: 2000 },
    });
    const remaining = removeSettledMutations(newerOutbox, [outbox[0]]);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].row.updated_at, 2000);
  });

  test('Desktop <-> Android bidirectional sync: likes, playlists (+ tombstone), history, queue, playback + cold-start pause', async () => {
    server.resetData();
    server.setOffline(false);
    server.setClockOffsetMs(5_000);
    env.setOnline(true);
    env.setVisibility('visible');

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const userUrn = 'soundcloud:users:777';
    const syncKey = 'shared-sync-key-777';

    // Pre-seed server playback before Android cold starts so we test paused cold-start hydration
    await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_user_urn: userUrn, p_sync_key: syncKey }),
    });
    const seedTrack = makeTrackSummary(10, 'Cold Start Track');
    await fetch(`${server.baseUrl}/rest/v1/sync_playback`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates',
        'x-sync-key': syncKey,
      },
      body: JSON.stringify({
        user_urn: userUrn,
        track_urn: seedTrack.urn,
        track_json: seedTrack,
        position_ms: 45_000,
        is_playing: true,
        playback_rate: 1.25,
        updated_at: 10_000,
        device_id: 'seed-device',
      }),
    });

    const desktopState = {
      likes: new Map<string, boolean>(),
      playlists: new Map<
        string,
        { title: string; deleted: boolean; track_urns: string[]; revision: number }
      >(),
      history: new Map<string, { track_urn: string; duration_ms: number; played_at: number }>(),
      queue: null as null | {
        queue_index: number;
        shuffle: boolean;
        repeat: string;
        trackUrns: string[];
      },
      playback: [] as Array<{
        track_urn: string | null;
        position_ms: number;
        is_playing: boolean;
        playback_rate: number;
        isInitialPull: boolean;
      }>,
    };
    const androidState = {
      likes: new Map<string, boolean>(),
      playlists: new Map<
        string,
        { title: string; deleted: boolean; track_urns: string[]; revision: number }
      >(),
      history: new Map<string, { track_urn: string; duration_ms: number; played_at: number }>(),
      queue: null as null | {
        queue_index: number;
        shuffle: boolean;
        repeat: string;
        trackUrns: string[];
      },
      playback: [] as Array<{
        track_urn: string | null;
        position_ms: number;
        is_playing: boolean;
        playback_rate: number;
        isInitialPull: boolean;
      }>,
    };

    const desktopStorage = createMemorySyncStorage();
    const androidStorage = createMemorySyncStorage();

    const desktop = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon-test-key',
        syncKey,
        deviceId: 'desktop-1',
        deviceName: 'Desktop',
        enabled: true,
      },
      userUrn,
      storage: desktopStorage,
      apply: {
        applyLike: (row) => {
          desktopState.likes.set(row.track_urn, row.liked);
        },
        applyPlaylist: (row) => {
          desktopState.playlists.set(row.playlist_urn, {
            title: row.title,
            deleted: row.deleted,
            track_urns: row.track_urns,
            revision: row.revision,
          });
        },
        applyHistory: (rows) => {
          for (const r of rows) {
            desktopState.history.set(r.entry_id, {
              track_urn: r.track_urn,
              duration_ms: r.duration_ms,
              played_at: r.played_at,
            });
          }
        },
        applyQueue: (row) => {
          desktopState.queue = {
            queue_index: row.queue_index,
            shuffle: row.shuffle,
            repeat: row.repeat,
            trackUrns: row.queue_json.map((t) => t.urn),
          };
        },
        applyPlayback: (row, ctx) => {
          desktopState.playback.push({
            track_urn: row.track_urn,
            position_ms: row.position_ms,
            is_playing: row.is_playing,
            playback_rate: row.playback_rate,
            isInitialPull: ctx.isInitialPull,
          });
        },
      },
    });

    const android = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon-test-key',
        syncKey,
        deviceId: 'android-1',
        deviceName: 'Android',
        enabled: true,
      },
      userUrn,
      storage: androidStorage,
      apply: {
        applyLike: (row) => {
          androidState.likes.set(row.track_urn, row.liked);
        },
        applyPlaylist: (row) => {
          androidState.playlists.set(row.playlist_urn, {
            title: row.title,
            deleted: row.deleted,
            track_urns: row.track_urns,
            revision: row.revision,
          });
        },
        applyHistory: (rows) => {
          for (const r of rows) {
            androidState.history.set(r.entry_id, {
              track_urn: r.track_urn,
              duration_ms: r.duration_ms,
              played_at: r.played_at,
            });
          }
        },
        applyQueue: (row) => {
          androidState.queue = {
            queue_index: row.queue_index,
            shuffle: row.shuffle,
            repeat: row.repeat,
            trackUrns: row.queue_json.map((t) => t.urn),
          };
        },
        applyPlayback: (row, ctx) => {
          androidState.playback.push({
            track_urn: row.track_urn,
            position_ms: row.position_ms,
            is_playing: row.is_playing,
            playback_rate: row.playback_rate,
            isInitialPull: ctx.isInitialPull,
          });
        },
      },
    });

    try {
      await desktop.start();
      await android.start();
      await waitFor(
        () =>
          desktop.getTransport().isRealtimeConnected() &&
          android.getTransport().isRealtimeConnected(),
        3000,
        'both realtime connections',
      );

      // Verify zero x-sync-key in WS URLs and standard Broadcast channel join
      const wsUrls = server.getWsUpgradeUrls();
      assert.ok(wsUrls.length >= 2);
      for (const u of wsUrls) {
        assert.equal(u.includes('x-sync-key'), false, `WS URL must never contain x-sync-key: ${u}`);
        assert.equal(u.includes('sync_key'), false, `WS URL must never contain sync_key: ${u}`);
      }
      const expectedTopic = `realtime:sync:${sha256Hex(`${userUrn}:${syncKey}`)}`;
      assert.ok(
        server
          .getJoinRecords()
          .some(
            (j) =>
              j.topic === expectedTopic &&
              (j.config.broadcast as { self?: boolean; ack?: boolean } | undefined)?.self ===
                false &&
              (j.config.broadcast as { self?: boolean; ack?: boolean } | undefined)?.ack === false,
          ),
        'Must join hashed realtime:sync:<sha256> topic with broadcast { self: false, ack: false }',
      );

      // Cold-start playback check: Android received initial playback with isInitialPull=true
      assert.equal(androidState.playback.length >= 1, true);
      assert.equal(androidState.playback[0].isInitialPull, true);
      assert.equal(androidState.playback[0].track_urn, seedTrack.urn);
      assert.equal(androidState.playback[0].position_ms, 45_000);
      assert.equal(androidState.playback[0].playback_rate, 1.25);

      // Server clock offset captured (~5000ms)
      assert.ok(Math.abs(desktopStorage.getServerClockOffsetMs() - 5_000) < 3_000);

      // 1. Bidirectional Likes: Desktop likes track 1 -> Android receives; Android unlikes -> Desktop receives
      const track1 = makeTrackSummary(1);
      const track2 = makeTrackSummary(2);
      desktop.enqueue('sync_likes', {
        track_urn: track1.urn,
        liked: true,
        track_json: track1,
      });
      await waitFor(
        () => androidState.likes.get(track1.urn) === true,
        3000,
        'Android receives like',
      );

      const waitForNewerClock = async (
        writer: { getServerClockOffsetMs(): number },
        reader: { getServerClockOffsetMs(): number },
        table?: 'sync_likes' | 'sync_playlists' | 'sync_history' | 'sync_queue' | 'sync_playback',
      ) => {
        const tableMax = table
          ? Math.max(
              0,
              ...server.getTableRows(table, userUrn).map((r) => Number(r.updated_at) || 0),
            )
          : 0;
        const offsetGap = Math.max(
          0,
          reader.getServerClockOffsetMs() - writer.getServerClockOffsetMs() + 80,
        );
        const targetTime = Math.max(
          Date.now() + offsetGap,
          tableMax - writer.getServerClockOffsetMs() + 80,
        );
        const waitMs = targetTime - Date.now();
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
      };

      await waitForNewerClock(androidStorage, desktopStorage, 'sync_likes');

      android.enqueue('sync_likes', {
        track_urn: track1.urn,
        liked: false,
        track_json: track1,
      });
      await waitFor(
        () => desktopState.likes.get(track1.urn) === false,
        3000,
        'Desktop receives unlike',
      );

      // 2. Bidirectional Playlists: Desktop creates -> Android edits -> Desktop deletes (tombstone)
      const plUrn = 'soundcloud:playlists:500';
      await waitForNewerClock(desktopStorage, androidStorage, 'sync_playlists');
      desktop.enqueue('sync_playlists', {
        playlist_urn: plUrn,
        title: 'Roadtrip',
        description: 'v1',
        sharing: 'public',
        artwork_url: track1.artwork_url,
        track_urns: [track1.urn],
        tracks_json: [track1],
        deleted: false,
        revision: 1,
      });
      await waitFor(
        () => androidState.playlists.get(plUrn)?.title === 'Roadtrip',
        3000,
        'Android receives created playlist',
      );

      await waitForNewerClock(androidStorage, desktopStorage, 'sync_playlists');
      android.enqueue('sync_playlists', {
        playlist_urn: plUrn,
        title: 'Roadtrip Extended',
        description: 'v2',
        sharing: 'private',
        artwork_url: track1.artwork_url,
        track_urns: [track1.urn, track2.urn],
        tracks_json: [track1, track2],
        deleted: false,
        revision: 2,
      });
      await waitFor(
        () =>
          desktopState.playlists.get(plUrn)?.title === 'Roadtrip Extended' &&
          desktopState.playlists.get(plUrn)?.track_urns.length === 2,
        3000,
        'Desktop receives playlist track edit',
      );

      await waitForNewerClock(desktopStorage, androidStorage, 'sync_playlists');
      desktop.enqueue('sync_playlists', {
        playlist_urn: plUrn,
        title: 'Roadtrip Extended',
        description: 'v2',
        sharing: 'private',
        artwork_url: track1.artwork_url,
        track_urns: [],
        tracks_json: [],
        deleted: true,
        revision: 3,
      });
      await waitFor(
        () => androidState.playlists.get(plUrn)?.deleted === true,
        3000,
        'Android receives playlist delete tombstone',
      );

      // 3. Bidirectional History: deterministic entry_id = "${trackUrn}:${startedAtMs}", in-place update
      const startedAtMs = 1_700_000_000_000;
      const entryId = `${track2.urn}:${startedAtMs}`;
      await waitForNewerClock(desktopStorage, androidStorage, 'sync_history');
      desktop.enqueue('sync_history', {
        entry_id: entryId,
        track_urn: track2.urn,
        title: track2.title,
        artist_name: track2.user.username,
        artist_urn: track2.user.urn,
        artwork_url: track2.artwork_url,
        duration_ms: 30_000,
        played_at: startedAtMs,
      });
      await waitFor(
        () => androidState.history.has(entryId),
        3000,
        'Android receives history entry',
      );
      // Update same play session in place (wait >1s so HTTP Date truncation cannot shift desktop offset backward)
      await waitForNewerClock(desktopStorage, desktopStorage, 'sync_history');
      await new Promise((r) => setTimeout(r, 1050));
      desktop.enqueue('sync_history', {
        entry_id: entryId,
        track_urn: track2.urn,
        title: track2.title,
        artist_name: track2.user.username,
        artist_urn: track2.user.urn,
        artwork_url: track2.artwork_url,
        duration_ms: 90_000,
        played_at: startedAtMs,
      });
      await waitFor(
        () => androidState.history.get(entryId)?.duration_ms === 90_000,
        3000,
        'Android receives updated history entry',
      );
      const historyRows = server.getTableRows('sync_history', userUrn);
      assert.equal(
        historyRows.length,
        1,
        'same play session must update in place without duplicates',
      );

      // 4. Bidirectional Queue: Desktop -> Android & Android -> Desktop
      await waitForNewerClock(desktopStorage, androidStorage, 'sync_queue');
      desktop.enqueue('sync_queue', {
        queue_json: [track1, track2],
        original_queue_json: [track1, track2],
        queue_index: 0,
        shuffle: false,
        repeat: 'all',
      });
      await waitFor(
        () => androidState.queue?.repeat === 'all' && androidState.queue?.trackUrns.length === 2,
        3000,
        'Android receives queue',
      );

      await waitForNewerClock(androidStorage, desktopStorage, 'sync_queue');
      android.enqueue('sync_queue', {
        queue_json: [track2, track1],
        original_queue_json: [track1, track2],
        queue_index: 1,
        shuffle: true,
        repeat: 'one',
      });
      await waitFor(
        () =>
          desktopState.queue?.shuffle === true &&
          desktopState.queue?.repeat === 'one' &&
          desktopState.queue?.queue_index === 1,
        3000,
        'Desktop receives Android queue mutation',
      );

      // 5. Bidirectional Live Playback Position: Android -> Desktop (isInitialPull === false)
      await waitForNewerClock(androidStorage, desktopStorage, 'sync_playback');
      android.enqueue('sync_playback', {
        track_urn: track2.urn,
        track_json: track2,
        position_ms: 72_500,
        is_playing: true,
        playback_rate: 1.5,
      });
      await waitFor(
        () =>
          desktopState.playback.some(
            (p) =>
              p.track_urn === track2.urn &&
              p.position_ms === 72_500 &&
              p.is_playing === true &&
              p.playback_rate === 1.5 &&
              p.isInitialPull === false,
          ),
        3000,
        'Desktop receives live playback position from Android',
      );
    } finally {
      desktop.stop();
      android.stop();
    }
  });

  test('Cross-user x-sync-key RLS isolation between User A and User B engines', async () => {
    server.resetData();
    server.setOffline(false);
    server.setClockOffsetMs(0);
    env.setOnline(true);
    env.setVisibility('visible');

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const appliedA: string[] = [];
    const appliedB: string[] = [];

    const engineA = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: 'secret-user-a',
        deviceId: 'a-dev',
        deviceName: 'Desktop A',
        enabled: true,
      },
      userUrn: 'soundcloud:users:1001',
      storage: createMemorySyncStorage(),
      apply: {
        applyLike: (row) => {
          appliedA.push(row.track_urn);
        },
      },
    });

    const engineB = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: 'secret-user-b',
        deviceId: 'b-dev',
        deviceName: 'Android B',
        enabled: true,
      },
      userUrn: 'soundcloud:users:2002',
      storage: createMemorySyncStorage(),
      apply: {
        applyLike: (row) => {
          appliedB.push(row.track_urn);
        },
      },
    });

    try {
      await engineA.start();
      await engineB.start();
      await waitFor(
        () =>
          engineA.getTransport().isRealtimeConnected() &&
          engineB.getTransport().isRealtimeConnected(),
        3000,
        'both user engines connected',
      );

      engineA.enqueue('sync_likes', {
        track_urn: 'soundcloud:tracks:9001',
        liked: true,
        track_json: makeTrackSummary(9001),
      });
      await waitFor(() => server.getTableRows('sync_likes', 'soundcloud:users:1001').length === 1);

      await engineB.pullAndReconcile({ full: true });
      await new Promise((r) => setTimeout(r, 80));

      assert.deepEqual(appliedB, [], 'User B must never receive User A rows');
      assert.deepEqual(appliedA, [], 'User A must not receive User B rows');
    } finally {
      engineA.stop();
      engineB.stop();
    }
  });

  test('Offline outbox buffering, coalescing, restart persistence, and automatic reconnect flush + reconciliation', async () => {
    server.resetData();
    server.setOffline(false);
    server.setClockOffsetMs(0);
    env.setOnline(true);
    env.setVisibility('visible');

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const userUrn = 'soundcloud:users:888';
    const syncKey = 'shared-sync-key-888';
    const track1 = makeTrackSummary(11);
    const track2 = makeTrackSummary(22);

    const androidLikes = new Map<string, boolean>();
    const desktopLikes = new Map<string, boolean>();
    const desktopPlayback: Array<{ position_ms: number; track_urn: string | null }> = [];

    const desktopStorage1 = createMemorySyncStorage();
    const desktop1 = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey,
        deviceId: 'desktop-offline-1',
        deviceName: 'Desktop',
        enabled: true,
      },
      userUrn,
      storage: desktopStorage1,
    });

    const android = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey,
        deviceId: 'android-online-1',
        deviceName: 'Android',
        enabled: true,
      },
      userUrn,
      storage: createMemorySyncStorage(),
      apply: {
        applyLike: (row) => {
          androidLikes.set(row.track_urn, row.liked);
        },
      },
    });

    let desktop2: InstanceType<typeof SyncEngine> | null = null;
    try {
      await desktop1.start();
      await android.start();
      await waitFor(
        () =>
          desktop1.getTransport().isRealtimeConnected() &&
          android.getTransport().isRealtimeConnected(),
        3000,
        'initial online connection',
      );

      // Simulate server going offline + desktop offline
      server.setOffline(true);
      env.setOnline(false);

      // Multiple mutations while offline: like -> unlike -> like on track1, plus multiple seeks on playback
      desktop1.enqueue('sync_likes', { track_urn: track1.urn, liked: true, track_json: track1 });
      desktop1.enqueue('sync_likes', { track_urn: track1.urn, liked: false, track_json: track1 });
      desktop1.enqueue('sync_likes', { track_urn: track1.urn, liked: true, track_json: track1 });

      desktop1.enqueue('sync_playback', {
        track_urn: track1.urn,
        track_json: track1,
        position_ms: 10_000,
        is_playing: true,
        playback_rate: 1,
      });
      desktop1.enqueue('sync_playback', {
        track_urn: track1.urn,
        track_json: track1,
        position_ms: 55_000,
        is_playing: false,
        playback_rate: 1,
      });

      const persistedOutbox = structuredClone(desktopStorage1.getOutbox());
      const persistedWatermarks = structuredClone(desktopStorage1.getWatermarks());
      const persistedOffset = desktopStorage1.getServerClockOffsetMs();

      // Outbox must have coalesced to exactly 2 mutations (1 like, 1 playback) with latest values
      assert.equal(persistedOutbox.length, 2);
      const likeMut = persistedOutbox.find((m) => m.table === 'sync_likes');
      const pbMut = persistedOutbox.find((m) => m.table === 'sync_playback');
      assert.equal((likeMut?.row as { liked: boolean }).liked, true);
      assert.equal((pbMut?.row as { position_ms: number }).position_ms, 55_000);

      // Simulate Desktop restart before network returns
      desktop1.stop();

      const desktopStorage2 = createMemorySyncStorage();
      desktopStorage2.setOutbox(persistedOutbox);
      desktopStorage2.setWatermarks(persistedWatermarks);
      desktopStorage2.setServerClockOffsetMs(persistedOffset);

      desktop2 = new SyncEngine({
        config: {
          supabaseUrl: server.baseUrl,
          supabaseAnonKey: 'anon',
          syncKey,
          deviceId: 'desktop-offline-1',
          deviceName: 'Desktop',
          enabled: true,
        },
        userUrn,
        storage: desktopStorage2,
        apply: {
          applyLike: (row) => {
            desktopLikes.set(row.track_urn, row.liked);
          },
          applyPlayback: (row) => {
            desktopPlayback.push({ position_ms: row.position_ms, track_urn: row.track_urn });
          },
        },
      });

      // Start Desktop2 while server is offline (503) -> outbox must remain intact
      env.setOnline(true);
      await desktop2.start();
      assert.equal(desktopStorage2.getOutbox().length, 2);

      // Restore server and simulate network/online recovery -> automatic reconnect flush + reconciliation
      server.setOffline(false);
      env.setOnline(false);
      env.setOnline(true);
      await waitFor(
        () =>
          desktopStorage2.getOutbox().length === 0 &&
          desktop2!.getTransport().isRealtimeConnected() &&
          android.getTransport().isRealtimeConnected(),
        4000,
        'outbox flushed and both WS reconnected after online',
      );

      // Wait >1s so HTTP Date 1-second truncation cannot place Android's clock behind Desktop1's watermark
      await new Promise((r) => setTimeout(r, 1050));

      // Android makes a mutation; Desktop2 reconciles it
      android.enqueue('sync_likes', { track_urn: track2.urn, liked: true, track_json: track2 });
      await waitFor(
        () => desktopLikes.get(track2.urn) === true,
        4000,
        'Desktop2 reconciled Android track2 like',
      );

      // Verify server has Desktop's coalesced playback (55_000) and track1 like (true)
      const serverLikes = server.getTableRows('sync_likes', userUrn);
      assert.equal(serverLikes.find((r) => r.track_urn === track1.urn)?.liked, true);
      const serverPb = server.getTableRows('sync_playback', userUrn);
      assert.equal(serverPb[0]?.position_ms, 55_000);

      // Verify Android also receives Desktop's flushed track1 like via pull/realtime
      await android.pullAndReconcile({ full: true });
      assert.equal(androidLikes.get(track1.urn), true);
    } finally {
      desktop1.stop();
      desktop2?.stop();
      android.stop();
    }
  });

  test('Regression: cold-start while navigator.onLine=false arms Realtime & flushes/reconciles automatically on online', async () => {
    server.resetData();
    server.setOffline(false);
    server.setClockOffsetMs(0);

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const userUrn = 'soundcloud:users:999';
    const syncKey = 'cold-offline-key-999';
    const track33 = makeTrackSummary(33);
    const track44 = makeTrackSummary(44);

    // Pre-register account & pre-seed a remote row from another device while coldClient starts offline
    await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ p_user_urn: userUrn, p_sync_key: syncKey }),
    });
    await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates',
        'x-sync-key': syncKey,
      },
      body: JSON.stringify({
        user_urn: userUrn,
        track_urn: track44.urn,
        liked: true,
        track_json: track44,
        updated_at: 5000,
        device_id: 'other-device',
      }),
    });
    server.clearRequestLog();

    let statusHistory: string[] = [];
    const reconciledLikes = new Map<string, boolean>();
    const storage = {
      ...createMemorySyncStorage(),
      setStatus: (s: string) => {
        statusHistory.push(s);
      },
    };

    const coldClient = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey,
        deviceId: 'android-cold-offline',
        deviceName: 'Android',
        enabled: true,
      },
      userUrn,
      storage,
      apply: {
        applyLike: (row) => {
          reconciledLikes.set(row.track_urn, row.liked);
        },
      },
    });

    try {
      env.setOnline(false);
      env.setVisibility('visible');

      await coldClient.start();
      assert.equal(statusHistory.at(-1), 'offline');
      assert.equal(coldClient.getTransport().isRealtimeConnected(), false);
      assert.equal(server.getRequestLog().length, 0, 'no network requests while offline');

      coldClient.enqueue('sync_likes', {
        track_urn: track33.urn,
        liked: true,
        track_json: track33,
      });
      assert.equal(storage.getOutbox().length, 1);

      // Network comes back online -> registers, connects WS, flushes outbox, and pulls/reconciles
      env.setOnline(true);

      await waitFor(
        () =>
          coldClient.getTransport().isRealtimeConnected() &&
          storage.getOutbox().length === 0 &&
          reconciledLikes.get(track44.urn) === true,
        4000,
        'cold-offline recovery: WS connect, outbox flush, and reconciliation',
      );

      const log = server.getRequestLog();
      assert.ok(
        log.some(
          (entry) => entry.path === '/rest/v1/rpc/register_sync_account' && entry.status === 200,
        ),
        'register_sync_account must run automatically when coming online',
      );
      const rows = server.getTableRows('sync_likes', userUrn);
      assert.equal(rows.find((r) => r.track_urn === track33.urn)?.liked, true);
    } finally {
      coldClient.stop();
      env.setOnline(true);
      statusHistory = [];
    }
  });
});

describe('Gate 2 regression tests: bindings, stores, clock, SyncCard & runtime lifecycle', () => {
  const server = new MockSyncServer();
  let env: ReturnType<typeof makeEnvShim>;

  before(async () => {
    ensureTsHooks();
    env = makeEnvShim();
    await server.start();
  });

  after(async () => {
    await server.close();
    env.restore();
  });

  test('clock.ts fast-clock skew recovery', async () => {
    const { createSyncClock, nextSyncTimestamp } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/clock.ts')).href
    );

    const clock = createSyncClock(0, 60_000);
    const t1 = clock.issue(60_000, 1_000_000);
    assert.equal(t1, 1_060_000);

    // Server clock offset drops from +60s to 0 (fast local clock corrected)
    clock.observeOffset(0);
    const t2 = clock.issue(0, 1_000_500);
    assert.equal(t2, 1_000_500, 'issued timestamp must recover downward when offset decreases');

    assert.equal(nextSyncTimestamp(1_060_000, 0, 1_000_500, 60_000), 1_000_500);
  });

  test('phx_join error triggers onError and automatic reconnect', async () => {
    server.resetData();
    server.setOffline(false);
    env.setOnline(true);
    env.setVisibility('visible');

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    server.setSimulateJoinError('join_boom', { once: true });
    const errors: string[] = [];
    const statuses: string[] = [];
    const storage = {
      ...createMemorySyncStorage(),
      setLastError: (e: string | null) => {
        if (e) errors.push(e);
      },
      setStatus: (s: string) => {
        statuses.push(s);
      },
    };

    const engine = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: 'join-err-key',
        deviceId: 'dev-join-err',
        deviceName: 'Desktop',
        enabled: true,
      },
      userUrn: 'soundcloud:users:303',
      storage,
    });

    try {
      await engine.start();
      await waitFor(() => errors.includes('join_boom'), 3000, 'phx_join error callback');
      assert.ok(statuses.includes('error'));
      await waitFor(
        () => engine.getTransport().isRealtimeConnected(),
        4000,
        'automatic reconnect after phx_join rejection',
      );
    } finally {
      engine.stop();
    }
  });

  test('Key rotation (previousSyncKey -> newSyncKey) updates server hash & rejects old key', async () => {
    server.resetData();
    server.setOffline(false);
    env.setOnline(true);
    env.setVisibility('visible');

    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const userUrn = 'soundcloud:users:404';
    const oldKey = 'old-sync-key-404';
    const newKey = 'rotated-sync-key-404';
    const storage = createMemorySyncStorage();

    const engine = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: oldKey,
        deviceId: 'rot-dev',
        deviceName: 'Desktop',
        enabled: true,
      },
      userUrn,
      storage,
    });

    try {
      await engine.start();
      await waitFor(() => storage.getRegisteredSyncKey?.(userUrn) === oldKey, 3000);

      engine.updateConfig(
        {
          supabaseUrl: server.baseUrl,
          supabaseAnonKey: 'anon',
          syncKey: newKey,
          deviceId: 'rot-dev',
          deviceName: 'Desktop',
          enabled: true,
        },
        userUrn,
      );

      await waitFor(
        () =>
          storage.getRegisteredSyncKey?.(userUrn) === newKey &&
          engine.getTransport().isRealtimeConnected(),
        4000,
        'key rotation registration & reconnect',
      );

      const oldRes = await fetch(
        `${server.baseUrl}/rest/v1/sync_likes?user_urn=eq.${encodeURIComponent(userUrn)}`,
        { headers: { 'x-sync-key': oldKey } },
      );
      assert.equal(oldRes.status, 403, 'old key must be rejected after rotation');

      const newRes = await fetch(
        `${server.baseUrl}/rest/v1/sync_likes?user_urn=eq.${encodeURIComponent(userUrn)}`,
        { headers: { 'x-sync-key': newKey } },
      );
      assert.equal(newRes.status, 200, 'rotated key must be accepted');
    } finally {
      engine.stop();
    }
  });

  test('Account switch (userA -> userB): watermarksByUser, outbox isolation & runEpoch in-flight pull race guard', async () => {
    server.resetData();
    server.setOffline(false);
    env.setOnline(true);
    env.setVisibility('visible');

    const { useSyncStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/sync.ts')).href);
    const { SyncEngine, createMemorySyncStorage } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/engine.ts')).href
    );

    const userA = 'soundcloud:users:1111';
    const userB = 'soundcloud:users:2222';
    const store = useSyncStore.getState();
    store.setActiveUserUrn(userA);
    store.setWatermarks({
      sync_likes: 500,
      sync_playlists: 600,
      sync_history: 700,
      sync_queue: 800,
      sync_playback: 900,
    });
    assert.equal(useSyncStore.getState().watermarks.sync_likes, 500);

    store.setActiveUserUrn(userB);
    assert.equal(useSyncStore.getState().watermarks.sync_likes, 0);
    assert.equal(useSyncStore.getState().getWatermarksForUser(userA).sync_likes, 500);

    store.setActiveUserUrn(userA);
    assert.equal(useSyncStore.getState().watermarks.sync_likes, 500);

    // runEpoch in-flight pull race guard + outbox isolation
    const storage = createMemorySyncStorage();
    const appliedLikes: Array<{ user_urn: string; track_urn: string }> = [];
    const engine = new SyncEngine({
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: 'key-a',
        deviceId: 'switch-dev',
        deviceName: 'Desktop',
        enabled: true,
      },
      userUrn: userA,
      storage,
      apply: {
        applyLike: (row) => {
          appliedLikes.push({ user_urn: row.user_urn, track_urn: row.track_urn });
        },
      },
    });

    try {
      await engine.start();
      await waitFor(() => engine.getTransport().isRealtimeConnected(), 3000);

      // Enqueue offline mutation for userA, then go offline-free and intercept pullSnapshot
      const trackA = makeTrackSummary(101);
      env.setOnline(false);
      engine.enqueue('sync_likes', { track_urn: trackA.urn, liked: true, track_json: trackA });
      assert.equal(storage.getOutbox().length, 1);
      env.setOnline(true);

      const transport = engine.getTransport();
      const origPullSnapshot = transport.pullSnapshot.bind(transport);
      let releasePull!: () => void;
      const pullGate = new Promise<void>((resolve) => {
        releasePull = resolve;
      });
      let pullEntered!: () => void;
      const pullEnteredPromise = new Promise<void>((resolve) => {
        pullEntered = resolve;
      });

      let intercepted = false;
      transport.pullSnapshot = async (wm) => {
        if (!intercepted) {
          intercepted = true;
          pullEntered();
          await pullGate;
          return {
            likes: [
              {
                user_urn: userA,
                track_urn: 'soundcloud:tracks:leaked-a',
                liked: true,
                track_json: makeTrackSummary(999),
                updated_at: 9999,
                device_id: 'other-a',
              },
            ],
            playlists: [],
            history: [],
            queue: null,
            playback: null,
            serverOffsetMs: null,
          };
        }
        return origPullSnapshot(wm);
      };

      const pullPromise = engine.pullAndReconcile({ full: true });
      await pullEnteredPromise;

      // Switch account to userB while userA pull is in flight
      engine.updateConfig(
        {
          supabaseUrl: server.baseUrl,
          supabaseAnonKey: 'anon',
          syncKey: 'key-b',
          deviceId: 'switch-dev',
          deviceName: 'Desktop',
          enabled: true,
        },
        userB,
      );
      releasePull();
      await pullPromise;
      await waitFor(() => engine.getTransport().isRealtimeConnected(), 3000);

      assert.equal(
        appliedLikes.some((x) => x.track_urn === 'soundcloud:tracks:leaked-a'),
        false,
        'in-flight userA pull must NOT apply after switching to userB',
      );
      assert.equal(
        server.getTableRows('sync_likes', userB).length,
        0,
        'userA outbox must NOT flush into userB',
      );
      assert.equal(storage.getOutbox().length, 1, 'userA outbox item stays preserved for userA');
    } finally {
      engine.stop();
    }
  });

  test('Corrupt sc-sync.json hydration recovery sets hasHydrated=true', async () => {
    mockCtrl.reset();
    const { useSyncStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/sync.ts')).href);

    mockCtrl.files.set('sc-sync.json', '{corrupt-json-payload');
    useSyncStore.setState({ hasHydrated: false });
    await useSyncStore.persist.rehydrate();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(
      useSyncStore.getState().hasHydrated,
      true,
      'corrupt sc-sync.json must still resolve hasHydrated=true',
    );
  });

  test('SyncCard draft editing does not commit per keystroke (prevents single-char 403 lockout)', async () => {
    mockCtrl.reset();
    const React = (await import('react')).default;
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { useSyncStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/sync.ts')).href);
    const { SyncCard } = await import(
      pathToFileURL(join(SRC_ROOT, 'components/settings/cards/SyncCard.tsx')).href
    );

    useSyncStore.setState({
      hasHydrated: true,
      config: {
        supabaseUrl: server.baseUrl,
        supabaseAnonKey: 'anon',
        syncKey: 'initial-sync-key',
        deviceId: 'card-dev',
        deviceName: 'Desktop',
        enabled: false,
      },
    });

    const container = env.createContainer();
    const root = createRoot(container as unknown as Element);

    try {
      await act(async () => {
        root.render(React.createElement(SyncCard));
      });

      const inputs = env.findAll(container, (el) => el.tagName === 'INPUT') as Array<
        Element & { value: string; dispatchEvent: (e: unknown) => boolean }
      >;
      const syncKeyInput = inputs.find((el) => el.value === 'initial-sync-key');
      assert.ok(syncKeyInput, 'SyncCard must render syncKey draft input');

      const nativeValueSetter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!;

      // Simulate single-character edits without blur
      for (const partial of ['n', 'ne', 'new-rotated-key']) {
        await act(async () => {
          nativeValueSetter.call(syncKeyInput, partial);
          syncKeyInput.dispatchEvent({ type: 'input', bubbles: true });
        });
        assert.equal(
          useSyncStore.getState().config.syncKey,
          'initial-sync-key',
          `Typing "${partial}" must stay in draft state and NOT update store config`,
        );
      }

      // Commit via Save button click
      const buttons = env.findAll(
        container,
        (el) => el.tagName === 'BUTTON' && el.textContent.includes('local.save'),
      );
      assert.equal(buttons.length, 1, 'Save button must appear when draft has pending edits');
      await act(async () => {
        buttons[0].dispatchEvent({ type: 'click', bubbles: true });
      });

      assert.equal(useSyncStore.getState().config.syncKey, 'new-rotated-key');
    } finally {
      await act(async () => {
        root.unmount();
      });
    }
  });

  test('Bindings regressions: addToPlaylist(start), playlistStateCache clear, applyLike no double-count, applyHistory total, 300-track originalQueue centering, playback/history & late hydration', async () => {
    mockCtrl.reset();
    server.resetData();
    server.setOffline(false);
    env.setOnline(true);
    env.setVisibility('visible');

    const { useAuthStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/auth.ts')).href);
    const { usePlayerStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/player.ts')).href);
    const { useSyncStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/sync.ts')).href);
    const { queryClient } = await import(pathToFileURL(join(SRC_ROOT, 'lib/query-client.ts')).href);
    const { setLikedUrn } = await import(pathToFileURL(join(SRC_ROOT, 'lib/likes.ts')).href);
    const { addToPlaylist } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/playlist-edits.ts')).href
    );
    const {
      ensureSyncRuntimeStarted,
      getActiveSyncEngine,
      getCachedPlaylistTrackUrns,
      stopSyncRuntime,
    } = await import(pathToFileURL(join(SRC_ROOT, 'lib/sync/bindings.ts')).href);

    const userUrn = 'soundcloud:users:505';
    const syncKey = 'bindings-sync-key-505';
    const track1 = makeTrackSummary(1);
    const track2 = makeTrackSummary(2);
    const track3 = makeTrackSummary(3);

    stopSyncRuntime();
    queryClient.clear();

    try {
      // 1. Verify late sc-player.json hydration order: engine waits until BOTH stores hydrate
      let resolvePlayerRead!: (v: string | null) => void;
      mockCtrl.deferredReads.set(
        'sc-player.json',
        new Promise<string | null>((resolve) => {
          resolvePlayerRead = resolve;
        }),
      );
      const rehydratePlayerPromise = usePlayerStore.persist.rehydrate();

      useAuthStore.setState({
        isAuthenticated: true,
        hasSession: true,
        user: {
          id: 505,
          urn: userUrn,
          username: 'Tester',
          avatar_url: '',
          permalink_url: '',
          followers_count: 0,
          followings_count: 0,
          track_count: 0,
          playlist_count: 0,
          likes_count: 10,
        },
      });
      useSyncStore.setState({
        hasHydrated: true,
        activeUserUrn: userUrn,
        watermarksByUser: {},
        outbox: [],
        registeredSyncKeyByUser: {},
        playlistRevisionsByUser: {},
        config: {
          supabaseUrl: server.baseUrl,
          supabaseAnonKey: 'anon',
          syncKey,
          deviceId: 'desktop-bind-1',
          deviceName: 'Desktop',
          enabled: true,
        },
      });

      ensureSyncRuntimeStarted();
      assert.equal(
        getActiveSyncEngine(),
        null,
        'SyncEngine must not start before sc-player.json finishes hydrating',
      );

      resolvePlayerRead(null);
      await rehydratePlayerPromise;
      await waitFor(
        () => getActiveSyncEngine() !== null,
        3000,
        'SyncEngine starts after hydration',
      );
      await waitFor(
        () => Boolean(getActiveSyncEngine()?.getTransport().isRealtimeConnected()),
        3000,
        'bindings SyncEngine connected',
      );

      // Seed remote cold-start playback test later, first let's test addToPlaylist(..., 'start')
      const plUrn = 'soundcloud:playlists:808';
      queryClient.setQueryData(['playlist', plUrn], {
        kind: 'playlist',
        id: 808,
        urn: plUrn,
        title: 'My Mix',
        description: null,
        duration: 360_000,
        artwork_url: null,
        genre: '',
        tag_list: '',
        track_count: 2,
        created_at: new Date().toISOString(),
        last_modified: new Date().toISOString(),
        sharing: 'public',
        playlist_type: '',
        tracks: [track1, track2],
        user: { id: 505, urn: userUrn, username: 'Tester', avatar_url: '' },
      });
      queryClient.setQueryData(['track', track3.urn], track3);

      await addToPlaylist(plUrn, track3.urn, 'start');
      const apiPost = mockCtrl.apiCalls.find((c) => c.path.includes('/playlists/'));
      assert.deepEqual(apiPost?.body, { order: [track3.urn, track1.urn, track2.urn] });

      await waitFor(
        () => server.getTableRows('sync_playlists', userUrn).length === 1,
        3000,
        'sync_playlists row pushed',
      );
      const plRow = server.getTableRows('sync_playlists', userUrn)[0];
      assert.deepEqual(plRow.track_urns, [track3.urn, track1.urn, track2.urn]);
      assert.equal((plRow.tracks_json as unknown[]).length, 3);
      assert.deepEqual(getCachedPlaylistTrackUrns(plUrn), [track3.urn, track1.urn, track2.urn]);

      // 2. applyLike no double-count on already-liked track
      setLikedUrn(track1.urn, true);
      await fetch(`${server.baseUrl}/rest/v1/sync_likes`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
          'x-sync-key': syncKey,
        },
        body: JSON.stringify({
          user_urn: userUrn,
          track_urn: track1.urn,
          liked: true,
          track_json: track1,
          updated_at: Date.now() + 10_000,
          device_id: 'remote-android',
        }),
      });
      await getActiveSyncEngine()!.pullAndReconcile({ full: true });
      assert.equal(
        useAuthStore.getState().user?.likes_count,
        10,
        'applyLike must not increment likes_count when track is already liked',
      );

      // 3. applyHistory preserving total
      queryClient.setQueryData(['history'], {
        pages: [
          {
            collection: [
              {
                id: `${track1.urn}:1000`,
                trackUrn: track1.urn,
                title: track1.title,
                artistName: track1.user.username,
                artistUrn: track1.user.urn,
                artworkUrl: track1.artwork_url,
                duration: track1.duration,
                playedAt: new Date(1000).toISOString(),
              },
            ],
            total: 42,
          },
          {
            collection: [
              {
                id: `${track2.urn}:2000`,
                trackUrn: track2.urn,
                title: track2.title,
                artistName: track2.user.username,
                artistUrn: track2.user.urn,
                artworkUrl: track2.artwork_url,
                duration: track2.duration,
                playedAt: new Date(2000).toISOString(),
              },
            ],
            total: 42,
          },
        ],
        pageParams: [0, 1],
      });
      await fetch(`${server.baseUrl}/rest/v1/sync_history`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
          'x-sync-key': syncKey,
        },
        body: JSON.stringify({
          user_urn: userUrn,
          entry_id: `${track3.urn}:3000`,
          track_urn: track3.urn,
          title: track3.title,
          artist_name: track3.user.username,
          artist_urn: track3.user.urn,
          artwork_url: track3.artwork_url,
          duration_ms: track3.duration,
          played_at: 3000,
          updated_at: Date.now() + 20_000,
          device_id: 'remote-android',
        }),
      });
      await getActiveSyncEngine()!.pullAndReconcile({ full: true });
      const histCache = queryClient.getQueryData<{
        pages: Array<{ total: number }>;
      }>(['history']);
      assert.equal(histCache?.pages[0].total, 43, 'applyHistory must preserve existing total + 1');

      // 4. 300-track shuffled original_queue_json centering
      const bigList = Array.from({ length: 400 }, (_, i) => makeTrackSummary(1000 + i));
      const shuffledList = [...bigList].reverse();
      usePlayerStore.setState({
        originalQueue: bigList,
        queue: shuffledList,
        currentTrack: bigList[250],
        queueIndex: 149,
        shuffle: true,
      });
      await waitFor(
        () => {
          const rows = server.getTableRows('sync_queue', userUrn);
          return (
            rows.length === 1 &&
            (rows[0].original_queue_json as unknown[])?.length === 300 &&
            useSyncStore.getState().outbox.length === 0 &&
            server.getTableRows('sync_playback', userUrn).length === 1
          );
        },
        4000,
        '300-track original_queue_json and pending playback synced',
      );
      const qRow = server.getTableRows('sync_queue', userUrn)[0];
      const origSlice = qRow.original_queue_json as Array<{ urn: string }>;
      assert.equal(origSlice.length, 300);
      const centerIdx = origSlice.findIndex((t) => t.urn === bigList[250].urn);
      assert.ok(
        centerIdx >= 100 && centerIdx <= 200,
        `currentTrack must be centered in 300-track original_queue_json slice (got index ${centerIdx})`,
      );

      // 5. applyPlayback live remote play does NOT emit duplicate sync_history
      const beforeHistRows = server.getTableRows('sync_history', userUrn).length;
      await fetch(`${server.baseUrl}/rest/v1/sync_playback`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
          'x-sync-key': syncKey,
        },
        body: JSON.stringify({
          user_urn: userUrn,
          track_urn: track2.urn,
          track_json: track2,
          position_ms: 25_000,
          is_playing: true,
          playback_rate: 1.0,
          updated_at: Date.now() + 50_000,
          device_id: 'remote-android',
        }),
      });
      await getActiveSyncEngine()!.pullAndReconcile({ full: true });
      await waitFor(() => usePlayerStore.getState().currentTrack?.urn === track2.urn, 3000);
      await new Promise((r) => setTimeout(r, 60));
      assert.equal(
        server.getTableRows('sync_history', userUrn).length,
        beforeHistRows,
        'live remote applyPlayback must not emit duplicate sync_history',
      );

      // 6. User switch clears playlistStateCache & stopSyncRuntime() tears down listeners
      useAuthStore.setState({
        user: { ...useAuthStore.getState().user!, urn: 'soundcloud:users:909' },
      });
      assert.deepEqual(getCachedPlaylistTrackUrns(plUrn), []);

      stopSyncRuntime();
      assert.equal(getActiveSyncEngine(), null);
      useSyncStore.getState().setConfig({ deviceName: 'Desktop-After-Stop' });
      assert.equal(
        getActiveSyncEngine(),
        null,
        'stopSyncRuntime must detach listeners so store changes do not restart engine',
      );
    } finally {
      stopSyncRuntime();
      queryClient.clear();
    }
  });

  test('Cold-start paused playback hydration + resume emits sync_history without wiping queue', async () => {
    mockCtrl.reset();
    server.resetData();
    server.setOffline(false);
    env.setOnline(true);
    env.setVisibility('visible');

    const { useAuthStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/auth.ts')).href);
    const { usePlayerStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/player.ts')).href);
    const { useSyncStore } = await import(pathToFileURL(join(SRC_ROOT, 'stores/sync.ts')).href);
    const { queryClient } = await import(pathToFileURL(join(SRC_ROOT, 'lib/query-client.ts')).href);
    const { ensureSyncRuntimeStarted, stopSyncRuntime } = await import(
      pathToFileURL(join(SRC_ROOT, 'lib/sync/bindings.ts')).href
    );

    const userUrn = 'soundcloud:users:606';
    const syncKey = 'cold-start-key-606';
    const track1 = makeTrackSummary(11);
    const track2 = makeTrackSummary(22);

    stopSyncRuntime();
    queryClient.clear();

    try {
      await fetch(`${server.baseUrl}/rest/v1/rpc/register_sync_account`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ p_user_urn: userUrn, p_sync_key: syncKey }),
      });
      await fetch(`${server.baseUrl}/rest/v1/sync_playback`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
          'x-sync-key': syncKey,
        },
        body: JSON.stringify({
          user_urn: userUrn,
          track_urn: track2.urn,
          track_json: track2,
          position_ms: 35_000,
          is_playing: true,
          playback_rate: 1.0,
          updated_at: Date.now() + 90_000,
          device_id: 'remote-android',
        }),
      });

      usePlayerStore.setState({
        currentTrack: null,
        queue: [track1, track2],
        queueIndex: 0,
        originalQueue: null,
        shuffle: false,
        isPlaying: false,
      });
      useAuthStore.setState({
        isAuthenticated: true,
        hasSession: true,
        user: {
          id: 606,
          urn: userUrn,
          username: 'ColdTester',
          avatar_url: '',
          permalink_url: '',
          followers_count: 0,
          followings_count: 0,
          track_count: 0,
          playlist_count: 0,
          likes_count: 0,
        },
      });
      useSyncStore.setState({
        hasHydrated: true,
        activeUserUrn: userUrn,
        watermarksByUser: {},
        outbox: [],
        registeredSyncKeyByUser: {},
        playlistRevisionsByUser: {},
        config: {
          supabaseUrl: server.baseUrl,
          supabaseAnonKey: 'anon',
          syncKey,
          deviceId: 'desktop-cold-1',
          deviceName: 'Desktop',
          enabled: true,
        },
      });

      ensureSyncRuntimeStarted();
      await waitFor(
        () => usePlayerStore.getState().currentTrack?.urn === track2.urn,
        4000,
        'cold-start paused playback hydrated',
      );
      assert.equal(usePlayerStore.getState().isPlaying, false, 'cold-start must remain paused');
      assert.deepEqual(
        usePlayerStore.getState().queue.map((t) => t.urn),
        [track1.urn, track2.urn],
        'cold-start paused hydration must preserve existing queue',
      );
      assert.equal(server.getTableRows('sync_history', userUrn).length, 0);

      usePlayerStore.getState().resume();
      await waitFor(
        () => server.getTableRows('sync_history', userUrn).length === 1,
        3000,
        'resuming cold-start track emits sync_history',
      );
    } finally {
      stopSyncRuntime();
      queryClient.clear();
    }
  });
});
