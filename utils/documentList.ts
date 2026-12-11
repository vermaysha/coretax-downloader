// Recognising Document Lists on a Coretax page (spec §3). Pure DOM reads; no
// module-specific code, so any Coretax table that follows the rule qualifies.

/** Marker shared by every PDF button seen on eBupot and e-Faktur. */
const PDF_ICON = '.pi-file-pdf';
/** Toolbars Coretax wraps its export buttons in (e-Faktur, eBupot, ARIA). */
const TOOLBAR = '.p-toolbar, .ng-tools, [role="toolbar"]';
const PAGINATOR = '.p-paginator, p-paginator';
/** How far up from the table to look for its toolbar. */
const MAX_TOOLBAR_DEPTH = 6;

export interface DocumentList {
  table: HTMLTableElement;
  /** Where the Batch button goes, or null when the table has no toolbar nearby. */
  toolbar: Element | null;
}

/**
 * The §3 rule: a `<button>` inside a `tbody tr` of a table that contains an
 * element with class `pi-file-pdf`. Disabled buttons still count here; the
 * Batch treats them as "no document".
 */
export function isPdfButton(button: Element): boolean {
  if (button.tagName !== 'BUTTON') return false;
  const row = button.closest('tr');
  if (!row || row.parentElement?.tagName !== 'TBODY') return false;
  if (!row.closest('table')) return false;
  return button.querySelector(PDF_ICON) !== null;
}

/** PDF buttons of one table's body rows, top to bottom. */
export function pdfButtons(table: HTMLTableElement): HTMLButtonElement[] {
  return [...table.querySelectorAll<HTMLButtonElement>('tbody tr button')].filter(
    (b) => b.closest('table') === table && isPdfButton(b),
  );
}

/** Every Document List in `root`, in page order. */
export function findDocumentLists(root: ParentNode): DocumentList[] {
  return [...root.querySelectorAll('table')]
    .filter((table) => pdfButtons(table).length > 0)
    .map((table) => ({ table, toolbar: findToolbar(table) }));
}

/**
 * True when a table body row shows a PDF icon outside any PDF button, i.e. the
 * page "clearly has PDF buttons" the §3 rule did not accept (spec §11 popup:
 * suggest a report on GitHub).
 */
export function hasUnrecognisedPdfHints(root: ParentNode): boolean {
  return [...root.querySelectorAll(`table tbody tr ${PDF_ICON}`)].some((icon) => {
    const button = icon.closest('button');
    return !button || !isPdfButton(button);
  });
}

/**
 * Watches `doc` continuously (spec §3) and calls `onChange` with every
 * Document List now and whenever the set of lists or their toolbars changes.
 * Re-rendered rows inside the same table do not count as a change.
 * Returns a function that stops watching.
 */
export function watchDocumentLists(doc: Document, onChange: (lists: DocumentList[]) => void): () => void {
  let current: DocumentList[] = [];
  const check = () => {
    const next = findDocumentLists(doc);
    if (sameLists(current, next)) return;
    current = next;
    onChange(next);
  };

  current = findDocumentLists(doc);
  onChange(current);
  const observer = new MutationObserver(check);
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  return () => observer.disconnect();
}

function sameLists(a: DocumentList[], b: DocumentList[]): boolean {
  return a.length === b.length && a.every((l, i) => l.table === b[i]!.table && l.toolbar === b[i]!.toolbar);
}

/**
 * The toolbar that belongs to `table`: the nearest one found walking up,
 * without climbing into a container that also holds another table.
 */
function findToolbar(table: HTMLTableElement): Element | null {
  let node: Element | null = table.parentElement;
  for (let depth = 0; node && depth < MAX_TOOLBAR_DEPTH; depth++, node = node.parentElement) {
    if ([...node.querySelectorAll('table')].some((t) => t !== table && !table.contains(t))) return null;
    const toolbar = [...node.querySelectorAll(TOOLBAR)].find(
      (el) => !table.contains(el) && !el.contains(table) && !el.closest(PAGINATOR),
    );
    if (toolbar) return toolbar;
  }
  return null;
}
