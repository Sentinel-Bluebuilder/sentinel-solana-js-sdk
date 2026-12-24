import js from '@eslint/js';
import tseslint from 'typescript-eslint';

import sentinel from './tools/eslint-rules.mjs';

const NO_AIRDROP = {
  selector: ':matches(Identifier[name=/^(requestAirdrop|airdropFactory)$/], Literal[value="requestAirdrop"])',
  message: 'the public faucet refuses most calls; test funds come from the test wallet',
};
const NO_BROWSER_STORAGE = {
  selector: ':matches(Identifier[name=/^(localStorage|sessionStorage)$/], '
    + 'MemberExpression[object.name="document"][property.name="cookie"])',
  message: 'an open payment belongs in IndexedDB; this storage is not safe between tabs',
};
const NO_RENT_NUMBER = {
  selector: 'Literal[raw=/^(890_?880|2_?039_?280|3_?480|6_?960)n?$/]',
  message: 'rent changes; read it from the chain',
};

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'src/generated/', '.work/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'examples/**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { sentinel },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'complexity': ['error', 15],
      'max-depth': ['error', 3],
      'max-params': ['error', 3],
      'no-console': 'error',
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-restricted-syntax': ['error', NO_AIRDROP, NO_BROWSER_STORAGE, NO_RENT_NUMBER],
      'sentinel/no-address': 'error',
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      '@typescript-eslint/no-magic-numbers': ['error', {
        ignore: [-1, 0, 1, '0n', '1n'],
        ignoreEnums: true,
        ignoreNumericLiteralTypes: true,
        ignoreReadonlyClassProperties: true,
        ignoreTypeIndexes: true,
      }],
      'max-lines': ['error', 500],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      'no-restricted-properties': ['error', {
        object: 'JSON',
        property: 'parse',
        message: 'JSON.parse rounds integers above 2^53; use the bigint-safe parser',
      }],
      'sentinel/go-order': 'error',
    },
  },
  // Table tests hand over one value per column.
  { files: ['tests/**/*.ts'], rules: { 'max-params': 'off' } },
  // An example talks to its reader, and names the public devnet program.
  { files: ['examples/**/*.ts'], rules: { 'no-console': 'off', 'sentinel/no-address': 'off' } },
  // The Go original has 789 lines; splitting it would lose the one-to-one mapping.
  { files: ['src/tx/tx.ts'], rules: { 'max-lines': ['error', 900] } },
  {
    files: ['tools/**/*.mjs', '*.mjs'],
    languageOptions: { globals: { Buffer: 'readonly', console: 'readonly', process: 'readonly', fetch: 'readonly',
      AbortSignal: 'readonly', TextDecoder: 'readonly', URL: 'readonly' } },
  },
);
