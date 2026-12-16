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
      { find: /^@designer-common\//, replacement: `${path.resolve(import.meta.dirname, '../../designer-common/src').replace(/\\/g, '/')}/` },
      { find: /^@shell-shared\//, replacement: `${path.resolve(import.meta.dirname, '../../shell/src/shared').replace(/\\/g, '/')}/` },
      { find: /^@\//, replacement: `${path.resolve(import.meta.dirname, 'src')}/` },
    ],
  },
});
