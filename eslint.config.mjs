import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/fixtures/**',
      'samples/**',
      'skill/code-cleanup/scripts/scanner/**',
      'skills/**',
      'commands/**',
      '.antigravity-plugin/**',
      '.claude-plugin/**',
      '.codex-plugin/**',
      '.cursor-plugin/**',
      '.devin-plugin/**',
      '.hermes-plugin/**',
      '.kimi-plugin/**',
      '.muse-plugin/**',
      '.opencode/**',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    files: [
      'scripts/**/*.mjs',
      'skill/**/*.mjs',
      'packages/scanner/tests/**/*.ts',
      'apps/web/worker/**/*.ts',
    ],
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['scripts/**/*.mjs', 'skill/**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
      },
    },
  },
);
