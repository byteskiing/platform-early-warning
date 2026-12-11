import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, defineConfig } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendPort = process.env.EARLY_WARNING_E2E_FRONTEND_PORT || '5199';
const mockPort = process.env.EARLY_WARNING_E2E_MOCK_PORT || '8299';
const frontendUrl = `http://127.0.0.1:${frontendPort}`;
const mockUrl = `http://127.0.0.1:${mockPort}`;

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
    baseURL: frontendUrl,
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
  // The clean-clone test owns both processes through start-mock-demo.bat.
  webServer: process.env.EARLY_WARNING_E2E_DEMO_STARTED === '1' ? [] : [
    {
      command: 'node server.mjs',
      cwd: path.resolve(__dirname, '../mock-server'),
      url: `${mockUrl}/health`,
      env: { EARLY_WARNING_MOCK_HOST: '127.0.0.1', EARLY_WARNING_MOCK_PORT: mockPort },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm run dev:standalone -- --host 127.0.0.1',
      cwd: __dirname,
      url: frontendUrl,
      env: { EARLY_WARNING_PORT: frontendPort, EARLY_WARNING_MOCK_URL: mockUrl },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
