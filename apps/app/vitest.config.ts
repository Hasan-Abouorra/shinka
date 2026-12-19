import { defineConfig } from 'vitest/config';

// Nur Module ohne React Native und Expo; die Ansichten prüfen die Ende-zu-Ende-Tests.
export default defineConfig({
  test: {
    name: 'app',
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
