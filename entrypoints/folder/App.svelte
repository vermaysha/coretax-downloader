<!-- Folder page, opened as a tab to pick and grant the save folder (spec §7).
     Granting here (not in the popup) lets Chrome offer "Allow on every visit". -->
<script lang="ts">
  import { FALLBACK_PERMISSIONS } from '@/utils/downloadsPort';
  import { loadFolder, saveFolder } from '@/utils/folderStore';
  import { detectSaveRoute, type SaveRoute } from '@/utils/saveRoute';

  interface PermissionedHandle {
    queryPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
    requestPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
  }
  type Picker = (options: { mode: 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;

  let folder = $state<FileSystemDirectoryHandle | null>(null);
  let permission = $state<PermissionState | null>(null);
  let message = $state('');
  let busy = false;

  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
  // Fallback route (spec §7): no picker, so ask for the optional Downloads
  // permissions here; the card cannot (content scripts have no permissions API).
  let route = $state<SaveRoute | null>(null);
  let downloadsAllowed = $state<boolean | null>(null);
  const fallbackPermissions = { permissions: [...FALLBACK_PERMISSIONS.permissions] };

  async function allowDownloads() {
    if (busy) return;
    busy = true;
    message = '';
    try {
      // Called straight from the click, so Chrome sees the user gesture.
      downloadsAllowed = await browser.permissions.request(fallbackPermissions);
      if (!downloadsAllowed) message = 'Izin tidak diberikan. Batch tidak bisa menyimpan tanpa izin ini.';
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
  }

  void detectSaveRoute().then(async (r) => {
    if (r === 'downloads') downloadsAllowed = await browser.permissions.contains(fallbackPermissions);
    route = r;
  });

  async function refresh() {
    folder = await loadFolder();
    permission = folder ? await (folder as unknown as PermissionedHandle).queryPermission({ mode: 'readwrite' }) : null;
  }

  async function pick() {
    if (busy || !picker) return; // repeat clicks while the picker is open are ignored
    busy = true;
    message = '';
    try {
      const handle = await picker({ mode: 'readwrite', id: 'ctd-folder' });
      await saveFolder(handle);
      await refresh();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        message = 'Folder ini tidak bisa dipakai. Pilih subfolder, misalnya Documents/Coretax.';
      }
    } finally {
      busy = false;
    }
  }

  async function grant() {
    if (!folder || busy) return;
    busy = true;
    try {
      permission = await (folder as unknown as PermissionedHandle).requestPermission({ mode: 'readwrite' });
    } finally {
      busy = false;
    }
  }

  void refresh();
</script>

<main>
  <h1>Folder penyimpanan</h1>
  <p class="muted">PDF dari setiap Batch disimpan di subfolder baru di dalam folder ini.</p>

  {#if route === 'downloads'}
    <p><b>Browser ini tidak mendukung pilih folder.</b></p>
    <p>PDF akan disimpan lewat Downloads, di folder <b>Downloads/Coretax</b>, satu subfolder per Batch.</p>
    {#if downloadsAllowed}
      <p class="ok">Izin Downloads sudah diberikan. Anda bisa menutup tab ini dan kembali ke Coretax.</p>
    {:else if downloadsAllowed === false}
      <div class="actions">
        <button type="button" class="primary" onclick={allowDownloads}>Izinkan menyimpan lewat Downloads</button>
      </div>
    {/if}
  {:else if route === 'folder'}
    <p>
      Folder: <b>{folder ? folder.name || '(tanpa nama)' : 'belum dipilih'}</b>
      {#if folder}
        · {permission === 'granted' ? 'akses diizinkan' : 'akses belum diizinkan'}
      {/if}
    </p>
    <div class="actions">
      <button type="button" class="primary" onclick={pick}>{folder ? 'Ganti folder' : 'Pilih folder'}</button>
      {#if folder && permission !== 'granted'}
        <button type="button" onclick={grant}>Izinkan akses folder</button>
      {/if}
    </div>
    <p class="muted">
      Folder utama seperti Home, Desktop, Documents, atau Downloads tidak bisa dipilih langsung. Pilih
      subfolder, misalnya Documents/Coretax.
    </p>
    {#if folder && permission === 'granted'}
      <p class="ok">Siap. Anda bisa menutup tab ini dan kembali ke Coretax.</p>
    {/if}
  {/if}
  {#if message}<p class="fail">{message}</p>{/if}
</main>

<style>
  main {
    max-width: 560px;
    margin: 32px auto;
    font: 15px/1.5 system-ui, sans-serif;
    color: #1f2a5a;
  }
  .muted {
    color: #6b7487;
    font-size: 13px;
  }
  .ok {
    color: #2e7d5b;
  }
  .fail {
    color: #b3261e;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  button {
    border-radius: 6px;
    padding: 6px 14px;
    font: inherit;
    cursor: pointer;
    background: #fff;
    border: 1px solid #cfd5e1;
  }
  .primary {
    background: #1f2a5a;
    border-color: #1f2a5a;
    color: #fff;
  }
</style>
