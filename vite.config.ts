import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        // Keep Host: localhost:3000 so OAuth redirect_uri is not 127.0.0.1:3001.
        changeOrigin: false,
      },
    },
  },
  resolve: {
    alias: {
      // Hosted File UI kit is not on npm; use the local shim.
      '@instinct/files': path.resolve(__dirname, 'src/instinct-files.tsx'),
    },
  },
});
