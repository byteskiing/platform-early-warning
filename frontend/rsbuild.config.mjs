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
  const port = Number(process.env.EARLY_WARNING_PORT || portsConfig.ports.frontend.earlyWarning);

  return {
    name: 'earlyWarning',
    cacheName: ({ port: resolvedPort }) => `early-warning-${resolvedPort}`,
    configPath: __filename,
    port,
    resolveCliPort: true,
    prodAssetPrefix: 'auto',
    htmlProdPublicPath: './',
    replaceShellSharedAlias: true,
    federation: {
      name: 'earlyWarning',
      exposes: {
        './Routes': './src/workspace/ScreenListPage.tsx',
        './TwinScene': './src/entry/TwinScene.ts',
      },
      shared: createRemoteShared(),
    },
    alias: {
      ...createWorkspaceSingletonAliases(WORKSPACE_ROOT),
      '@': path.resolve(__dirname, 'src'),
      '@designer-common': path.resolve(__dirname, '../../designer-common/src'),
      '@shell-shared': path.resolve(__dirname, '../../shell/src/shared'),
    },
    defineEnv: {
      API_GATEWAY_URL: isDev ? '' : (process.env.API_GATEWAY_URL || ''),
      AUTH_AUTHORITY: process.env.AUTH_AUTHORITY || (isDev ? gatewayUrl : ''),
      SHELL_ORIGIN: process.env.SHELL_ORIGIN || (isDev ? gatewayUrl : ''),
    },
  };
});
