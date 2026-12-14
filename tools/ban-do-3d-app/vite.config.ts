import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../../ban-do-3d',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
});
