<script lang="ts">
  // The Batch card, bottom-right (spec §11, variant A): access states,
  // progress, and the end report. Renders a BatchView; holds no Batch logic.
  import type { Readable } from 'svelte/store';
  import type { BatchView } from '@/utils/batchState';
  import type { SaveRoute } from '@/utils/saveRoute';

  interface Props {
    view: Readable<BatchView>;
    /** Page heading, shown in the card title. */
    title: string;
    onStop: () => void;
    onClose: () => void;
    onOpenFolderPage: () => void;
    /** Save route of this Batch; the fallback has a "Buka folder" button. */
    route: Readable<SaveRoute>;
    /** "Sudah dimatikan, mulai" on the one-time Downloads warning. */
    onConfirmDownloadsWarning: () => void;
    /** "Buka folder": shows the last download in the file manager. */
    onShowFolder: () => void;
    /** "Lanjutkan" after five failures in a row. */
    onContinue: () => void;
    /** "Coba lagi yang gagal". */
    onRetry: () => void;
    /** "Salin info untuk laporan"; resolves false when the clipboard refused. */
    onCopyReport: () => Promise<boolean>;
  }

  let {
    view,
    title,
    onStop,
    onClose,
    onOpenFolderPage,
    route,
    onConfirmDownloadsWarning,
    onShowFolder,
    onContinue,
    onRetry,
    onCopyReport,
  }: Props = $props();

  let copied = $state<'' | 'ok' | 'failed'>('');
  async function copyReport() {
    copied = (await onCopyReport()) ? 'ok' : 'failed';
  }

  const scopeLabel = (scope: BatchView['scope']) => (scope === 'all' ? 'semua hasil filter' : 'halaman ini');
  const percent = (v: BatchView) => (v.total ? Math.round((v.processed / v.total) * 100) : 0);
  const where = (v: BatchView) => (v.subfolder ? `${v.folder}/${v.subfolder}` : v.folder);
</script>

<section
  class="card"
  class:done={$view.phase === 'finished'}
  class:stopped={$view.phase === 'stopped'}
  role="status"
  aria-label="Batch unduh PDF"
>
  <header>
    <b>Unduh PDF · {title}</b>
    <span class="muted">{scopeLabel($view.scope)}</span>
  </header>

  {#if $view.phase === 'checking'}
    <p class="muted">Memeriksa akses folder…</p>
  {:else if $view.phase === 'access-needed' && $view.accessState === 'downloads-warning'}
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="ctd-warning-title">
      <p id="ctd-warning-title">
        <b>Matikan "Tanyakan lokasi penyimpanan setiap file sebelum mendownload"</b>
      </p>
      <p>
        PDF disimpan lewat Downloads ke <b>{$view.folder}</b>. Jika pengaturan browser itu menyala, browser
        akan bertanya untuk setiap PDF. Extension tidak bisa membaca pengaturan ini.
      </p>
      <p class="muted">Buka Pengaturan browser → Download, lalu matikan pilihan tersebut.</p>
      <div class="actions">
        <button type="button" class="primary" onclick={onConfirmDownloadsWarning}>Sudah dimatikan, mulai</button>
        <button type="button" class="ghost" onclick={onStop}>Batal</button>
      </div>
    </div>
  {:else if $view.phase === 'access-needed' && $view.accessState === 'downloads-permission'}
    <p><b>{$view.accessTitle}</b></p>
    <p class="muted">Izinkan di halaman folder. Batch dimulai setelah izin diberikan.</p>
    <div class="actions">
      <button type="button" class="primary" onclick={onOpenFolderPage}>Buka halaman folder</button>
      <button type="button" class="ghost" onclick={onStop}>Batal</button>
    </div>
  {:else if $view.phase === 'access-needed'}
    <p><b>{$view.accessTitle}</b></p>
    <p class="muted">
      Pilih atau izinkan folder penyimpanan di halaman folder. Batch dimulai setelah akses tersedia.
    </p>
    <div class="actions">
      <button type="button" class="primary" onclick={onOpenFolderPage}>Buka halaman folder</button>
      <button type="button" class="ghost" onclick={onStop}>Batal</button>
    </div>
  {:else if $view.phase === 'paused'}
    <p class="fail"><b>{$view.pauseMessage}</b></p>
    <p class="muted">Batch dijeda. Lanjutkan jika Coretax sudah normal, atau hentikan.</p>
    <p class="counts">
      <span class="ok">✓ {$view.counts.saved} tersimpan</span> ·
      <span class="fail">✗ {$view.counts.failed} gagal</span>
    </p>
    <div class="actions">
      <button type="button" class="primary" onclick={onContinue}>Lanjutkan</button>
      <button type="button" class="danger" onclick={onStop}>Hentikan</button>
    </div>
  {:else if $view.phase === 'running'}
    {#if $view.retrying}
      <div class="row"><b>Coba lagi {$view.retrying} dokumen yang gagal</b><span class="muted">halaman {$view.page}</span></div>
    {:else}
      <div class="row">
        <b>{$view.processed} dari {$view.total} baris</b>
        <span class="muted">halaman {$view.page}</span>
      </div>
      <div class="bar"><div style:width="{percent($view)}%"></div></div>
    {/if}
    {#if $view.current}<p class="muted">Sedang: {$view.current}</p>{/if}
    <p class="counts">
      <span class="ok">✓ {$view.counts.saved} tersimpan</span> ·
      <span class="fail">✗ {$view.counts.failed} gagal</span> ·
      <span class="muted">– {$view.counts.noDocument} tanpa dokumen · {$view.counts.duplicate} duplikat</span>
    </p>
    <p class="muted">Jangan ubah filter atau halaman selama Batch berjalan.</p>
    <div class="actions"><button type="button" class="danger" onclick={onStop}>Hentikan</button></div>
  {:else if $view.phase === 'finished' || $view.phase === 'stopped'}
    {#if $view.phase === 'stopped'}
      <p class="fail"><b>Batch dihentikan.</b> {$view.stopReason}</p>
      {#if $view.report}
        <p class="muted">Laporkan di GitHub agar extension bisa diperbarui. Info yang disalin hanya berisi nama field, bukan isinya.</p>
        <div class="actions">
          <button type="button" class="primary" onclick={copyReport}>Salin info untuk laporan</button>
          {#if copied === 'ok'}<span class="ok" role="status">Disalin</span>{/if}
          {#if copied === 'failed'}<span class="fail" role="status">Gagal menyalin</span>{/if}
        </div>
      {/if}
    {:else}
      <p class="ok"><b>Batch selesai.</b></p>
    {/if}
    <p>
      {$view.counts.saved} PDF tersimpan{#if $view.folder}{' di '}<b>{where($view)}</b>{/if}<br />
      <span class="muted">
        {$view.processed} dari {$view.total} baris diproses · {$view.counts.noDocument} tanpa dokumen ·
        {$view.counts.duplicate} duplikat dilewati
      </span>
    </p>
    {#if $view.warning}
      <p class="warn" role="note">⚠ {$view.warning}</p>
    {/if}
    {#if $view.failures.length}
      <p class="fail"><b>{$view.failures.length} gagal:</b></p>
      <ul>
        {#each $view.failures as f (`${f.page}-${f.row}-${f.document}`)}
          <li>{#if $view.scope === 'all'}Halaman {f.page} · baris{:else}Baris{/if} {f.row} · dokumen {f.document}<br /><span class="muted">{f.reason}</span></li>
        {/each}
      </ul>
    {/if}
    {#if $view.nameFallbacks.length}
      <p class="warn"><b>{$view.nameFallbacks.length} file memakai nama asli</b> karena kolom nama tidak terbaca:</p>
      <ul>
        {#each $view.nameFallbacks as f (`${f.page}-${f.row}-${f.document}`)}
          <li>{#if $view.scope === 'all'}Halaman {f.page} · baris{:else}Baris{/if} {f.row} · dokumen {f.document}<br /><span class="muted">{f.reason}</span></li>
        {/each}
      </ul>
    {/if}
    <div class="actions">
      {#if $view.failures.length}
        <button type="button" class="primary" onclick={onRetry}>Coba lagi yang gagal</button>
      {/if}
      {#if $route === 'downloads' && $view.counts.saved > 0}
        <button type="button" class="primary" onclick={onShowFolder}>Buka folder</button>
      {/if}
      <button type="button" class="ghost" onclick={onClose}>Tutup</button>
    </div>
  {/if}
</section>

<style>
  .card {
    position: fixed;
    right: 18px;
    bottom: 80px;
    width: 340px;
    max-height: 70vh;
    overflow: auto;
    background: #fff;
    border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22);
    padding: 14px;
    z-index: 2147483000;
    border-top: 4px solid #1f2a5a;
    font: 13px/1.4 system-ui, sans-serif;
    color: #1f2a5a;
    text-align: left;
  }
  .card.done {
    border-top-color: #2e7d5b;
  }
  .card.stopped {
    border-top-color: #b3261e;
  }
  header,
  .row {
    display: flex;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  p {
    margin: 4px 0;
  }
  ul {
    margin: 4px 0;
    padding-left: 18px;
    font-size: 12px;
  }
  .muted {
    color: #6b7487;
    font-size: 12px;
  }
  .ok {
    color: #2e7d5b;
  }
  .fail {
    color: #b3261e;
  }
  .warn {
    color: #a15c00;
  }
  .counts {
    font-size: 12px;
  }
  .bar {
    height: 6px;
    background: #eef1f6;
    border-radius: 3px;
    overflow: hidden;
  }
  .bar > div {
    height: 100%;
    background: #1f2a5a;
  }
  .actions {
    display: flex;
    gap: 6px;
    margin-top: 8px;
  }
  button {
    border-radius: 6px;
    padding: 5px 12px;
    font: inherit;
    cursor: pointer;
  }
  .modal {
    border: 1px solid #cfd5e1;
    border-radius: 8px;
    padding: 10px;
    background: #fffbea;
  }
  .primary {
    background: #1f2a5a;
    border: 1px solid #1f2a5a;
    color: #fff;
  }
  .ghost {
    background: #fff;
    border: 1px solid #cfd5e1;
    color: #1f2a5a;
  }
  .danger {
    background: #fff;
    border: 1px solid #b3261e;
    color: #b3261e;
  }
</style>
