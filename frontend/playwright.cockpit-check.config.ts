import config from './playwright.config';

export default {
  ...config,
  use: { ...config.use, baseURL: 'http://127.0.0.1:5209' },
  webServer: [
    {
      command: 'node ..\\mock-server\\server.mjs',
      url: 'http://127.0.0.1:8309/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npm.cmd run dev:standalone',
      url: 'http://127.0.0.1:5209',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
};
