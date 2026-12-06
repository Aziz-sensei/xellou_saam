import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

// SWC : nécessaire pour émettre les métadonnées de décorateurs dont dépend l'injection NestJS.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/**/*.e2e.test.ts'],
  },
});
