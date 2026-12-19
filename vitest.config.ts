import { defineConfig } from 'vitest/config';

// Jedes Paket ist ein eigenes Vitest-Projekt; `pnpm test` führt alle aus.
export default defineConfig({
  test: {
    projects: ['packages/*', 'contracts', 'apps/app'],
  },
});
