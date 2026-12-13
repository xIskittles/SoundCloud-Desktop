import type {Scheme} from './scheme';

/**
 * Shared theme/perf var application. Used by the main-window ThemeProvider and the
 * standalone tray-popover window (a separate webview context that can't read the
 * main window's :root vars), so the accent + perf gating stay byte-identical.
 */

function parseHex(hex: string, fallback: [number, number, number]): [number, number, number] {
    const clean = hex.replace('#', '').trim();
    if (!/^[0-9a-f]{6}$/i.test(clean)) return fallback;
    return [
        Number.parseInt(clean.slice(0, 2), 16),
        Number.parseInt(clean.slice(2, 4), 16),
        Number.parseInt(clean.slice(4, 6), 16),
    ];
}

/** Write the accent CSS variables (+contrast) onto a root element. */
export function applyAccentVars(accentColor: string, root: HTMLElement = document.documentElement) {
    const [r, g, b] = parseHex(accentColor, [245, 245, 247]);
    const rgb = `${r}, ${g}, ${b}`;
    const hover = `rgb(${Math.min(255, r + 24)}, ${Math.min(255, g + 24)}, ${Math.min(255, b + 24)})`;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    root.style.setProperty('--color-accent', accentColor);
    root.style.setProperty('--color-accent-hover', hover);
    root.style.setProperty('--accent-rgb', `${r} ${g} ${b}`);
    root.style.setProperty('--color-accent-glow', `rgba(${rgb}, 0.18)`);
    root.style.setProperty('--color-accent-selection', `rgba(${rgb}, 0.26)`);
    root.style.setProperty('--accent-soft', `rgba(${rgb}, 0.14)`);
    root.style.setProperty('--color-accent-contrast', lum > 160 ? '#0a0a0c' : '#ffffff');
}

/** Write the background CSS variables onto a root element. */
export function applyBgVars(bgPrimary: string, root: HTMLElement = document.documentElement) {
    const [r, g, b] = parseHex(bgPrimary, [10, 10, 12]);
    root.style.setProperty('--bg-primary', bgPrimary);
    root.style.setProperty('--color-bg-primary', bgPrimary);
    root.style.setProperty('--paper', `${r} ${g} ${b}`);
    root.style.setProperty('--bg-titlebar', `rgba(${r}, ${g}, ${b}, 0.95)`);
}

export function applyScheme(scheme: Scheme, root: HTMLElement = document.documentElement) {
    root.dataset.scheme = scheme;
}

/** Drives index.css `[data-perf="…"]` rules (glass blur radii, idle-animation gates). */
export function applyPerfMode(perfMode: string, root: HTMLElement = document.documentElement) {
    root.dataset.perf = perfMode;
}
