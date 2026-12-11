<script lang="ts">
  import { ISSUES_URL } from '@/utils/coretax';
  import { detectLists } from './detection';

  const report = detectLists();
</script>

<main>
  <h1>Unduh PDF Massal untuk Coretax</h1>

  <section class="status">
    {#await report}
      <p class="muted">Memeriksa halaman…</p>
    {:then found}
      {#if found && found.lists.length > 0}
        <p><span class="ok">●</span> {found.lists.length} Document List terdeteksi di halaman ini</p>
        <ul>
          {#each found.lists as list (list.key)}
            <li><code>{list.key}</code> <span class="muted">· {list.rows} baris di halaman ini</span></li>
          {/each}
        </ul>
      {:else}
        <p><b>Tidak ada Document List di halaman ini.</b></p>
        <p class="muted">Buka halaman daftar Coretax yang barisnya punya tombol PDF.</p>
        {#if found?.unrecognisedPdfHints}
          <p class="muted">
            Halaman ini tampak punya tombol PDF tetapi tidak terdeteksi; Coretax mungkin berubah:
            <a href={ISSUES_URL} target="_blank" rel="noreferrer">laporkan di GitHub</a>.
          </p>
        {/if}
      {/if}
    {/await}
  </section>

  <footer>
    Extension ini tidak dibuat, tidak berafiliasi dengan, dan tidak didukung oleh Direktorat Jenderal
    Pajak.
  </footer>
</main>

<style>
  main {
    width: 320px;
    font: 14px/1.4 system-ui, sans-serif;
  }
  h1 {
    font-size: 15px;
  }
  ul {
    margin: 4px 0;
    padding-left: 18px;
  }
  .ok {
    color: #2e7d5b;
  }
  .muted {
    color: #6b7487;
    font-size: 12px;
  }
  footer {
    color: #666;
    font-size: 12px;
    border-top: 1px solid #eef1f6;
    padding-top: 6px;
  }
</style>
