// PROTOTYPE, throwaway. Picks the folder and (re)grants permission from a user click.
const out = document.getElementById('out')!;
const say = (s: string) => { out.textContent = `${new Date().toLocaleTimeString('id-ID')} ${s}\n` + out.textContent; };

async function status() {
  const h = await loadDir();
  if (!h) return say('belum ada folder');
  say(`folder: ${h.name} · izin: ${await (h as any).queryPermission({ mode: 'readwrite' })}`);
}
document.getElementById('pick')!.onclick = async () => {
  try {
    const h = await (window as any).showDirectoryPicker({ mode: 'readwrite', id: 'ctd-proto' });
    await saveDir(h);
    say(`dipilih: ${h.name}`);
    await status();
  } catch (e: any) { say(`pilih gagal: ${e?.name} ${e?.message}`); }
};
document.getElementById('grant')!.onclick = async () => {
  try {
    const h = await loadDir();
    if (!h) return say('belum ada folder');
    say(`requestPermission → ${await (h as any).requestPermission({ mode: 'readwrite' })}`);
  } catch (e: any) { say(`izin gagal: ${e?.name} ${e?.message}`); }
};
document.getElementById('check')!.onclick = () => status().catch((e) => say(String(e)));
status().catch((e) => say(String(e)));
