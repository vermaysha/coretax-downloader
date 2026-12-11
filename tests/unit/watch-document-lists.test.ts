// @vitest-environment happy-dom
// Spec §3: recognition watches continuously; lists come and go with their PDF buttons.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { watchDocumentLists, type DocumentList } from '@/utils/documentList';

const table = (id: string, rows: string) =>
  `<div id="${id}"><div class="p-toolbar"></div><table><tbody>${rows}</tbody></table></div>`;
const pdfRow = '<tr><td><button><i class="pi pi-file-pdf"></i></button></td></tr>';
const emptyRow = '<tr><td>Tidak ada data</td></tr>';

let seen: DocumentList[][];
let stop: () => void;
const settle = () => new Promise((r) => setTimeout(r, 0));
const tableOf = (id: string) => document.querySelector(`#${id} table`);

beforeEach(() => {
  document.body.innerHTML = '';
  seen = [];
});
afterEach(() => stop());

it('reports the lists already on the page at start', () => {
  document.body.innerHTML = table('a', pdfRow);
  stop = watchDocumentLists(document, (lists) => seen.push(lists));
  expect(seen).toHaveLength(1);
  expect(seen[0]!.map((l) => l.table)).toEqual([tableOf('a')]);
});

it('reports a list when its first PDF button appears after a slow load, and drops it when the table goes', async () => {
  document.body.innerHTML = table('a', emptyRow);
  stop = watchDocumentLists(document, (lists) => seen.push(lists));
  expect(seen).toEqual([[]]);

  document.querySelector('tbody')!.innerHTML = pdfRow + pdfRow;
  await settle();
  expect(seen.at(-1)!.map((l) => l.table)).toEqual([tableOf('a')]);

  document.getElementById('a')!.remove();
  await settle();
  expect(seen.at(-1)).toEqual([]);
});

it('does not report again when rows are re-rendered in the same table', async () => {
  document.body.innerHTML = table('a', pdfRow);
  stop = watchDocumentLists(document, (lists) => seen.push(lists));
  document.querySelector('tbody')!.innerHTML = pdfRow;
  await settle();
  expect(seen).toHaveLength(1);
});

it('reports two lists in page order', async () => {
  stop = watchDocumentLists(document, (lists) => seen.push(lists));
  document.body.innerHTML = table('a', pdfRow) + table('b', pdfRow);
  await settle();
  expect(seen.at(-1)!.map((l) => l.table)).toEqual([tableOf('a'), tableOf('b')]);
});

it('stops reporting once stopped', async () => {
  stop = watchDocumentLists(document, (lists) => seen.push(lists));
  stop();
  document.body.innerHTML = table('a', pdfRow);
  await settle();
  expect(seen).toEqual([[]]);
});
