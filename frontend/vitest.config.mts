import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    pool: 'threads',
  },
  resolve: {
    alias: [
      { find: /^@designer-common\//, replacement: `${path.resolve(__dirname, '../../designer-common/src')}/` },
      { find: /^@\//, replacement: `${path.resolve(__dirname, 'src')}/` },
      { find: /^early-warning-mock$/, replacement: path.resolve(__dirname, '../mock/index.ts') },
    ],
  },
});
