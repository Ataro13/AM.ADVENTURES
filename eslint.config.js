import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

/* Dependency boundaries (Block 0, spec 4.3). Direction:
   core <- leaf domain systems <- scene/character <- project-system <- apps;
   renderer sits beside project-system and must stay free of React/Zustand/Tauri
   and of the editor app; ui-components depends only on React (peer). */
const AM = (name) => `@am-adventure/${name}`;
const DOMAIN = [
  'character-system',
  'dialogue-system',
  'interaction-system',
  'inventory-system',
  'project-system',
  'scene-system',
];
const HOST_ONLY = ['react', 'react-dom', 'zustand', '@tauri-apps/*'];

function boundary(files, forbidden, message) {
  return {
    files,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: forbidden.map((group) => ({
            group: Array.isArray(group) ? group : [group],
            message,
          })),
        },
      ],
    },
  };
}

const forbidAm = (...allowed) =>
  DOMAIN.concat([
    'core',
    'renderer',
    'ui-components',
    'asset-system',
    'audio-system',
    'event-system',
    'quest-system',
  ])
    .filter((name) => !allowed.includes(name))
    .map(AM);

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/src-tauri/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'playwright.config.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': 'warn',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // core depends on nothing.
  boundary(
    ['packages/core/src/**/*.ts'],
    [...forbidAm('core'), ...HOST_ONLY, 'phaser'],
    '@am-adventure/core must not depend on other packages or hosts.',
  ),
  // Leaf domain systems: core (+ interaction-system where already layered).
  boundary(
    ['packages/interaction-system/src/**/*.ts'],
    [...forbidAm('core', 'interaction-system'), ...HOST_ONLY, 'phaser'],
    'interaction-system is a leaf: only @am-adventure/core may be imported.',
  ),
  boundary(
    ['packages/inventory-system/src/**/*.ts', 'packages/dialogue-system/src/**/*.ts'],
    [
      ...forbidAm('core', 'interaction-system', 'inventory-system', 'dialogue-system'),
      ...HOST_ONLY,
      'phaser',
    ],
    'inventory/dialogue systems may import only core + interaction-system.',
  ),
  boundary(
    ['packages/scene-system/src/**/*.ts'],
    [...forbidAm('core', 'interaction-system', 'scene-system'), ...HOST_ONLY, 'phaser'],
    'scene-system may import only core + interaction-system.',
  ),
  boundary(
    ['packages/character-system/src/**/*.ts'],
    [
      ...forbidAm('core', 'interaction-system', 'scene-system', 'character-system'),
      ...HOST_ONLY,
      'phaser',
    ],
    'character-system may import only core, scene-system (+ interaction via scene).',
  ),
  // Project composition root for documents: all domain systems, never hosts.
  boundary(
    ['packages/project-system/src/**/*.ts'],
    [
      ...forbidAm(
        ...DOMAIN,
        'core',
        'project-system',
        'asset-system',
        'audio-system',
        'event-system',
        'quest-system',
      ),
      ...HOST_ONLY,
      'phaser',
    ],
    'project-system composes domain systems only; no renderer/UI/hosts.',
  ),
  // Asset registry is a leaf too (core only); project-system composes it.
  boundary(
    ['packages/asset-system/src/**/*.ts'],
    [...forbidAm('core', 'asset-system'), ...HOST_ONLY, 'phaser'],
    'asset-system is a leaf: only @am-adventure/core may be imported.',
  ),
  // Audio is a leaf too (core only); project-system composes it, renderer plays it.
  boundary(
    ['packages/audio-system/src/**/*.ts'],
    [...forbidAm('core', 'audio-system'), ...HOST_ONLY, 'phaser'],
    'audio-system is a leaf: only @am-adventure/core may be imported.',
  ),
  // Visual Logic core is a leaf too (core only); project composes, renderer executes.
  boundary(
    ['packages/event-system/src/**/*.ts'],
    [...forbidAm('core', 'event-system'), ...HOST_ONLY, 'phaser'],
    'event-system is a leaf: only @am-adventure/core may be imported.',
  ),
  // Quest core is a leaf too (core only); project composes, renderer tracks.
  boundary(
    ['packages/quest-system/src/**/*.ts'],
    [...forbidAm('core', 'quest-system'), ...HOST_ONLY, 'phaser'],
    'quest-system is a leaf: only @am-adventure/core may be imported.',
  ),
  // Renderer: domain systems + Phaser; never the document composer, React or Tauri.
  boundary(
    ['packages/renderer/src/**/*.ts'],
    [AM('project-system'), AM('ui-components'), ...HOST_ONLY],
    'renderer must stay independent of project-system, React, Zustand and Tauri.',
  ),
  // UI primitives: React peer only.
  boundary(
    ['packages/ui-components/src/**/*.{ts,tsx}'],
    [...forbidAm('ui-components'), 'zustand', '@tauri-apps/*', 'phaser'],
    'ui-components must stay standalone (React peer only).',
  ),
  // Apps must not import each other.
  boundary(
    ['apps/runtime/src/**/*.{ts,tsx}'],
    [AM('editor'), '**/apps/editor/**'],
    'standalone runtime must not import the editor app.',
  ),
  boundary(
    ['apps/editor/src/**/*.{ts,tsx}'],
    [AM('runtime')],
    'editor must not import the standalone runtime app.',
  ),
);
