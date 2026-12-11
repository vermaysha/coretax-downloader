// Which save route this browser takes (spec §7): the folder route where
// `showDirectoryPicker` exists, the Downloads fallback otherwise (e.g. Brave).
// Detected in a window (content script, popup, folder page); the service worker
// has no window, so every writer message names the route.

export type SaveRoute = 'folder' | 'downloads';

/** e2e build only: storage.local flag that hides the picker (spec §13). */
export const HIDE_PICKER_TEST_KEY = 'ctdTest.hideFolderPicker';

export async function detectSaveRoute(win: Window = window): Promise<SaveRoute> {
  if (import.meta.env.MODE === 'e2e') {
    const flag = (await browser.storage.local.get(HIDE_PICKER_TEST_KEY))[HIDE_PICKER_TEST_KEY];
    if (flag === true) return 'downloads';
  }
  return typeof (win as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
    ? 'folder'
    : 'downloads';
}
