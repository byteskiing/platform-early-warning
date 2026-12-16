import path from 'node:path';
import { defineConfig } from 'vitest/config';
import standalone from './vitest.config.mts';

const rootNodeModules = path.resolve(import.meta.dirname, '../../node_modules');

export default defineConfig({
  ...standalone,
  test: { ...standalone.test, include: ['tests/platform/**/*.test.{ts,tsx}'] },
  resolve: {
    dedupe: [
      'react',
      'react-dom',
      'react-router-dom',
      'zustand',
      '@tanstack/react-query',
      '@emotion/react',
      '@emotion/styled',
      '@mui/material',
      '@mui/icons-material',
    ],
    alias: [
      { find: /^react$/, replacement: path.resolve(rootNodeModules, 'react') },
      { find: /^react\/jsx-runtime$/, replacement: path.resolve(rootNodeModules, 'react/jsx-runtime') },
      { find: /^react\/jsx-dev-runtime$/, replacement: path.resolve(rootNodeModules, 'react/jsx-dev-runtime') },
      { find: /^react-dom$/, replacement: path.resolve(rootNodeModules, 'react-dom') },
      { find: /^react-dom\/client$/, replacement: path.resolve(rootNodeModules, 'react-dom/client') },
      { find: /^react-dom\/server$/, replacement: path.resolve(rootNodeModules, 'react-dom/server') },
      { find: /^react-router-dom$/, replacement: path.resolve(rootNodeModules, 'react-router-dom') },
      { find: /^zustand$/, replacement: path.resolve(rootNodeModules, 'zustand') },
      { find: /^zustand\/(.*)$/, replacement: `${path.resolve(rootNodeModules, 'zustand')}/$1` },
      { find: /^@tanstack\/react-query$/, replacement: path.resolve(rootNodeModules, '@tanstack/react-query') },
      { find: /^@emotion\/react$/, replacement: path.resolve(rootNodeModules, '@emotion/react') },
      { find: /^@emotion\/styled$/, replacement: path.resolve(rootNodeModules, '@emotion/styled') },
      { find: /^@mui\/material$/, replacement: path.resolve(rootNodeModules, '@mui/material') },
      { find: /^@mui\/material\/(.*)$/, replacement: `${path.resolve(rootNodeModules, '@mui/material')}/$1` },
      { find: /^@mui\/icons-material$/, replacement: path.resolve(rootNodeModules, '@mui/icons-material') },
      { find: /^@mui\/icons-material\/(.*)$/, replacement: `${path.resolve(rootNodeModules, '@mui/icons-material')}/$1` },
      { find: /^@mui\/system$/, replacement: path.resolve(rootNodeModules, '@mui/system') },
      { find: /^@designer-common\//, replacement: `${path.resolve(import.meta.dirname, '../../designer-common/src').replace(/\\/g, '/')}/` },
      { find: /^@shell-shared\//, replacement: `${path.resolve(import.meta.dirname, '../../shell/src/shared').replace(/\\/g, '/')}/` },
      { find: /^@\//, replacement: `${path.resolve(import.meta.dirname, 'src').replace(/\\/g, '/')}/` },
    ],
  },
});
