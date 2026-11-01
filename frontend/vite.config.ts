import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
      '@web': fileURLToPath(new URL('./src/web', import.meta.url)),
      '@mobile': fileURLToPath(new URL('./src/mobile', import.meta.url)),
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'framer-motion', 'lucide-react', 'qrcode.react', 'jsqr', 'clsx', 'socket.io-client'],
  },
  server: {
    port: 5174,
    watch: {
      ignored: [
        '**/*.tsbuildinfo',
        '**/tsconfig.tsbuildinfo',
        '**/dist/**',
        '**/.git/**',
        '**/target/**',
      ],
    },
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:8085',
        changeOrigin: true,
      },
      '/socket.io': {
        target: process.env.VITE_SOCKET_TARGET || 'http://127.0.0.1:18125',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
