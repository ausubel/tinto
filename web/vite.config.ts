import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  // Dev convenience: proxy /api to a local `tinto serve` so VITE_API_BASE
  // stays empty and the production build keeps using same-origin requests.
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
    },
  },
});
