// PROTOTYPE, throwaway. Answers "Can the extension save a caught Document".
import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'PROTOTYPE Coretax save chain',
    description: 'Throwaway test. Catches a Coretax PDF response and saves it from the extension.',
    permissions: ['downloads', 'offscreen'],
    host_permissions: ['https://coretaxdjp.pajak.go.id/*'],
    web_accessible_resources: [
      { resources: ['catcher.js'], matches: ['https://coretaxdjp.pajak.go.id/*'] },
    ],
  },
});
