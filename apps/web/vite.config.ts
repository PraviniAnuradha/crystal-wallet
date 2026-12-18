/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves the demo from /crystal-wallet/; locally it is served from /.
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: { port: 5173 },
  build: {
    sourcemap: true,
    // The bundled ML model (~126 kB) is intentional: categorisation previews run offline.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')
            ? 'firebase'
            : undefined,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    testTimeout: 15_000,
  },
});
