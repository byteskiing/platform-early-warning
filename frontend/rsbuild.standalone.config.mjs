import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const mockTarget = process.env.EARLY_WARNING_MOCK_URL || 'http://127.0.0.1:8299';

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { main: './src/main.tsx' },
    define: {
      'import.meta.env.EW_STANDALONE': JSON.stringify('true'),
    },
  },
  resolve: {
    alias: {
      '@/entry/EarlyWarningEntry': path.resolve(dirname, 'src/StandaloneEarlyWarningModule.tsx'),
      '@': path.resolve(dirname, 'src'),
    },
  },
  html: { template: './index.html' },
  output: { filename: { html: 'index.html' } },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    port: Number(process.env.EARLY_WARNING_PORT || 5199),
    historyApiFallback: true,
    proxy: [
      { pathFilter: ['/api/v1/early-warning', '/api/v1/opc'], target: mockTarget, changeOrigin: true, secure: false },
      { pathFilter: ['/hubs/opc'], target: mockTarget, changeOrigin: true, secure: false, ws: true },
    ],
  },
});
