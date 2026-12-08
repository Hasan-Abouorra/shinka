import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'lenses',
    include: ['test/**/*.test.ts'],
  },
});
