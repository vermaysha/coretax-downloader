<script lang="ts">
  // Popup (spec §11): Document Lists on the active tab, Batch state, folder,
  // naming for the active list, subfolder format, fallback parent, reset.
  import { ISSUES_URL } from '@/utils/coretax';
  import { folderSummary, openFolderPage, requestFolderAccess, type ListsReport, type WriterAccess } from '@/utils/messages';
  import { nameFromCells } from '@/utils/naming';
  import {
    DEFAULT_LIST_NAMING,
    loadFallbackParent,
    loadListNaming,
    loadSubfolderFormat,
    resetSettings,
    saveFallbackParent,
    saveListNaming,
    saveSubfolderFormat,
    SEPARATORS,
    type ListNaming,
  } from '@/utils/settings';
  import { detectLists } from './detection';

  let checked = $state(false);
  let report = $state<ListsReport | null>(null);
  let access = $state<WriterAccess | null>(null);
  let selectedKey = $state('');
  let naming = $state<ListNaming>({ ...DEFAULT_LIST_NAMING, columns: [] });
  let subfolderFormat = $state('');
  let fallbackParent = $state('');
  let confirmingReset = $state(false);

  const selected = $derived(report?.lists.find((l) => l.key === selectedKey) ?? null);
  /** Picked columns first, in name order, then the list's other headers. */
  const columnChoices = $derived.by(() => {
    const others = (selected?.headers ?? []).filter((h, i, all) => h && all.indexOf(h) === i && !naming.columns.includes(h));
    return [...naming.columns, ...others];
  });
  const preview = $derived.by(() => {
    if (!selected?.firstRow) return null;
    if (naming.mode === 'asli') return 'Nama file dari Coretax';
    const result = nameFromCells({ ...naming, headers: selected.headers, cells: selected.firstRow, fileName: null });
    return result.fallback ? `Nama file dari Coretax (${result.fallback})` : result.name;
  });

  async function loadSettings() {
    [subfolderFormat, fallbackParent] = await Promise.all([loadSubfolderFormat(), loadFallbackParent()]);
    if (selectedKey) naming = await loadListNaming(selectedKey);
  }

  async function init() {
    const [found, folder] = await Promise.all([detectLists(), requestFolderAccess().catch(() => null)]);
    report = found;
    access = folder;
    selectedKey = found?.batch?.key ?? found?.lists[0]?.key ?? '';
    await loadSettings();
    checked = true;
  }
  void init();

  async function selectList(key: string) {
    selectedKey = key;
    naming = await loadListNaming(key);
  }

  function setNaming(change: Partial<ListNaming>) {
    naming = { ...naming, ...change };
    void saveListNaming(selectedKey, naming);
  }

  function toggleColumn(column: string) {
    const on = naming.columns.includes(column);
    setNaming({ columns: on ? naming.columns.filter((c) => c !== column) : [...naming.columns, column] });
  }

  function moveColumn(index: number, by: -1 | 1) {
    const columns = [...naming.columns];
    const target = index + by;
    if (target < 0 || target >= columns.length) return;
    [columns[index], columns[target]] = [columns[target]!, columns[index]!];
    setNaming({ columns });
  }

  async function reset() {
    await resetSettings();
    confirmingReset = false;
    await loadSettings();
  }
</script>

<main>
  <h1>Unduh PDF Massal untuk Coretax</h1>

  <section class="status">
    {#if !checked}
      <p class="muted">Memeriksa halaman…</p>
    {:else if report && report.lists.length > 0}
      <p><span class="ok">●</span> {report.lists.length} Document List terdeteksi di halaman ini</p>
      <ol>
        {#each report.lists as list (list.key)}
          <li><code>{list.key}</code> <span class="muted">· {list.rows} baris di halaman ini</span></li>
        {/each}
      </ol>
      {#if report.batch}
        <p class="batch">
          ⏳ Batch berjalan di <code>{report.batch.key}</code>
          {#if report.batch.phase === 'access-needed'}
            <span class="muted">· menunggu akses folder</span>
          {:else if report.batch.phase === 'running'}
            <span class="muted">· {report.batch.processed} dari {report.batch.total} baris</span>
          {/if}
        </p>
      {:else}
        <p class="muted">Tidak ada Batch berjalan di tab ini.</p>
        {#each report.lists.filter((l) => l.resumable) as list (list.key)}
          <p class="batch">
            Batch sebelumnya bisa dilanjutkan ({list.resumable?.processed} dari {list.resumable?.total})
            {#if report.lists.length > 1}<span class="muted">· <code>{list.key}</code></span>{/if}
            <br /><span class="muted">Klik tombol "Unduh semua PDF" di daftar itu, lalu "Lanjutkan Batch sebelumnya".</span>
          </p>
        {/each}
      {/if}
    {:else}
      <p><b>Tidak ada Document List di halaman ini.</b></p>
      <p class="muted">Buka halaman daftar Coretax yang barisnya punya tombol PDF.</p>
      {#if report?.unrecognisedPdfHints}
        <p class="muted">
          Halaman ini tampak punya tombol PDF tetapi tidak terdeteksi; Coretax mungkin berubah:
          <a href={ISSUES_URL} target="_blank" rel="noreferrer">laporkan di GitHub</a>.
        </p>
      {/if}
    {/if}
  </section>

  <section class="folder">
    {#if access}
      <p>
        Folder: <b>{folderSummary(access)}</b>
        <button type="button" class="link" onclick={openFolderPage}>
          {access.state === 'none' ? 'Pilih folder' : access.state === 'granted' ? 'Ganti folder' : 'Izinkan akses folder'}
        </button>
      </p>
    {/if}
  </section>

  {#if checked}
    {#if selected}
      <section class="settings" aria-label="Nama file">
        {#if report && report.lists.length > 1}
          <label class="field">
            <span>Document List</span>
            <select value={selectedKey} onchange={(e) => selectList(e.currentTarget.value)}>
              {#each report.lists as list, i (list.key)}
                <option value={list.key}>Document List {i + 1}</option>
              {/each}
            </select>
          </label>
        {:else}
          <p class="muted">Pengaturan untuk Document List di halaman ini</p>
        {/if}

        <fieldset class="field">
          <legend>Nama file</legend>
          <label>
            <input type="radio" name="mode" checked={naming.mode === 'asli'} onchange={() => setNaming({ mode: 'asli' })} />
            Asli (dari Coretax)
          </label>
          <label>
            <input type="radio" name="mode" checked={naming.mode === 'kolom'} onchange={() => setNaming({ mode: 'kolom' })} />
            Per kolom
          </label>
        </fieldset>

        {#if naming.mode === 'kolom'}
          <fieldset class="field">
            <legend>Kolom (centang, atur urutan)</legend>
            <div class="cols">
              {#each columnChoices as column (column)}
                {@const index = naming.columns.indexOf(column)}
                <div>
                  <label>
                    <input type="checkbox" checked={index >= 0} onchange={() => toggleColumn(column)} />
                    {column}
                    {#if index >= 0 && !selected.headers.includes(column)}<span class="warn">(tidak ada di daftar ini)</span>{/if}
                  </label>
                  {#if index >= 0}
                    <button type="button" aria-label={`Naikkan ${column}`} disabled={index === 0} onclick={() => moveColumn(index, -1)}>▲</button>
                    <button
                      type="button"
                      aria-label={`Turunkan ${column}`}
                      disabled={index === naming.columns.length - 1}
                      onclick={() => moveColumn(index, 1)}>▼</button
                    >
                  {/if}
                </div>
              {/each}
            </div>
          </fieldset>
          <label class="field">
            <span>Pemisah</span>
            <select value={naming.separator} onchange={(e) => setNaming({ separator: e.currentTarget.value })}>
              {#each SEPARATORS as separator (separator)}
                <option value={separator}>{separator === ' ' ? 'spasi' : separator}</option>
              {/each}
            </select>
          </label>
        {/if}

        {#if preview}
          <div class="field">
            <span>Pratinjau (baris pertama)</span>
            <div class="preview" data-testid="preview">{preview}</div>
          </div>
        {/if}
      </section>
    {/if}

    <section class="settings" aria-label="Folder">
      <label class="field">
        <span>Subfolder per Batch</span>
        <input type="text" bind:value={subfolderFormat} oninput={() => saveSubfolderFormat(subfolderFormat)} />
      </label>
      <p class="muted">Bisa memakai {'{judul halaman}'}, {'{tanggal}'} dan {'{jam}'}.</p>
      <label class="field">
        <span>Folder induk di Downloads</span>
        <input type="text" bind:value={fallbackParent} oninput={() => saveFallbackParent(fallbackParent)} />
      </label>
      <p class="muted">Dipakai bila folder tidak bisa dipilih: PDF disimpan ke Downloads/{fallbackParent || 'Coretax'}/…</p>
    </section>

    <section class="reset">
      {#if confirmingReset}
        <p>Semua setelan nama dan folder serta catatan Batch dihapus. Folder yang dipilih tetap.</p>
        <button type="button" class="danger" onclick={reset}>Ya, kembalikan</button>
        <button type="button" onclick={() => (confirmingReset = false)}>Batal</button>
      {:else}
        <button type="button" class="link" onclick={() => (confirmingReset = true)}>Kembalikan semua setelan ke bawaan</button>
      {/if}
    </section>
  {/if}

  <footer>
    Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal
    Pajak.
  </footer>
</main>

<style>
  main {
    width: 330px;
    font: 14px/1.4 system-ui, sans-serif;
  }
  h1 {
    font-size: 15px;
  }
  ol {
    margin: 4px 0;
    padding-left: 18px;
  }
  .ok {
    color: #2e7d5b;
  }
  .warn {
    color: #a15c00;
    font-size: 11px;
  }
  .muted {
    color: #6b7487;
    font-size: 12px;
  }
  .settings {
    border-top: 1px solid #eef1f6;
    padding-top: 4px;
  }
  .field {
    display: block;
    margin: 8px 0;
    border: none;
    padding: 0;
  }
  .field > span,
  .field > legend {
    display: block;
    font-size: 11px;
    font-weight: 600;
    color: #4a5368;
    margin-bottom: 3px;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    padding: 0;
  }
  .field input[type='text'],
  .field select {
    width: 100%;
    box-sizing: border-box;
    padding: 5px 7px;
    border: 1px solid #cfd5e1;
    border-radius: 5px;
    font: inherit;
  }
  fieldset.field > label {
    margin-right: 12px;
    font-size: 13px;
  }
  .cols {
    border: 1px solid #e3e7ef;
    border-radius: 6px;
    max-height: 150px;
    overflow: auto;
  }
  .cols div {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px 6px;
    font-size: 12px;
  }
  .cols label {
    flex: 1;
  }
  .cols button {
    border: none;
    background: none;
    padding: 0 3px;
    color: #4a5368;
    cursor: pointer;
  }
  .cols button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .preview {
    background: #f6f8fb;
    border-radius: 5px;
    padding: 6px;
    font-family: ui-monospace, monospace;
    font-size: 11px;
    word-break: break-all;
  }
  .reset {
    border-top: 1px solid #eef1f6;
    padding: 6px 0;
    font-size: 12px;
  }
  .reset button:not(.link) {
    font: inherit;
    padding: 3px 10px;
    border-radius: 5px;
    border: 1px solid #cfd5e1;
    background: #fff;
    cursor: pointer;
  }
  .reset .danger {
    background: #b3261e;
    border-color: #b3261e;
    color: #fff;
  }
  .link {
    border: none;
    background: none;
    padding: 0;
    color: #1f5bd6;
    text-decoration: underline;
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  footer {
    color: #666;
    font-size: 12px;
    border-top: 1px solid #eef1f6;
    padding-top: 6px;
  }
</style>
