import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'srs',
    include: ['test/**/*.test.ts'],
  },
});
