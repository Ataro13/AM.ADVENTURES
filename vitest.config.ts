import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

function pkg(name: string): string {
  return `${root}packages/${name}/src/index.ts`;
}

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@am-adventure\/core$/, replacement: pkg('core') },
      { find: /^@am-adventure\/scene-system$/, replacement: pkg('scene-system') },
      { find: /^@am-adventure\/character-system$/, replacement: pkg('character-system') },
      { find: /^@am-adventure\/interaction-system$/, replacement: pkg('interaction-system') },
      { find: /^@am-adventure\/inventory-system$/, replacement: pkg('inventory-system') },
      { find: /^@am-adventure\/dialogue-system$/, replacement: pkg('dialogue-system') },
      { find: /^@am-adventure\/project-system$/, replacement: pkg('project-system') },
      { find: /^@am-adventure\/renderer$/, replacement: pkg('renderer') },
      { find: /^@am-adventure\/ui-components$/, replacement: pkg('ui-components') },
    ],
  },
  test: {
    environment: 'node',
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/editor/src/**/*.test.ts',
      'apps/runtime/src/**/*.test.ts',
    ],
  },
});
