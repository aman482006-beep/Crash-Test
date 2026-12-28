import { defineConfig } from 'vite';
import playgamaBridge from '@playgama/bridge/vite';

export default defineConfig({
  base: './',
  plugins: [playgamaBridge({ mode: 'local' })],
  build: {
    target: 'es2020',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        // Keep large engine dependencies in independently cacheable browser modules.
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'vendor-three';
          if (id.includes('/node_modules/@dimforge/rapier3d-compat/')) return 'vendor-rapier';
        }
      }
    }
  },
  server: { host: '0.0.0.0' }
});
