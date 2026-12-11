import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPlatformRsbuildConfig,
  createWorkspaceSingletonAliases,
  portsConfig,
  WORKSPACE_ROOT,
} from '../../core/shared-config/createPlatformRsbuildConfig.mjs';
import { createRemoteShared } from '../../core/shared-config/platformFederationShared.mjs';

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
    federation: {
      name: 'earlyWarning',
      exposes: { './Routes': './src/workspace/ScreenListPage.tsx' },
      shared: createRemoteShared(),
    },
    proxy: [
      { context: ['/api'], target: gatewayUrl, changeOrigin: true, secure: false },
      { context: ['/hubs'], target: gatewayUrl, changeOrigin: true, secure: false, ws: true },
    ],
    alias: {
      ...createWorkspaceSingletonAliases(WORKSPACE_ROOT),
      '@': path.resolve(__dirname, 'src'),
      '@designer-common': path.resolve(__dirname, '../../designer-common/src'),
    },
    defineEnv: {
      EW_STANDALONE: 'false',
      API_GATEWAY_URL: isDev ? '' : (process.env.API_GATEWAY_URL || ''),
      AUTH_AUTHORITY: process.env.AUTH_AUTHORITY || (isDev ? gatewayUrl : ''),
      SHELL_ORIGIN: process.env.SHELL_ORIGIN || (isDev
        ? `${portsConfig.protocols.frontend.development}://${process.env.DEV_PUBLIC_HOST || 'localhost'}:${portsConfig.ports.frontend.shell}`
        : ''),
    },
  };
});
