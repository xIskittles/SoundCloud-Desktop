import { getCurrentWindow } from '@tauri-apps/api/window';
import { isAndroid } from './platform';

export async function toggleWindowFullscreen() {
  if (isAndroid()) return;
  const currentWindow = getCurrentWindow();
  const isFullscreen = await currentWindow.isFullscreen();
  await currentWindow.setFullscreen(!isFullscreen);
}
