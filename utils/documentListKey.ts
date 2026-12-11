// The Document List key (spec §9), shared by settings and Batch records.

/** A path segment like `id-ID` or `en-US`. */
const LOCALE_SEGMENT = /^[a-z]{2}-[A-Z]{2}$/;

/**
 * `https://…/e-invoice-portal/id-ID/output-tax?x#y`, list 0 → `e-invoice-portal/output-tax#1`.
 * @param index the list's 0-based order among Document Lists on the page.
 */
export function documentListKey(url: string, index: number): string {
  const path = new URL(url).pathname
    .split('/')
    .filter((segment) => segment !== '' && !LOCALE_SEGMENT.test(segment))
    .join('/');
  return `${path}#${index + 1}`;
}
