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

/** Compute the accent CSS variables (+contrast) for an accent hex color. */
export function getAccentCssVars(accentColor: string): Record<string, string> {
    const [r, g, b] = parseHex(accentColor, [245, 245, 247]);
    const rgb = `${r}, ${g}, ${b}`;
    const hover = `rgb(${Math.min(255, r + 24)}, ${Math.min(255, g + 24)}, ${Math.min(255, b + 24)})`;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return {
        '--color-accent': accentColor,
        '--color-accent-hover': hover,
        '--accent-rgb': `${r} ${g} ${b}`,
        '--color-accent-glow': `rgba(${rgb}, 0.18)`,
        '--color-accent-selection': `rgba(${rgb}, 0.26)`,
        '--accent-soft': `rgba(${rgb}, 0.14)`,
        '--color-accent-contrast': lum > 160 ? '#08080a' : '#ffffff',
    };
}

/** Write the accent CSS variables (+contrast) onto a root element. */
export function applyAccentVars(accentColor: string, root: HTMLElement = document.documentElement) {
    for (const [key, value] of Object.entries(getAccentCssVars(accentColor))) {
        root.style.setProperty(key, value);
    }
}

/** Write the background CSS variables onto a root element. */
export function applyBgVars(bgPrimary: string, root: HTMLElement = document.documentElement) {
    const [r, g, b] = parseHex(bgPrimary, [8, 8, 10]);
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
