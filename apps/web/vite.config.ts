import { defineConfig, defaultClientConditions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // « source » : le Web consomme directement les sources TypeScript de @xellou/shared.
  resolve: { conditions: ['source', ...defaultClientConditions] },
  server: { port: 5173, host: '127.0.0.1', proxy: { '/api': { target: 'http://127.0.0.1:3000', ws: true } } },
});
