import { transform } from 'esbuild';
import { defineProject, type Plugin } from 'vitest/config';

/**
 * Der Compiler von PowerSync nutzt `using`-Deklarationen, die erst Node 24 kennt; das Projekt läuft
 * mit Node 22 (ADR 0009). Für den Test übersetzt esbuild nur diese Dateien auf Node 22. Mit dem
 * Wechsel auf Node 24 entfällt das.
 */
const usingForNode22: Plugin = {
  name: 'powersync-compiler-fuer-node-22',
  async transform(code, id) {
    if (!id.includes('@powersync/service-sync-rules') || !/\busing\s/.test(code)) {
      return null;
    }
    const result = await transform(code, { loader: 'js', format: 'esm', target: 'node22', sourcefile: id });
    return { code: result.code, map: null };
  },
};

export default defineProject({
  plugins: [usingForNode22],
  test: {
    name: 'sync',
    include: ['test/**/*.test.ts'],
    server: {
      deps: {
        inline: [/@powersync\/service-sync-rules/],
      },
    },
  },
});
