// Configuration ESLint (format « flat config », ESLint 10).
//
// TypeScript : le Web et `shared` sont compilés avec TypeScript 7 (version native, sans API JavaScript),
// alors que typescript-eslint a besoin de l'API JavaScript de TypeScript (< 6.1). On lui fournit donc
// TypeScript 6 sous le nom « typescript6 » (alias npm, devDependencies) : les appels à « typescript »
// faits pendant le lint (typescript-eslint, ts-api-utils) sont redirigés ici. La vérification des types et le build restent en TypeScript 7.
import Module from 'node:module';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts6 = require.resolve('typescript6');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === 'typescript') return ts6;
  return resolve.call(this, request, parent, ...rest);
};

const { default: js } = await import('@eslint/js');
const { default: tseslint } = await import('typescript-eslint');
const { default: reactHooks } = await import('eslint-plugin-react-hooks');
const { default: globals } = await import('globals');

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/api/src/generated/**',
      'apps/api/storage/**',
      'deploy/**',
      // Maquettes HTML/JS jetables de la refonte, hors application.
      'design/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Variables volontairement ignorées : préfixe « _ ».
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      // Ne voit pas les constantes utilisées dans les décorateurs NestJS (@Body(new ZodPipe(Patch_)),
      // @Param('id', uuid)) ; « no-unused-vars » de typescript-eslint couvre déjà ce besoin.
      'no-useless-assignment': 'off',
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: [
      'apps/api/**/*.ts',
      'packages/shared/**/*.ts',
      '*.{js,mjs,ts}',
      '**/*.config.{js,mjs,ts}',
    ],
    languageOptions: { globals: globals.node },
  },
);
