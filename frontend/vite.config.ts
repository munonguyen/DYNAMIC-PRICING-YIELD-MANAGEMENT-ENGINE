import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_');
  const devPort = Number(env.VITE_DEV_PORT || 5174);
  if (!Number.isInteger(devPort) || devPort < 1 || devPort > 65535) {
    throw new Error('VITE_DEV_PORT must be an integer between 1 and 65535');
  }

  return {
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
      port: devPort,
      strictPort: true,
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
          target: env.VITE_API_TARGET || 'http://localhost:8080',
          changeOrigin: true,
        },
        '/socket.io': {
          target: env.VITE_SOCKET_TARGET || 'http://127.0.0.1:18125',
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
