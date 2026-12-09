import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPlatformRsbuildConfig,
  createWorkspaceSingletonAliases,
  WORKSPACE_ROOT,
} from '../../core/shared-config/createPlatformRsbuildConfig.mjs';
import { createRemoteShared } from '../../core/shared-config/platformFederationShared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const __filename = fileURLToPath(import.meta.url);

export default createPlatformRsbuildConfig(({ isDev, envMode, gatewayUrl }) => {
  const port = Number(process.env.EARLY_WARNING_PORT || 5199);
  const isStandalone = envMode === 'standalone' || process.env.EW_STANDALONE === '1';
  const mockTarget = process.env.EARLY_WARNING_MOCK_URL || 'http://127.0.0.1:8299';

  return {
    name: 'earlyWarning',
    cacheName: ({ port: resolvedPort }) => `early-warning-${resolvedPort}`,
    configPath: __filename,
    port,
    resolveCliPort: true,
    prodAssetPrefix: 'auto',
    htmlProdPublicPath: './',
    proxy: isStandalone
      ? [
          {
            context: ['/__ew-real'],
            target: gatewayUrl,
            changeOrigin: true,
            secure: false,
            ws: true,
            pathRewrite: { '^/__ew-real': '' },
          },
          {
            context: ['/api/v1/early-warning', '/api/v1/opc'],
            target: mockTarget,
            changeOrigin: true,
            secure: false,
          },
          {
            context: ['/hubs/opc'],
            target: mockTarget,
            changeOrigin: true,
            secure: false,
            ws: true,
          },
        ]
      : [
          {
            context: ['/api'],
            target: gatewayUrl,
            changeOrigin: true,
            secure: false,
          },
          {
            context: ['/hubs'],
            target: gatewayUrl,
            changeOrigin: true,
            secure: false,
            ws: true,
          },
        ],
    alias: {
      ...createWorkspaceSingletonAliases(WORKSPACE_ROOT),
      '@': path.resolve(__dirname, 'src'),
      '@designer-common': path.resolve(__dirname, '../../designer-common/src'),
    },
    federation: {
      name: 'earlyWarning',
      exposes: {
        './Routes': './src/EarlyWarningModule.tsx',
        './Navigation': './src/navigation.tsx',
      },
      shared: createRemoteShared(),
    },
    defineEnv: {
      EW_STANDALONE: isStandalone ? 'true' : 'false',
      EW_DEFAULT_MODE: isStandalone ? 'mock' : 'real',
      EW_MOCK_BASE_URL: isStandalone ? '' : mockTarget,
      API_URL: isDev ? '' : (process.env.API_URL || ''),
      API_GATEWAY_URL: isDev ? (isStandalone ? '/__ew-real' : gatewayUrl) : (process.env.API_GATEWAY_URL || ''),
    },
  };
});
