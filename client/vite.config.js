import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API dev server listens on PORT (default 8088); set API_URL to proxy to another Grove instance.
const api = process.env.API_URL || `http://localhost:${process.env.PORT || 8088}`;

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': api, '/healthz': api } },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 700 },
});
