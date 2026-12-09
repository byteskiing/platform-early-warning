import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, defineConfig } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOCK_SERVER_ENTRY = path.resolve(__dirname, '../mock-server/server.mjs');
const RSBUILD_BIN = path.resolve(__dirname, '../../node_modules/@rsbuild/core/bin/rsbuild.js');

function resolveBrowserChannel(): string | undefined {
  if (process.env.PLAYWRIGHT_BROWSER_CHANNEL) {
    return process.env.PLAYWRIGHT_BROWSER_CHANNEL;
  }
  try {
    const bundledPath = chromium.executablePath();
    if (bundledPath && fs.existsSync(bundledPath)) {
      return undefined;
    }
  } catch {
    // Fallback to locally installed browser channel below.
  }
  if (fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')) {
    return 'chrome';
  }
  if (fs.existsSync('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe')) {
    return 'msedge';
  }
  return undefined;
}

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5199',
    headless: true,
    channel: resolveBrowserChannel(),
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: {
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: [
    {
      command: `node "${MOCK_SERVER_ENTRY}"`,
      url: 'http://127.0.0.1:8299/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `node "${RSBUILD_BIN}" dev --env-mode standalone`,
      cwd: __dirname,
      url: 'http://127.0.0.1:5199',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
