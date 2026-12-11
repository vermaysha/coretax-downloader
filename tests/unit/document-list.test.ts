// @vitest-environment happy-dom
// Spec §3: what counts as a PDF button and a Document List. Fixtures are
// hand-made and fictional, shaped like the eBupot and e-Faktur markup.
import { beforeEach, describe, expect, it } from 'vitest';
import { findDocumentLists, hasUnrecognisedPdfHints, isPdfButton } from '@/utils/documentList';

const ebupotLike = `
<nui-grid><div class="ng-tablewrap"><p-table><div class="nui-tbl p-datatable">
  <div class="ng-tools">
    <button class="ng-btn" aria-label="Muat ulang"><i class="pi pi-refresh"></i></button>
    <div class="ng-exportflat">
      <button class="ng-btn ng-btn--pdf" id="export"><i class="pi pi-file-pdf"></i></button>
    </div>
  </div>
  <div class="p-datatable-wrapper"><table>
    <thead><tr><th><button id="head"><i class="pi pi-file-pdf"></i></button></th><th>Nomor</th></tr></thead>
    <tbody>
      <tr><td><button id="view"><i class="pi pi-eye"></i></button><button id="pdf1"><i class="pi pi-file-pdf"></i></button></td><td>BP-001</td></tr>
      <tr><td><button id="pdf2" disabled><i class="pi pi-file-pdf"></i></button></td><td>BP-002</td></tr>
    </tbody>
  </table></div>
  <p-paginator><div class="p-paginator"><button id="next" class="p-paginator-next"><i class="pi pi-file-pdf"></i></button></div></p-paginator>
</div></p-table></div></nui-grid>`;

const efakturLike = `
<div class="scaled-datatable"><p-table><div class="p-datatable">
  <div class="p-toolbar">
    <button class="p-button">Buat Faktur</button>
    <button class="p-button p-button-danger" id="export2"><span class="p-button-icon pi pi-file-pdf"></span></button>
  </div>
  <div class="p-datatable-wrapper"><table>
    <tbody>
      <tr>
        <td><button id="EditButton"><span class="pi pi-pencil"></span></button>
            <button id="DownloadButton"><span class="p-button-icon pi pi-file-pdf"></span></button>
            <button id="CancelButton"><span class="pi pi-stop-circle"></span></button></td>
        <td>FK-001</td>
      </tr>
    </tbody>
  </table></div>
</div></p-table></div>`;

const byId = (id: string) => document.getElementById(id) as HTMLButtonElement;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('isPdfButton', () => {
  it('accepts PDF buttons in eBupot-like rows, disabled ones included', () => {
    document.body.innerHTML = ebupotLike;
    expect(isPdfButton(byId('pdf1'))).toBe(true);
    expect(isPdfButton(byId('pdf2'))).toBe(true);
  });

  it('accepts the PDF button in an e-Faktur-like row', () => {
    document.body.innerHTML = efakturLike;
    expect(isPdfButton(byId('DownloadButton'))).toBe(true);
  });

  it('rejects Edit and Cancel buttons beside it', () => {
    document.body.innerHTML = efakturLike;
    expect(isPdfButton(byId('EditButton'))).toBe(false);
    expect(isPdfButton(byId('CancelButton'))).toBe(false);
  });

  it('rejects toolbar, header and paginator buttons even with a PDF icon', () => {
    document.body.innerHTML = ebupotLike + efakturLike;
    for (const id of ['export', 'export2', 'head', 'next', 'view']) {
      expect(isPdfButton(byId(id)), id).toBe(false);
    }
  });

  it('rejects a PDF-icon button in a tbody row outside any table', () => {
    document.body.innerHTML = '<div><button id="loose"><i class="pi-file-pdf"></i></button></div>';
    expect(isPdfButton(byId('loose'))).toBe(false);
  });
});

describe('findDocumentLists', () => {
  it('finds nothing on a page without PDF buttons in table rows', () => {
    document.body.innerHTML = '<h1>Dasbor</h1><table><tbody><tr><td><button>Lihat</button></td></tr></tbody></table>';
    expect(findDocumentLists(document)).toEqual([]);
  });

  it('finds nothing while the table shows the false empty first load', () => {
    document.body.innerHTML = ebupotLike;
    document.querySelector('tbody')!.innerHTML = '<tr><td colspan="2">Tidak ada data</td></tr>';
    expect(findDocumentLists(document)).toEqual([]);
  });

  it('finds one Document List per table, in page order, with its toolbar', () => {
    document.body.innerHTML = ebupotLike + efakturLike;
    const lists = findDocumentLists(document);
    expect(lists.map((l) => l.table)).toEqual([...document.querySelectorAll('table')]);
    expect(lists.map((l) => l.toolbar?.className)).toEqual(['ng-tools', 'p-toolbar']);
  });

  it('has no toolbar when the table has none nearby', () => {
    document.body.innerHTML = '<table><tbody><tr><td><button><i class="pi-file-pdf"></i></button></td></tr></tbody></table>';
    const [list] = findDocumentLists(document);
    expect(list!.toolbar).toBeNull();
  });
});

describe('hasUnrecognisedPdfHints', () => {
  it('is false on a recognised list, toolbar export buttons included', () => {
    document.body.innerHTML = ebupotLike + efakturLike;
    expect(hasUnrecognisedPdfHints(document)).toBe(false);
  });

  it('is true when table rows show PDF icons the rule does not accept', () => {
    document.body.innerHTML = '<table><tbody><tr><td><a href="#"><i class="pi pi-file-pdf"></i></a></td></tr></tbody></table>';
    expect(findDocumentLists(document)).toEqual([]);
    expect(hasUnrecognisedPdfHints(document)).toBe(true);
  });

  it('is false on a page with no PDF icons in tables', () => {
    document.body.innerHTML = '<div class="p-toolbar"><button><i class="pi pi-file-pdf"></i></button></div>';
    expect(hasUnrecognisedPdfHints(document)).toBe(false);
  });
});
