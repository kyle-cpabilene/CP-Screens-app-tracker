import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist/renderer'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        operator: resolve(import.meta.dirname, 'src/renderer/operator.html'),
        output: resolve(import.meta.dirname, 'src/renderer/output.html'),
        midi: resolve(import.meta.dirname, 'src/renderer/midi.html'),
      },
    },
  },
  test: { root: import.meta.dirname, include: ['src/**/*.test.ts'] },
} as any);
