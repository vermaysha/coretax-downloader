// PROTOTYPE, throwaway. Injects the catcher, shows a test panel, and drives sequential
// clicks on PDF buttons (rule: a <button> in a tbody row containing .pi-file-pdf).
export default defineContentScript({
  matches: ['https://coretaxdjp.pajak.go.id/*'],
  runAt: 'document_start',
  async main() {
    const TAG = 'ctd-proto';
    const log: string[] = [];
    let ready = false;
    let docWaiter: ((d: any) => void) | null = null;
    let held: string[] = [];

    window.addEventListener('message', (e) => {
      const d = e.data;
      if (e.source !== window || d?.tag !== TAG || d.from !== 'page') return;
      if (d.kind === 'ready') { ready = true; write('catcher siap di main world'); }
      if (d.kind === 'held') held.push(d.via);
      if (d.kind === 'list') write(`  list response: TotalRecords=${d.total}`);
      if (d.kind === 'doc' && docWaiter) { const w = docWaiter; docWaiter = null; w(d); }
    });
    await injectScript('/catcher.js', { keepInDom: true });

    const arm = (on: boolean) => window.postMessage({ tag: TAG, from: 'ext', kind: 'arm', on }, location.origin);
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const clean = (n: string) => n.replace(/[\/\\:*?"<>|%\x00-\x1f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '');
    const pdfButtons = () =>
      [...document.querySelectorAll('table tbody tr')].map((tr) => [...tr.querySelectorAll('button')].find((b) => b.querySelector('.pi-file-pdf')) || null);
    const pageNo = () => document.querySelector('.p-paginator-page.p-highlight')?.textContent?.trim() || '?';
    const loading = () => !!document.querySelector('.p-datatable-loading-overlay, .p-datatable-loading-icon');

    async function settle(maxMs = 20000) {
      const t0 = Date.now();
      let last = Date.now();
      const table = document.querySelector('table');
      const mo = new MutationObserver(() => { last = Date.now(); });
      if (table) mo.observe(table, { childList: true, subtree: true });
      while (Date.now() - t0 < maxMs) {
        if (!loading() && Date.now() - last > 700) break;
        await sleep(100);
      }
      mo.disconnect();
      return Date.now() - t0;
    }
    const waitDoc = (ms: number) => new Promise<any>((res) => {
      const t = setTimeout(() => { docWaiter = null; res(null); }, ms);
      docWaiter = (d) => { clearTimeout(t); res(d); };
    });

    function write(s: string) {
      const line = `${new Date().toLocaleTimeString('id-ID')} ${s}`;
      log.push(line);
      console.log('[CTD-PROTO]', s);
      const el = document.getElementById('ctd-proto-log');
      if (el) { el.textContent = log.slice(-200).join('\n'); el.scrollTop = el.scrollHeight; }
    }

    let running = false;
    async function run(n: number) {
      if (running) return write('masih berjalan; tunggu sampai selesai');
      if (!ready) return write('catcher belum siap; muat ulang halaman');
      running = true;
      try { await runInner(n); } finally { running = false; }
    }
    async function runInner(n: number) {
      const route = (document.getElementById('ctd-proto-route') as HTMLSelectElement).value;
      const folder = clean((document.getElementById('ctd-proto-folder') as HTMLInputElement).value || 'Coretax-PROTOTYPE');
      const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '.');
      const dir = `${folder}/${stamp}`;
      await browser.runtime.sendMessage({ type: 'pageDownloads' }); // reset counter
      const dirNote = route.startsWith('fsa') ? `${folder} - ${stamp} di folder pilihan` : `Downloads/${dir}`;
      write(`== mulai: ${n} baris, rute=${route}, folder=${dirNote}, halaman=${pageNo()}`);
      let saved = 0, failed = 0, nodoc = 0;
      arm(true);
      try {
        for (let i = 0; i < n; i++) {
          await settle();
          const btn = pdfButtons()[i];
          if (!btn) { write(`#${i + 1} tidak ada baris/tombol PDF, berhenti`); break; }
          if (btn.disabled) { write(`#${i + 1} tombol PDF nonaktif (tanpa dokumen)`); nodoc++; continue; }
          if (!btn.querySelector('.pi-file-pdf')) { write(`#${i + 1} recheck gagal, tidak diklik`); continue; }
          held = [];
          const before = pageNo();
          const t0 = performance.now();
          btn.click();
          const d = await waitDoc(30000);
          const tResp = Math.round(performance.now() - t0);
          if (!d) { write(`#${i + 1} GAGAL: tidak ada balasan dalam 30 dtk`); failed++; continue; }
          if (!d.ok) { write(`#${i + 1} GAGAL: IsSuccessful=false pesan=${d.message}`); failed++; continue; }
          const r: any = await browser.runtime.sendMessage({ type: 'save', route, filename: `${dir}/${clean(d.fileName || `dokumen-${i + 1}.pdf`)}`, base64: d.content });
          const settleMs = await settle();
          write(`#${i + 1} balasan ${tResp} ms, ${Math.round(d.content.length / 1024)} KB b64 · simpan: ${r?.ok ? 'OK' : 'GAGAL'} ${r?.state ?? ''} ${r?.error ?? ''} total ${r?.ms ?? ''} ms ${r?.name ? `→ ${r.folder}/…/${r.name}` : `(url ${r?.tMint ?? ''}, mulai ${r?.tStart ?? ''})`} · ditahan: ${held.join(',') || 'TIDAK ADA'} · halaman ${before}→${pageNo()} · settle ${settleMs} ms`);
          if (r?.ok) saved++; else failed++;
        }
      } finally { arm(false); }
      await sleep(1500);
      const pd: any[] = await browser.runtime.sendMessage({ type: 'pageDownloads' });
      write(`== selesai: ${saved} tersimpan, ${failed} gagal, ${nodoc} tanpa dokumen · unduhan bukan-extension selama tes: ${pd.length}${pd.length ? ' ' + JSON.stringify(pd) : ''}`);
    }

    const mount = () => {
      if (document.getElementById('ctd-proto')) return;
      const box = document.createElement('div');
      box.id = 'ctd-proto';
      box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;width:440px;background:#111;color:#eee;font:11px/1.35 ui-monospace,monospace;padding:8px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.4)';
      box.innerHTML = `<div style="font-weight:700;color:#f6c445;margin-bottom:4px">PROTOTYPE save chain (hanya klik tombol PDF)</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px">
          <select id="ctd-proto-route"><option value="fsa-sw">folder pilihan (SW)</option><option value="fsa-offscreen">folder pilihan (offscreen)</option><option value="offscreen">downloads: offscreen blob</option><option value="data">downloads: data URL</option></select>
          <input id="ctd-proto-folder" value="Coretax-PROTOTYPE" style="width:130px">
          <input id="ctd-proto-n" type="number" value="10" min="1" max="50" style="width:44px">
          <button id="ctd-proto-one">Uji 1 baris</button><button id="ctd-proto-many">Uji N baris</button><button id="ctd-proto-page">Buka halaman folder (tab)</button><button id="ctd-proto-hide">_</button>
        </div>
        <pre id="ctd-proto-log" style="margin:0;max-height:220px;overflow:auto;white-space:pre-wrap"></pre>`;
      document.body.appendChild(box);
      document.getElementById('ctd-proto-one')!.onclick = () => run(1);
      document.getElementById('ctd-proto-many')!.onclick = () => run(+(document.getElementById('ctd-proto-n') as HTMLInputElement).value || 10);
      document.getElementById('ctd-proto-page')!.onclick = () => browser.runtime.sendMessage({ type: 'openPage' });
      document.getElementById('ctd-proto-hide')!.onclick = () => { const l = document.getElementById('ctd-proto-log')!; l.style.display = l.style.display === 'none' ? '' : 'none'; };
      write(`panel siap${ready ? '' : ' (menunggu catcher)'}`);
    };
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  },
});
