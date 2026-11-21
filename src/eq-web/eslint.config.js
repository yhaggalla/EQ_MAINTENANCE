import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['dist', 'dist-prototype', 'node_modules', '../Cict.EqMaintenance.Api/wwwroot'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}', 'prototype/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Production code must never import the prototype adapter (D-21).
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/prototype/**', '../prototype/*'], message: 'Production code must not import prototype fixtures.' }] }],
    },
  },
  {
    // The prototype entry is the only place allowed to import its own folder.
    files: ['prototype/**/*.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-imports': 'off' },
  },
  { files: ['scripts/**/*.mjs', '*.js'], languageOptions: { globals: globals.node } },
);
