import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

// Tests de bout en bout : nécessitent la base et Redis (docker compose up -d) et les données de démonstration.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.e2e.test.ts'],
    testTimeout: 20_000,
    fileParallelism: false,
    hookTimeout: 30_000,
    // Le mode test de connexion (DEV_LOGIN_ANY) est toujours coupé : les tests vérifient la vraie sécurité.
    env: { DEV_LOGIN_ANY: 'false' },
  },
});
