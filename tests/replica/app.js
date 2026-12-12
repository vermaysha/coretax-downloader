// Browser side of the Coretax replica. Plain JS, served as-is to the routed page.
// Imitates the markup and behaviour observed on the live portal:
// PrimeNG-like tables, XHR list and download requests in the shared envelope,
// a false empty first load, a loading overlay on later loads, a list reload
// after each download (e-Faktur), and the save through a synthetic click on a
// blob: anchor. Everything here is fictional.
(function () {
  'use strict';

  const config = window.__REPLICA__;
  const root = document.getElementById('replica-root');

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children || []) node.append(c);
    return node;
  }

  function toast(message) {
    const t = el('div', { class: 'p-toast', role: 'alert', text: message });
    document.body.append(t);
    setTimeout(() => t.remove(), 3000);
  }

  function post(url, body, responseType, onDone) {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.responseType = responseType;
    xhr.addEventListener('loadend', () => {
      let data = null;
      try {
        data = xhr.responseType === 'json' ? xhr.response : JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      onDone(xhr.status, data);
    });
    xhr.send(JSON.stringify(body));
  }

  function base64ToBlob(b64, type) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }

  // How Coretax saves: a synthetic click dispatched on a blob: anchor.
  function save(env) {
    const url = URL.createObjectURL(base64ToBlob(env.Content, env.ContentType || 'application/pdf'));
    const a = document.createElement('a');
    a.href = url;
    a.download = env.FileName;
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  function mountList(list, listIndex) {
    const ebupot = list.kind === 'ebupot';
    const state = { page: 0, rows: list.pageSize, total: null, data: [], loading: false, loaded: false, filters: [], sortField: null, sortOrder: 1 };

    const tbody = el('tbody', { class: 'p-datatable-tbody' });
    const headRow = el('tr', {}, [
      ...(ebupot ? [] : [el('th', { class: 'p-selection-column' }, [el('p-tableheadercheckbox')])]),
      el('th', { text: 'AKSI' }),
      // Clicking a header sorts by it (again: descending), back to page 1, as PrimeNG does.
      ...list.columns.map((c) => el('th', { class: 'p-sortable-column', text: c, onclick: () => sortBy(c) })),
    ]);
    const thead = el('thead', { class: 'p-datatable-thead' }, [headRow]);
    if (ebupot) {
      // eBupot has a second header row of per-column filters.
      thead.append(el('tr', {}, [el('th'), ...list.columns.map(() => el('th', {}, [el('input', { type: 'text' })]))]));
    }
    const table = el('table', { class: 'p-datatable-table', role: 'table' }, [thead, tbody]);

    // The toolbar carries Coretax's own export buttons, including a red PDF one.
    // It is not a row button, so it must never count as a Document.
    const toolbar = ebupot
      ? el('div', { class: 'ng-tools' }, [
          el('button', { class: 'ng-btn', 'aria-label': 'Muat ulang', onclick: () => load() }, [el('i', { class: 'pi pi-refresh' })]),
          el('div', { class: 'ng-exportflat' }, [
            el('button', { class: 'ng-btn ng-btn--csv', text: 'CSV' }),
            el('button', { class: 'ng-btn ng-btn--excel', text: 'Excel' }),
            el('button', { class: 'ng-btn ng-btn--pdf p-button-danger', 'aria-label': 'Export PDF' }, [el('i', { class: 'pi pi-file-pdf' })]),
          ]),
        ])
      : el('div', { class: 'p-toolbar' }, [
          el('button', { class: 'p-button', text: 'Buat Faktur' }),
          el('button', { class: 'p-button p-button-danger', 'aria-label': 'Export PDF' }, [el('span', { class: 'p-button-icon pi pi-file-pdf' })]),
        ]);

    // A filter on the buyer/withholder name column; applying it goes back to page 1.
    const nameColumn = list.columns[1];
    const filterInput = el('input', { type: 'text', 'aria-label': 'Cari ' + nameColumn });
    const filterBar = el('div', { class: 'replica-filter' }, [
      filterInput,
      el('button', {
        type: 'button',
        class: 'p-button',
        text: 'Terapkan filter',
        onclick: () => {
          state.filters = filterInput.value ? [{ PropertyName: nameColumn, Value: filterInput.value, MatchMode: 'contains', CaseSensitive: false, AsString: true }] : [];
          state.page = 0;
          load(true);
        },
      }),
    ]);

    const paginator = el('p-paginator');
    const datatable = el('div', { class: ebupot ? 'nui-tbl p-datatable' : 'p-datatable', 'data-replica-list': String(listIndex) }, [
      toolbar,
      filterBar,
      el('div', { class: 'p-datatable-wrapper' }, [table]),
      paginator,
    ]);
    const wrapped = ebupot
      ? el('nui-grid', {}, [el('div', { class: 'ng-tablewrap' }, [el('p-table', {}, [datatable])])])
      : el('div', { class: 'scaled-datatable' }, [el('p-table', {}, [datatable])]);
    root.append(wrapped);

    function setLoading(on) {
      state.loading = on;
      const overlay = datatable.querySelector('.p-datatable-loading-overlay');
      // The first load shows no overlay: the live portal showed a false empty list.
      if (on && state.loaded && !overlay) {
        datatable.append(el('div', { class: 'p-datatable-loading-overlay' }, [el('i', { class: 'p-datatable-loading-icon pi pi-spinner' })]));
      }
      if (!on && overlay) overlay.remove();
    }

    // `force`: a user change of filter or sort, which PrimeNG sends even while loading.
    function load(force) {
      if (state.loading && !force) return;
      const seq = (state.seq = (state.seq || 0) + 1);
      setLoading(true);
      const body = {
        First: state.page * state.rows,
        Rows: state.rows,
        SortField: state.sortField,
        SortOrder: state.sortOrder,
        Filters: state.filters,
        LanguageId: 'id-ID',
        TaxpayerAggregateIdentifier: 'TP-FIKTIF-0001',
      };
      post(list.listApi, body, ebupot ? 'json' : '', (status, env) => {
        if (seq !== state.seq) return; // a newer request replaced this one
        setLoading(false);
        if (status !== 200 || !env || !env.Payload) {
          toast('Gagal memuat data');
          return;
        }
        state.loaded = true;
        state.total = env.Payload.TotalRecords;
        state.data = env.Payload.Data;
        render();
      });
    }

    function download(item, index) {
      if (state.loading) return; // clicks while loading do nothing, as on the portal
      post(list.downloadApi, { RecordIdentifier: item.Id, DocumentIndex: index }, ebupot ? 'json' : '', (status, env) => {
        if (status === 200 && env && env.IsDownloadFile && env.IsSuccessful && env.Content) save(env);
        else toast((env && env.Message) || 'Gagal mengunduh dokumen');
        if (list.reloadAfterDownload) load();
      });
    }

    function sortBy(column) {
      state.sortOrder = state.sortField === column ? -state.sortOrder : 1;
      state.sortField = column;
      state.page = 0;
      load(true);
    }

    function goTo(page) {
      if (state.loading || page === state.page) return;
      state.page = page;
      load();
    }

    function actionCell(item) {
      const pdfs = item.PdfButtons.map((s, i) =>
        ebupot
          ? el('button', { class: 'ng-actbtn p-button-danger', 'aria-label': 'Download', disabled: s === 'disabled', onclick: () => download(item, i) }, [el('i', { class: 'pi pi-file-pdf' })])
          : el('button', { id: 'DownloadButton', class: 'p-button p-button-danger', disabled: s === 'disabled', onclick: () => download(item, i) }, [el('span', { class: 'p-button-icon pi pi-file-pdf' })]),
      );
      if (ebupot) {
        return el('td', {}, [el('button', { class: 'ng-actbtn', 'aria-label': 'View' }, [el('i', { class: 'pi pi-eye' })]), ...pdfs]);
      }
      // e-Faktur puts Edit and Cancel invoice beside the PDF button; both change data on the portal.
      return el('td', {}, [
        el('button', { id: 'EditButton', class: 'p-button', onclick: () => toast('Edit (replika)') }, [el('span', { class: 'p-button-icon pi pi-pencil' })]),
        ...pdfs,
        el('button', { id: 'CancelButton', class: 'p-button', onclick: () => toast('Batal (replika)') }, [el('span', { class: 'p-button-icon pi pi-stop-circle' })]),
      ]);
    }

    function render() {
      // Rows are replaced, never reused, as on the portal.
      tbody.replaceChildren();
      if (state.data.length === 0) {
        tbody.append(el('tr', { class: 'p-datatable-emptymessage' }, [el('td', { colspan: String(list.columns.length + 2), text: 'Tidak ada data' })]));
      }
      for (const item of state.data) {
        tbody.append(
          el('tr', { class: 'p-selectable-row', 'data-row-id': item.Id }, [
            ...(ebupot ? [] : [el('td', {}, [el('p-tablecheckbox')])]),
            actionCell(item),
            // eBupot repeats each column's header in a hidden label inside the cell
            // (PrimeNG's responsive layout), so a cell's textContent starts with it.
            ...list.columns.map((c) =>
              ebupot
                ? el('td', {}, [el('span', { class: 'p-column-title', style: 'display:none', text: c }), document.createTextNode(item.Cells[c] ?? '')])
                : el('td', { text: item.Cells[c] ?? '' }),
            ),
          ]),
        );
      }
      renderPaginator();
    }

    function renderPaginator() {
      const pages = state.total ? Math.ceil(state.total / state.rows) : 1;
      const first = state.page === 0;
      const last = state.page >= pages - 1;
      // Stock PrimeNG: only the current page number is shown, never the total.
      paginator.replaceChildren(
        el('div', { class: 'p-paginator' }, [
          el('button', { type: 'button', class: 'p-paginator-prev' + (first ? ' p-disabled' : ''), disabled: first, 'aria-label': 'Previous Page', onclick: () => goTo(state.page - 1) }),
          el('span', { class: 'p-paginator-pages' }, [
            el('button', { type: 'button', class: 'p-paginator-page p-highlight', text: String(state.page + 1) }),
          ]),
          el('button', { type: 'button', class: 'p-paginator-next' + (last ? ' p-disabled' : ''), disabled: last, 'aria-label': 'Next Page', onclick: () => goTo(state.page + 1) }),
          el('p-dropdown', { class: 'p-paginator-rpp-options', text: String(state.rows) }),
        ]),
      );
    }

    render(); // the false empty state, before the first list response
    // Coretax is an Angular app: its first list request goes out after the page
    // has loaded, never while the HTML is still being parsed.
    if (document.readyState === 'complete') load();
    else window.addEventListener('load', () => load(), { once: true });
  }

  config.lists.forEach(mountList);
})();
