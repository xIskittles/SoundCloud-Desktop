import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { buildSettingsIndex } from '../scripts/settings-index.mjs';

const DESKTOP_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_ROOT = join(DESKTOP_ROOT, 'src');

function readSrc(relPath: string): string {
  return readFileSync(join(SRC_ROOT, relPath), 'utf8');
}

function readJson<T>(relPath: string): T {
  return JSON.parse(readSrc(relPath)) as T;
}

// Shared Node test environment: minimal DOM shim + module hooks for .ts/.tsx + CSS/Tauri/store stubs
let envHooksInstalled = false;

interface DomElementLike {
  tagName: string;
  attributes: Map<string, string>;
  childNodes: unknown[];
  firstChild: DomElementLike | null;
  style: {
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
    removeProperty: (k: string) => void;
  };
  getAttribute: (k: string) => string | null;
  textContent: string;
}

function installDomShim(): (tag: string) => DomElementLike {
  const g = globalThis as Record<string, unknown>;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  if (!g.navigator) {
    Object.defineProperty(globalThis, 'navigator', {
      value: { language: 'en-US' },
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

  const doc: Record<string, unknown> = { nodeType: 9 };

  class FakeNode {
    nodeType: number;
    nodeName: string;
    childNodes: FakeNode[] = [];
    parentNode: FakeNode | null = null;
    ownerDocument = doc;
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
    style: {
      setProperty: (k: string, v: string) => void;
      getPropertyValue: (k: string) => string;
      removeProperty: (k: string) => void;
      [key: string]: unknown;
    };
    constructor(tag: string) {
      super(1, tag.toUpperCase());
      this.tagName = tag.toUpperCase();
      const styleMap = new Map<string, string>();
      this.style = {
        setProperty: (k: string, v: string) => styleMap.set(k, String(v ?? '')),
        getPropertyValue: (k: string) => styleMap.get(k) ?? '',
        removeProperty: (k: string) => styleMap.delete(k),
      };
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
    addEventListener() {}
    removeEventListener() {}
    get textContent(): string {
      return this.childNodes.map((c) => (c as FakeText).textContent ?? '').join('');
    }
    set textContent(v: string) {
      this.childNodes = v ? [new FakeText(String(v))] : [];
    }
  }

  Object.assign(doc, {
    defaultView: globalThis,
    activeElement: null,
    body: new FakeElement('body'),
    documentElement: new FakeElement('html'),
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (t: string) => new FakeText(t),
    createComment: (t: string) => new FakeComment(t),
    addEventListener() {},
    removeEventListener() {},
  });

  if (!g.window) {
    Object.defineProperty(globalThis, 'window', {
      value: { addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  }
  g.document = doc;
  g.Element = FakeElement;
  g.HTMLElement = FakeElement;
  g.HTMLIFrameElement = class HTMLIFrameElement extends FakeElement {};
  g.Node = FakeNode;

  return (tag: string) => new FakeElement(tag) as unknown as DomElementLike;
}

let makeDomElement = installDomShim();

function ensureModuleHooks() {
  if (envHooksInstalled) return;
  envHooksInstalled = true;
  makeDomElement = installDomShim();

  const g = globalThis as Record<string, unknown>;
  if (!g.__mockExtractPalette) {
    g.__mockExtractPalette = async () => null;
  }

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.endsWith('/tauri-storage') || specifier === '../lib/tauri-storage') {
        return { url: 'virtual:tauri-storage', shortCircuit: true };
      }
      if (specifier.endsWith('.css')) {
        return { url: 'virtual:empty-css', shortCircuit: true };
      }
      if (specifier.endsWith('/cover-palette')) {
        return { url: 'virtual:cover-palette', shortCircuit: true };
      }
      if (/\/stores\/player(?:\.ts)?$/.test(specifier)) {
        return { url: 'virtual:player-store', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/perf')) {
        return { url: 'virtual:perf', shortCircuit: true };
      }
      if (specifier.endsWith('/lib/cache')) {
        return { url: 'virtual:cache', shortCircuit: true };
      }
      if (specifier.endsWith('/CrossfadeImage')) {
        return { url: 'virtual:crossfade-image', shortCircuit: true };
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
      if (url === 'virtual:tauri-storage') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            'export const tauriStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }; export const createThrottledJsonStorage = () => tauriStorage;',
        };
      }
      if (url === 'virtual:empty-css') {
        return { format: 'module', shortCircuit: true, source: 'export default {};' };
      }
      if (url === 'virtual:cache') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const getWallpaperUrl = () => null;',
        };
      }
      if (url === 'virtual:crossfade-image') {
        return {
          format: 'module',
          shortCircuit: true,
          source: 'export const CrossfadeImage = () => null;',
        };
      }
      if (url === 'virtual:perf') {
        return {
          format: 'module',
          shortCircuit: true,
          source:
            "export const usePerfMode = () => ({ mode: 'beauty', blur: (n) => n, particles: (n) => n, idleAnim: true, atmosphere: true, glow: true, bloom: true });",
        };
      }
      if (url === 'virtual:player-store') {
        const zustandUrl = import.meta.resolve('zustand');
        return {
          format: 'module',
          shortCircuit: true,
          source: `import { create } from ${JSON.stringify(zustandUrl)}; export const usePlayerStore = create(() => ({ currentTrack: null }));`,
        };
      }
      if (url === 'virtual:cover-palette') {
        return {
          format: 'module',
          shortCircuit: true,
          source: `
            export function coverSrc(url) {
              return url ? url.replace('-large', '-t200x200') : null;
            }
            export function tintFromRgb(rgb) {
              return rgb;
            }
            export function extractPalette(src) {
              return globalThis.__mockExtractPalette(src);
            }
          `,
        };
      }
      if (url.startsWith('file:') && url.endsWith('.tsx')) {
        const filePath = fileURLToPath(url);
        const raw = readFileSync(filePath, 'utf8');
        const transpiled = ts.transpileModule(raw, {
          fileName: filePath,
          compilerOptions: {
            jsx: ts.JsxEmit.ReactJSX,
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText;
        return { format: 'module', shortCircuit: true, source: transpiled };
      }
      return nextLoad(url, context);
    },
  });
}

async function loadSettingsModule() {
  ensureModuleHooks();
  return (await import('../src/stores/settings.ts')) as typeof import('../src/stores/settings.ts');
}

/* ── R1 & R3: Theme Consolidation, Settings & Palette ────────────────────── */

test('R1: legacy theme files and UiStyleCard are removed; theme.css is sole standard theme', () => {
  const deleted = [
    'fork-theme.css',
    'spotify-theme.css',
    'components/settings/cards/UiStyleCard.tsx',
  ];
  for (const rel of deleted) {
    assert.equal(existsSync(join(SRC_ROOT, rel)), false, `${rel} must be deleted`);
  }

  assert.equal(existsSync(join(SRC_ROOT, 'theme.css')), true, 'theme.css must exist');

  const themeCss = readSrc('theme.css');
  assert.equal(/data-ui-style/i.test(themeCss), false, 'theme.css must not gate on data-ui-style');

  const mainTsx = readSrc('main.tsx');
  assert.match(mainTsx, /import\s+['"]\.\/theme\.css['"]\s*;/);
  assert.equal(/fork-theme|spotify-theme/.test(mainTsx), false);

  const themeProvider = readSrc('components/ThemeProvider.tsx');
  assert.equal(/uiStyle|dataset\.uiStyle/.test(themeProvider), false);
});

test('R1: settings registry, locales, and settings-index have no uiStyle remnants or problems', () => {
  const registry = readSrc('components/settings/registry.tsx');
  assert.equal(/UiStyleCard/.test(registry), false, 'registry.tsx must not reference UiStyleCard');

  for (const lang of ['en', 'ru']) {
    const locale = readJson<Record<string, unknown>>(`i18n/locales/${lang}.json`);
    const flatKeys = JSON.stringify(locale);
    assert.equal(
      /"uiStyle\w*"/i.test(flatKeys),
      false,
      `${lang}.json must not contain uiStyle* keys`,
    );
  }

  const built = buildSettingsIndex(DESKTOP_ROOT);
  assert.deepEqual(built.problems, [], 'buildSettingsIndex must produce zero problems');
  const hasUiStyle = built.entries.some(
    (entry: { id: string; title: string[] }) =>
      /uiStyle/i.test(entry.id) || entry.title.some((k) => /uiStyle/i.test(k)),
  );
  assert.equal(hasUiStyle, false, 'settings index must not contain uiStyle entries');
});

test('R1 & R3: settings store defaults, presets, and v28->v29 persist migration', async () => {
  const { THEME_PRESETS, useSettingsStore } = await loadSettingsModule();

  const initial = useSettingsStore.getState();
  assert.equal(initial.bgPrimary, '#08080a');
  assert.equal('uiStyle' in initial, false, 'uiStyle must not exist on settings state');

  for (const key of ['dark', 'soundcloud', 'spotify'] as const) {
    assert.equal(THEME_PRESETS[key].bg, '#08080a', `${key} preset bg must be #08080a`);
    assert.equal(THEME_PRESETS[key].preview[1], '#08080a', `${key} preview bg must be #08080a`);
    assert.equal(
      THEME_PRESETS[key].preview[2],
      '#141416',
      `${key} preview surface must be #141416`,
    );
  }

  const persistOpts = useSettingsStore.persist.getOptions();
  assert.equal(persistOpts.version, 29);
  assert.ok(typeof persistOpts.migrate === 'function', 'persist migrate function must exist');

  const cases: Array<{
    name: string;
    input: Record<string, unknown>;
    wantBg: string;
    wantPreset: string;
    wantAccent?: string;
  }> = [
    {
      name: 'default uiStyle + legacy #0a0a0c on dark preset',
      input: { uiStyle: 'default', bgPrimary: '#0a0a0c', themePreset: 'dark' },
      wantBg: '#08080a',
      wantPreset: 'dark',
    },
    {
      name: 'spotify uiStyle + #000000 on spotify preset keeps #1db954 accent',
      input: {
        uiStyle: 'spotify',
        bgPrimary: '#000000',
        themePreset: 'spotify',
        accentColor: '#1db954',
      },
      wantBg: '#08080a',
      wantPreset: 'spotify',
      wantAccent: '#1db954',
    },
    {
      name: 'uppercase #0A0A0C on soundcloud preset upgrades to #08080a',
      input: { bgPrimary: '#0A0A0C', themePreset: 'soundcloud' },
      wantBg: '#08080a',
      wantPreset: 'soundcloud',
    },
    {
      name: 'custom bgPrimary is preserved while uiStyle is stripped',
      input: { uiStyle: 'default', bgPrimary: '#1a1a2e', themePreset: 'custom' },
      wantBg: '#1a1a2e',
      wantPreset: 'custom',
    },
  ];

  for (const tc of cases) {
    const migrated = (await persistOpts.migrate!(tc.input, 28)) as unknown as Record<
      string,
      unknown
    >;
    assert.equal('uiStyle' in migrated, false, `${tc.name}: uiStyle must be stripped`);
    assert.equal(migrated.bgPrimary, tc.wantBg, `${tc.name}: bgPrimary mismatch`);
    assert.equal(migrated.themePreset, tc.wantPreset, `${tc.name}: themePreset mismatch`);
    if (tc.wantAccent) {
      assert.equal(migrated.accentColor, tc.wantAccent, `${tc.name}: accentColor mismatch`);
    }
  }

  const corrupted = (await persistOpts.migrate!(
    { bgPrimary: 123, themePreset: 'dark' } as unknown as Record<string, unknown>,
    28,
  )) as unknown as Record<string, unknown>;
  assert.equal(corrupted.bgPrimary, 123, 'corrupted non-string bgPrimary must not throw');
});

test('R3: scheme.css and theme.css define balanced dark palette, preserve white scheme, and keep focus-visible', () => {
  const schemeCss = readSrc('scheme.css');
  const themeCss = readSrc('theme.css');

  // Dark palette tokens present in both scheme.css and theme.css
  for (const [label, css] of [
    ['scheme.css', schemeCss],
    ['theme.css', themeCss],
  ] as const) {
    assert.match(css, /:root,\s*\n\[data-scheme="dark"\]/, `${label} must scope dark tokens`);
    assert.match(css, /\[data-scheme="white"\]/, `${label} must preserve white scheme`);
    assert.match(css, /--paper:\s*8 8 10/, `${label} must define #08080a paper`);
    assert.match(css, /--surface:\s*20 20 22/, `${label} must define #141416 surface`);
    assert.match(css, /--surface-hi:\s*37 37 41/, `${label} must define #252529 surface-hi`);
    assert.match(css, /--surface-panel:\s*#141416/, `${label} must define #141416 surface-panel`);
    assert.match(css, /--surface-ctrl:\s*#1d1d20/, `${label} must define #1d1d20 surface-ctrl`);
    assert.match(css, /--surface-pop:\s*#252529/, `${label} must define #252529 surface-pop`);

    // White scheme surface contrast tokens preserved
    assert.match(css, /--paper:\s*245 245 247/, `${label} white scheme must define light paper`);
    assert.match(
      css,
      /--surface:\s*255 255 255/,
      `${label} white scheme must define white surface`,
    );
    assert.match(
      css,
      /--surface-ctrl:\s*#ececef/,
      `${label} white scheme must define #ececef ctrl`,
    );

    // Must not disable keyboard focus outlines globally
    assert.equal(
      /\*:focus-visible\s*\{[^}]*outline:\s*none\s*!important/i.test(css),
      false,
      `${label} must not remove :focus-visible outlines`,
    );
  }

  assert.match(themeCss, /:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--border-focus\)/);
});

/* ── R2: LyricsPanel & LyricsBackdrop ────────────────────────────────────── */

test('R2: LyricsPanel uses rgb(var(--paper)) canvas and flat borderless controls', () => {
  const panel = readSrc('components/music/LyricsPanel.tsx');
  assert.match(panel, /bg-\[rgb\(var\(--paper\)\)\]/);
  assert.equal(/bg-\[#0a0a0c\]|bg-\[var\(--bg-primary\)\]/.test(panel), false);

  const auditedFiles = [
    'components/music/lyrics/LyricsHeader.tsx',
    'components/music/lyrics/TrackColumn.tsx',
    'components/music/lyrics/LyricsControls.tsx',
    'components/music/lyrics/TimedComments.tsx',
    'components/music/lyrics/LyricsBar.tsx',
    'components/music/lyrics/LyricsAttach.tsx',
    'components/music/lyrics/LyricsOffsetControl.tsx',
    'components/music/lyrics/LyricsFind.tsx',
    'components/music/lyrics/LyricsPaste.tsx',
    'components/music/lyrics/MediaView.tsx',
  ];

  for (const rel of auditedFiles) {
    const src = readSrc(rel);
    assert.equal(/\bborder-/.test(src), false, `${rel} must not have border-* classes`);
    assert.equal(/shadow-\[inset/.test(src), false, `${rel} must not have inset shadows`);
    assert.equal(/\bbackdrop-blur/.test(src), false, `${rel} must not have backdrop-blur`);
  }

  const timedComments = readSrc('components/music/lyrics/TimedComments.tsx');
  assert.equal(
    /\bring-1\b/.test(timedComments),
    false,
    'TimedCommentCard avatar must not use ring-1',
  );

  const controls = readSrc('components/music/lyrics/LyricsControls.tsx');
  assert.equal(
    /shadow-\[0_8px_24px/.test(controls),
    false,
    'LyricsControls play button must not have heavy drop shadow',
  );

  for (const rel of [
    'components/music/lyrics/SplitDivider.tsx',
    'components/music/lyrics/VideoToggle.tsx',
  ]) {
    const src = readSrc(rel);
    assert.equal(/\bborder-/.test(src), false, `${rel} must not contain border- classes`);
    assert.equal(/\bborderColor\b/.test(src), false, `${rel} must not contain borderColor`);
    assert.equal(/\bring-2\b/.test(src), false, `${rel} must not contain ring-2`);
    assert.equal(
      /\bboxShadow\b|shadow-\[/.test(src),
      false,
      `${rel} must not contain boxShadow or shadow-[ classes`,
    );
  }
});

test('R2: LyricsBackdrop and lyrics-backdrop.css render localized cover aura and fallback radial aura', () => {
  const backdrop = readSrc('components/music/lyrics/LyricsBackdrop.tsx');
  assert.match(backdrop, /import\s+['"]\.\/lyrics-backdrop\.css['"]\s*;/);
  assert.match(backdrop, /className="lyrics-backdrop-aura"/);
  assert.match(backdrop, /className="lyrics-backdrop-fallback"/);
  assert.match(backdrop, /radial-gradient\(/);

  const css = readSrc('components/music/lyrics/lyrics-backdrop.css');
  assert.match(css, /\.lyrics-backdrop-aura\s*\{/);
  assert.match(css, /background-position:\s*50%\s+42%/);
  assert.match(css, /mask-image:\s*radial-gradient\(/);
  assert.match(css, /\.lyrics-backdrop-fallback\s*\{/);
});

/* ── R4: page-cover.ts & PageCoverBackdrop ───────────────────────────────── */

test('R4: usePageCoverStore sets and clears pageCover cleanly', async () => {
  ensureModuleHooks();
  const { usePageCoverStore } = await import('../src/lib/page-cover.ts');

  usePageCoverStore.getState().setPageCover(null);
  assert.equal(usePageCoverStore.getState().pageCover, null);

  usePageCoverStore.getState().setPageCover('https://i1.sndcdn.com/artworks-test-large.jpg');
  assert.equal(
    usePageCoverStore.getState().pageCover,
    'https://i1.sndcdn.com/artworks-test-large.jpg',
  );

  usePageCoverStore.getState().setPageCover('');
  assert.equal(usePageCoverStore.getState().pageCover, null);

  usePageCoverStore.getState().setPageCover('https://i1.sndcdn.com/artworks-other-large.jpg');
  usePageCoverStore.getState().setPageCover(null);
  assert.equal(usePageCoverStore.getState().pageCover, null);
});

test('R4: AppShell gates PageCoverBackdrop on !onHomePath && !onMomentsRoute && !hasWall && !coverTint', () => {
  const appShell = readSrc('components/layout/AppShell.tsx');
  assert.match(appShell, /const onHomePath = \/\^\\\/home\\\/\?\$\/\.test\(pathname\);/);
  assert.match(
    appShell,
    /\{!onHomePath\s*&&\s*!onMomentsRoute\s*&&\s*!hasWall\s*&&\s*!coverTint\s*&&\s*<PageCoverBackdrop\s*\/>\}/,
  );
  assert.equal(
    /!(?:onHome|onHomeRoute)\s*&&[^<\n]*<PageCoverBackdrop/.test(appShell),
    false,
    'AppShell must gate PageCoverBackdrop on !onHomePath, not !onHome or !onHomeRoute',
  );

  const backdrop = readSrc('components/layout/PageCoverBackdrop.tsx');
  assert.match(backdrop, /import\s+['"]\.\/page-cover-backdrop\.css['"]\s*;/);
  assert.match(backdrop, /usePageCoverStore/);
  assert.match(backdrop, /currentTrack/);
  assert.match(backdrop, /extractPalette/);

  const css = readSrc('components/layout/page-cover-backdrop.css');
  assert.match(css, /@property\s+--page-cover-a/);
  assert.match(css, /@property\s+--page-cover-b/);
  assert.match(css, /\.page-cover-backdrop\s*\{/);
  assert.match(css, /\[data-scheme="white"\]\s+\.page-cover-backdrop\[data-active\]/);
});

/* ── Gate 2 Regression Tests ──────────────────────────────────────────────── */

test('R1/R3 regressions: UpdateActions, ThemeTile, ThemeDetails, and apply-theme use flat #08080a palette', async () => {
  const updateActions = readSrc('components/update/UpdateActions.tsx');
  assert.equal(/shadow-\[0_0_20px/.test(updateActions), false);
  assert.equal(/bg-ink\/\[0\.05\]/.test(updateActions), false);
  assert.match(updateActions, /bg-\[var\(--surface-ctrl\)\]/);

  for (const rel of [
    'components/settings/cards/ThemeTile.tsx',
    'components/settings/cards/ThemeDetails.tsx',
  ]) {
    const src = readSrc(rel);
    assert.equal(/#0b0b0e/i.test(src), false, `${rel} must not use #0b0b0e fallback`);
    assert.match(src, /#08080a/i, `${rel} must use #08080a fallback`);
  }

  const applyThemeSrc = readSrc('lib/apply-theme.ts');
  assert.equal(/#0a0a0c/i.test(applyThemeSrc), false, 'apply-theme.ts must not use #0a0a0c');
  assert.match(applyThemeSrc, /'--color-accent-contrast':\s*lum > 160 \? '#08080a' : '#ffffff'/);
  assert.match(applyThemeSrc, /export function getAccentCssVars/);

  const { getAccentCssVars } = await import('../src/lib/apply-theme.ts');
  const lightAccentVars = getAccentCssVars('#f5f5f7');
  assert.equal(lightAccentVars['--color-accent'], '#f5f5f7');
  assert.equal(lightAccentVars['--color-accent-contrast'], '#08080a');
});

test('R2 regressions: LyricsPanel scopes dark accent vars in white scheme and useArtworkColor resolves under React.StrictMode', async () => {
  const lyricsPanel = readSrc('components/music/LyricsPanel.tsx');
  assert.match(lyricsPanel, /getAccentCssVars/);
  assert.match(
    lyricsPanel,
    /style=\{scheme === 'white' \? \(getAccentCssVars\(darkAccent\) as React\.CSSProperties\) : undefined\}/,
  );

  ensureModuleHooks();
  const React = (await import('react')).default;
  const { act, StrictMode } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { useArtworkColor } = await import('../src/components/music/lyrics/LyricsBackdrop.tsx');

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  const g = globalThis as Record<string, unknown>;
  const pending: Array<ReturnType<typeof deferred<unknown>>> = [];
  g.__mockExtractPalette = () => {
    const d = deferred();
    pending.push(d);
    return d.promise;
  };

  function ArtworkProbe({ url }: { url: string | null }) {
    const color = useArtworkColor(url);
    return React.createElement('div', { 'data-color': color.join(',') });
  }

  const container = makeDomElement('div');
  const root = createRoot(container as unknown as Element);

  await act(async () => {
    root.render(
      React.createElement(
        StrictMode,
        null,
        React.createElement(ArtworkProbe, {
          url: 'https://i1.sndcdn.com/artworks-strict-large.jpg',
        }),
      ),
    );
  });

  // StrictMode mounts -> cleans up (cancelling first request) -> remounts (issues second request)
  assert.equal(pending.length >= 2, true, 'StrictMode must invoke useArtworkColor effect twice');

  await act(async () => {
    for (const d of pending) {
      d.resolve({
        average: [100, 50, 10],
        primary: [255, 85, 0],
        secondary: [20, 40, 80],
        accent: '#ff5500',
      });
    }
  });

  assert.equal(container.firstChild?.getAttribute('data-color'), '255,85,0');

  await act(async () => {
    root.unmount();
  });
});

test('R4 regressions: usePageCover and PageCoverBackdrop handle StrictMode, route transitions, async races, and currentTrack fallback', async () => {
  ensureModuleHooks();
  const React = (await import('react')).default;
  const { act, StrictMode } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { usePageCover, usePageCoverStore } = await import('../src/lib/page-cover.ts');
  const { PageCoverBackdrop } = await import('../src/components/layout/PageCoverBackdrop.tsx');
  const { usePlayerStore } = await import('../src/stores/player.ts');

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  const g = globalThis as Record<string, unknown>;

  // 1. Rapid route switching + StrictMode mount/unmount for usePageCover
  usePageCoverStore.getState().setPageCover(null);
  usePlayerStore.setState({ currentTrack: null });

  function EntityRoute({ cover }: { cover: string | null }) {
    usePageCover(cover);
    return React.createElement('div', { 'data-route-cover': cover ?? 'none' });
  }

  const routeContainer = makeDomElement('div');
  const routeRoot = createRoot(routeContainer as unknown as Element);

  // /playlist/1 mounts under StrictMode
  await act(async () => {
    routeRoot.render(
      React.createElement(
        StrictMode,
        null,
        React.createElement(EntityRoute, {
          key: 'playlist-1',
          cover: 'https://i1.sndcdn.com/artworks-p1-large.jpg',
        }),
      ),
    );
  });
  assert.equal(
    usePageCoverStore.getState().pageCover,
    'https://i1.sndcdn.com/artworks-p1-large.jpg',
  );

  // Switch rapidly to /artist/2 (different key: EntityRoute(artist-2) mounts while EntityRoute(playlist-1) unmounts)
  await act(async () => {
    routeRoot.render(
      React.createElement(
        StrictMode,
        null,
        React.createElement(EntityRoute, {
          key: 'artist-2',
          cover: 'https://i1.sndcdn.com/artworks-a2-large.jpg',
        }),
      ),
    );
  });
  assert.equal(
    usePageCoverStore.getState().pageCover,
    'https://i1.sndcdn.com/artworks-a2-large.jpg',
    'unmounting playlist-1 must not clobber artist-2 pageCover',
  );

  // Switch to /library/likes (no EntityRoute mounted) -> pageCover clears cleanly
  await act(async () => {
    routeRoot.render(React.createElement(StrictMode, null, React.createElement('div')));
  });
  assert.equal(usePageCoverStore.getState().pageCover, null, 'switching away must clear pageCover');

  await act(async () => {
    routeRoot.unmount();
  });

  // 2. PageCoverBackdrop: currentTrack fallback + async extractPalette race cancellation
  const calls: Array<{ src: string; d: ReturnType<typeof deferred<unknown>> }> = [];
  g.__mockExtractPalette = (src: string) => {
    const d = deferred();
    calls.push({ src, d });
    return d.promise;
  };

  const backdropContainer = makeDomElement('div');
  const backdropRoot = createRoot(backdropContainer as unknown as Element);

  // 2a. Fallback to currentTrack when pageCover is null
  await act(async () => {
    usePageCoverStore.getState().setPageCover(null);
    usePlayerStore.setState({
      currentTrack: { artwork_url: 'https://i1.sndcdn.com/artworks-track-large.jpg' } as never,
    });
    backdropRoot.render(
      React.createElement(StrictMode, null, React.createElement(PageCoverBackdrop)),
    );
  });
  assert.equal(calls.at(-1)?.src, 'https://i1.sndcdn.com/artworks-track-t200x200.jpg');
  await act(async () => {
    for (const c of calls) {
      c.d.resolve({
        average: [40, 80, 120],
        primary: [40, 120, 220],
        secondary: [80, 160, 240],
        accent: '#2878dc',
      });
    }
  });
  let el = backdropContainer.firstChild!;
  assert.equal(el.getAttribute('data-active'), '');
  assert.equal(el.style.getPropertyValue('--page-cover-a'), 'rgb(40, 120, 220)');
  assert.equal(el.style.getPropertyValue('--page-cover-b'), 'rgb(80, 160, 240)');

  // 2b. Slow cover A vs fast cover B race: stale A resolution must be ignored
  calls.length = 0;
  await act(async () => {
    usePageCoverStore.getState().setPageCover('https://i1.sndcdn.com/artworks-slowA-large.jpg');
  });
  const slowA = calls.filter((c) => c.src.includes('slowA'));
  assert.equal(slowA.length >= 1, true);

  await act(async () => {
    usePageCoverStore.getState().setPageCover('https://i1.sndcdn.com/artworks-fastB-large.jpg');
  });
  const fastB = calls.filter((c) => c.src.includes('fastB'));
  assert.equal(fastB.length >= 1, true);

  await act(async () => {
    for (const c of fastB) {
      c.d.resolve({
        average: [20, 180, 90],
        primary: [20, 180, 90],
        secondary: [60, 200, 130],
        accent: '#14b45a',
      });
    }
  });
  el = backdropContainer.firstChild!;
  assert.equal(el.style.getPropertyValue('--page-cover-a'), 'rgb(20, 180, 90)');

  // Now resolve stale slowA -> must NOT overwrite fastB
  await act(async () => {
    for (const c of slowA) {
      c.d.resolve({
        average: [240, 10, 10],
        primary: [240, 10, 10],
        secondary: [250, 50, 50],
        accent: '#f00a0a',
      });
    }
  });
  el = backdropContainer.firstChild!;
  assert.equal(
    el.style.getPropertyValue('--page-cover-a'),
    'rgb(20, 180, 90)',
    'stale slowA resolution must not overwrite fastB',
  );

  // 2c. Pending cover C reset to null before resolution -> stale C ignored and backdrop deactivated
  calls.length = 0;
  await act(async () => {
    usePlayerStore.setState({ currentTrack: null });
    usePageCoverStore.getState().setPageCover('https://i1.sndcdn.com/artworks-pendingC-large.jpg');
  });
  const pendingC = calls.filter((c) => c.src.includes('pendingC'));
  assert.equal(pendingC.length >= 1, true);

  await act(async () => {
    usePageCoverStore.getState().setPageCover(null);
  });
  el = backdropContainer.firstChild!;
  assert.equal(el.getAttribute('data-active'), null);
  assert.equal(el.style.getPropertyValue('--page-cover-a'), 'transparent');

  await act(async () => {
    for (const c of pendingC) {
      c.d.resolve({
        average: [240, 10, 10],
        primary: [240, 10, 10],
        secondary: [250, 50, 50],
        accent: '#f00a0a',
      });
    }
  });
  el = backdropContainer.firstChild!;
  assert.equal(el.getAttribute('data-active'), null, 'stale pendingC must not reactivate backdrop');
  assert.equal(el.style.getPropertyValue('--page-cover-a'), 'transparent');

  await act(async () => {
    backdropRoot.unmount();
  });
});
