import { defineConfig } from 'vitest/config';
import standalone from './vitest.config.mts';

export default defineConfig({
  ...standalone,
  test: { ...standalone.test, include: ['tests/platform/**/*.test.ts'] },
});
