import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Hosted File UI kit is not on npm; use the local shim.
      '@instinct/files': path.resolve(__dirname, 'src/instinct-files.tsx'),
    },
  },
});
