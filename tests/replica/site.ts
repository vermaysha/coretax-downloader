// The two Coretax Document Lists the replica imitates, with the paths and
// behaviours observed on the live portal (issue 01). Data is fictional.

export type ListKind = 'ebupot' | 'efaktur';

export interface ListSite {
  /** Page address on the Coretax origin. */
  pagePath: string;
  /** Page heading (used later for the Batch subfolder name). */
  title: string;
  listApi: string;
  downloadApi: string;
  /** Column headers after the action column, in order. */
  columns: string[];
  /** Default rows per page. */
  pageSize: number;
  /** e-Faktur fires the list request again after each download. */
  reloadAfterDownload: boolean;
  /** Prefix of fictional row ids and server file names. */
  idPrefix: string;
}

export const LISTS: Record<ListKind, ListSite> = {
  ebupot: {
    pagePath: '/withholding-slips-portal/id-ID/my-withholding-slips',
    title: 'Bukti Potong Saya',
    listApi: '/withholdingslipsportal/api/GetMyWithholdingSlip',
    downloadApi: '/withholdingslipsportal/api/DownloadWithholdingSlips/download-pdf-document',
    columns: ['Nomor Bukti Potong', 'Nama Pemotong', 'Masa Pajak', 'Penghasilan Bruto'],
    pageSize: 10,
    reloadAfterDownload: false,
    idPrefix: 'BP',
  },
  efaktur: {
    pagePath: '/e-invoice-portal/id-ID/output-tax',
    title: 'Pajak Keluaran',
    listApi: '/einvoiceportal/api/outputinvoice/list',
    downloadApi: '/einvoiceportal/api/DownloadInvoice/download-invoice-document',
    columns: ['Nomor Faktur Pajak', 'Nama Pembeli', 'Tanggal Faktur', 'DPP'],
    pageSize: 50,
    reloadAfterDownload: true,
    idPrefix: 'FK',
  },
};
