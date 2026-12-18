// Lint-Regeln für den TypeScript-Teil (Konzept: Lint, Typprüfung und Tests bei jedem Pull Request).
// Lauf: pnpm lint. Architekturregeln prüft dependency-cruiser (ADR 0010), Typen prüft tsc.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: ['**/node_modules/', '**/dist/', '**/.expo/', '**/coverage/', 'apps/api/', 'apps/app/expo-env.d.ts', 'apps/app/public/@powersync/', 'e2e/out/'],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // Ergänzt verbatimModuleSyntax: Typen werden als Typen importiert.
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
    },
  },
  {
    files: ['apps/app/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest']],
  },
  {
    // Werkzeuge und Konfiguration laufen in Node und dürfen auf die Konsole schreiben.
    files: ['**/*.{cjs,mjs}', 'contracts/src/export.ts', 'tools/**'],
    languageOptions: { globals: globals.node },
    rules: { 'no-console': 'off' },
  },
  {
    // Metro lädt seine Konfiguration als CommonJS.
    files: ['**/*.cjs'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
