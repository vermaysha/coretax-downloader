// Renders the extension's own logo, assets/logo.svg (spec §12: no DJP or
// Coretax logo), into public/icon/<size>.png for the manifest, and the Chrome
// Web Store images into assets/store/. Uses Playwright's Chromium.
// Run: npm run icons (the PNGs are committed; rerun after editing the SVG).
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync(new URL('../assets/logo.svg', import.meta.url), 'utf8');
const NAME = 'Unduh PDF Massal untuk Coretax';
const TAGLINE = 'Simpan semua PDF dari daftar dokumen Coretax ke satu folder, sekali klik.';
const NOTE = 'Tidak berafiliasi dengan DJP.';

const page = (w, h, body) => `<!doctype html><html><head><style>
  html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;align-items:center}
  svg{display:block}
</style></head><body>${body}</body></html>`;

// Manifest icons. Chrome Web Store asks the 128 icon to keep 16 px of
// transparent padding around 96 px of artwork; the small ones use the full box.
const icons = [
  { file: 'public/icon/16.png', size: 16, art: 16 },
  { file: 'public/icon/32.png', size: 32, art: 32 },
  { file: 'public/icon/48.png', size: 48, art: 48 },
  { file: 'public/icon/128.png', size: 128, art: 96 },
];

const tile = (w, h, logo, title, sub) => page(w, h, `
  <div style="width:100%;height:100%;display:flex;align-items:center;gap:${logo * 0.28}px;
    padding:0 ${logo * 0.45}px;box-sizing:border-box;
    background:linear-gradient(135deg,#F3FAF7 0%,#DDF1E8 100%);color:#0A3D2D">
    <div style="flex:none;width:${logo}px;height:${logo}px">${svg.replace(/width="128" height="128"/, `width="${logo}" height="${logo}"`)}</div>
    <div>
      <div style="font-size:${title}px;font-weight:700;line-height:1.15">${NAME}</div>
      ${sub ? `<div style="font-size:${sub}px;margin-top:${sub * 0.6}px;color:#2E5E4E;line-height:1.35">${TAGLINE}</div>
      <div style="font-size:${sub * 0.75}px;margin-top:${sub * 0.6}px;color:#5B7D71">${NOTE}</div>` : ''}
    </div>
  </div>`);

const store = [
  { file: 'assets/store/small-promo-440x280.png', w: 440, h: 280, html: tile(440, 280, 120, 26, 0) },
  { file: 'assets/store/marquee-1400x560.png', w: 1400, h: 560, html: tile(1400, 560, 260, 64, 28) },
];

mkdirSync(new URL('../public/icon/', import.meta.url), { recursive: true });
mkdirSync(new URL('../assets/store/', import.meta.url), { recursive: true });
const browser = await chromium.launch({ channel: 'chromium' });
try {
  for (const { file, size, art } of icons) {
    const p = await browser.newPage({ viewport: { width: size, height: size } });
    const pad = (size - art) / 2;
    await p.setContent(page(size, size, `<div style="padding:${pad}px">${svg.replace(/width="128" height="128"/, `width="${art}" height="${art}"`)}</div>`));
    await p.screenshot({ path: file, omitBackground: true });
    await p.close();
  }
  for (const { file, w, h, html } of store) {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    await p.setContent(html);
    await p.screenshot({ path: file });
    await p.close();
  }
} finally {
  await browser.close();
}
console.log(`Wrote ${[...icons, ...store].map((x) => x.file).join(', ')}`);
