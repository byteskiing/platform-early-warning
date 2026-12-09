import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

const require = createRequire(import.meta.url);
const dirname = path.dirname(fileURLToPath(import.meta.url));
const mockTarget = process.env.EARLY_WARNING_MOCK_URL || 'http://127.0.0.1:8299';
const gatewayTarget = process.env.API_GATEWAY_URL || 'https://localhost:8041';

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { main: './src/main.tsx' },
    define: {
      'import.meta.env.EW_STANDALONE': JSON.stringify('true'),
      'import.meta.env.EW_DEFAULT_MODE': JSON.stringify('mock'),
      'import.meta.env.EW_MOCK_BASE_URL': JSON.stringify(''),
      'import.meta.env.API_URL': JSON.stringify(''),
      'import.meta.env.API_GATEWAY_URL': JSON.stringify('/__ew-real'),
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(dirname, 'src'),
      '@designer-common/styles/platformFonts.css': require.resolve('@fontsource/noto-sans-sc/400.css'),
    },
  },
  html: { template: './index.html' },
  output: { filename: { html: 'index.html' } },
  server: {
    port: Number(process.env.EARLY_WARNING_PORT || 5199),
    historyApiFallback: true,
    proxy: [
      { pathFilter: ['/__ew-real'], target: gatewayTarget, changeOrigin: true, secure: false, ws: true, pathRewrite: { '^/__ew-real': '' } },
      { pathFilter: ['/api/v1/early-warning', '/api/v1/opc'], target: mockTarget, changeOrigin: true, secure: false },
      { pathFilter: ['/hubs/opc'], target: mockTarget, changeOrigin: true, secure: false, ws: true },
    ],
  },
});
