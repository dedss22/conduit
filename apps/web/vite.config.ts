import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@conduit/engine': path.resolve(__dirname, '../../packages/engine/src/index.ts'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
