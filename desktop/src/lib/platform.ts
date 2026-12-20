export function isAndroid(): boolean {
  if ((globalThis as Record<string, unknown>).__SCD_ANDROID__) {
    return true;
  }
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

export function isMobile(): boolean {
  return isAndroid();
}

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !!(navigator.platform?.startsWith('Mac') || navigator.userAgent.includes('Mac'));
}

export function isLinux(): boolean {
  if (isAndroid() || typeof navigator === 'undefined') return false;
  return !!(navigator.platform?.startsWith('Linux') || navigator.userAgent.includes('Linux'));
}

export function isWindows(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !!(navigator.platform?.startsWith('Win') || navigator.userAgent.includes('Windows'));
}

export type DesktopOs = 'mac' | 'linux' | 'windows';

export function desktopOs(): DesktopOs {
  if (isMac()) return 'mac';
  if (isLinux()) return 'linux';
  return 'windows';
}
