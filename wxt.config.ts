import { defineConfig } from 'wxt';
import { CORETAX_MATCH } from './utils/coretax';

export default defineConfig({
  modules: ['@wxt-dev/module-svelte'],
  // Svelte styles are injected by JS (into the shadow root), so WXT adds no
  // content.css and no extra web_accessible_resources entry (spec §12).
  svelte: { vite: { compilerOptions: { css: 'injected' } } },
  manifest: ({ mode }) => {
    // Playwright cannot answer permissions.request, so the e2e build makes the
    // fallback permissions required. Every other build follows spec §12.
    const e2e = mode === 'e2e';
    return {
      name: 'Unduh PDF Massal untuk Coretax',
      description:
        'Unduh semua PDF dari daftar dokumen Coretax sekaligus. Tidak berafiliasi dengan Direktorat Jenderal Pajak.',
      minimum_chrome_version: '122',
      host_permissions: [CORETAX_MATCH],
      permissions: ['storage', ...(e2e ? ['downloads', 'offscreen'] : [])],
      // An empty array would be emitted literally, so spread the key in only when used.
      ...(e2e ? {} : { optional_permissions: ['downloads', 'offscreen'] }),
      web_accessible_resources: [{ resources: ['catcher.js'], matches: [CORETAX_MATCH] }],
    };
  },
  // Store build is unminified (spec §14); every build stays the same shape.
  vite: () => ({ build: { minify: false } }),
});
