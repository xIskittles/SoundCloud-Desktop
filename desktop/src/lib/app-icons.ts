export const APP_ICONS = ['ember', 'mono', 'auto'] as const;

export type AppIconId = (typeof APP_ICONS)[number];

export const DEFAULT_APP_ICON: AppIconId = 'auto';
