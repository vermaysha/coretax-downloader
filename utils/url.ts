// URL helpers shared by the catcher (main world) and the content script.

/**
 * The path of `url` without origin, query and hash: the source key of a list
 * request and the page path in "Salin info untuk laporan". Never throws; a
 * value that is not an absolute URL loses only its query and hash.
 */
export function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split(/[?#]/)[0] ?? '';
  }
}
