import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPlatformRsbuildConfig,
  createWorkspaceSingletonAliases,
  WORKSPACE_ROOT,
} from '../../core/shared-config/createPlatformRsbuildConfig.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const __filename = fileURLToPath(import.meta.url);

export default createPlatformRsbuildConfig(({ isDev, gatewayUrl }) => {
  const port = Number(process.env.EARLY_WARNING_PORT || 5199);

  return {
    name: 'earlyWarning',
    cacheName: ({ port: resolvedPort }) => `early-warning-${resolvedPort}`,
    configPath: __filename,
    port,
    resolveCliPort: true,
    prodAssetPrefix: 'auto',
    htmlProdPublicPath: './',
    proxy: [
      { context: ['/api'], target: gatewayUrl, changeOrigin: true, secure: false },
      { context: ['/hubs'], target: gatewayUrl, changeOrigin: true, secure: false, ws: true },
    ],
    alias: {
      ...createWorkspaceSingletonAliases(WORKSPACE_ROOT),
      '@': path.resolve(__dirname, 'src'),
      // Production artifacts exclude the demo package entirely: the bridge
      // module itself is replaced by a stub, so neither the demo package nor
      // its import specifier reaches the bundle.
      ...(isDev
        ? { 'early-warning-mock': path.resolve(__dirname, '../mock/index.ts') }
        : {
            'early-warning-mock': path.resolve(__dirname, 'src/mock-excluded.ts'),
            '@/providers/mockBridge': path.resolve(__dirname, 'src/providers/mockBridge.stub.ts'),
            [path.resolve(__dirname, 'src/providers/mockBridge.ts')]: path.resolve(__dirname, 'src/providers/mockBridge.stub.ts'),
          }),
    },
    defineEnv: {
      EW_STANDALONE: 'false',
      EW_DEFAULT_MODE: isDev ? 'mock' : 'real',
      EW_BUNDLE_MOCK: isDev ? 'true' : 'false',
      ENABLE_DEMO_MODE: isDev ? 'true' : 'false',
      EARLY_WARNING_MOCK_URL: process.env.EARLY_WARNING_MOCK_URL || (isDev ? 'http://127.0.0.1:8299' : ''),
      API_GATEWAY_URL: isDev ? '' : (process.env.API_GATEWAY_URL || ''),
      AUTH_AUTHORITY: process.env.AUTH_AUTHORITY || (isDev ? gatewayUrl : ''),
    },
  };
});
