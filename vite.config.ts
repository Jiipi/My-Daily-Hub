import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: ['babel-plugin-react-compiler']
      }
    }),
    tailwindcss()
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src/client')
    }
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        classic: path.resolve(__dirname, 'classic.html')
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('react-dom') ||
            id.includes('react-router') ||
            id.includes('scheduler')
          ) {
            return 'vendor-react';
          }
          if (id.includes('@base-ui')) {
            return 'vendor-base-ui';
          }
          if (id.includes('@dnd-kit')) {
            return 'vendor-dnd';
          }
          if (id.includes('motion') || id.includes('@number-flow')) {
            return 'vendor-motion';
          }
          if (
            id.includes('@tanstack') ||
            id.includes('cmdk') ||
            id.includes('sonner') ||
            id.includes('valibot')
          ) {
            return 'vendor-state-ui';
          }
          if (id.includes('lucide-react')) {
            return 'vendor-icons';
          }
          return undefined;
        }
      }
    }
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: false
      },
      '/config.js': {
        target: 'http://127.0.0.1:3100',
        changeOrigin: false
      }
    }
  },
  optimizeDeps: {
    exclude: ['@imgly/background-removal', 'onnxruntime-web']
  }
});
