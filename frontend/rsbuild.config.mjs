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

function omitMockCredentials(request) {
  request.removeHeader('authorization');
  request.removeHeader('cookie');
}

export default createPlatformRsbuildConfig(({ isDev, gatewayUrl }) => {
  const rawMockPoints = isDev ? process.env.EARLY_WARNING_MOCK_POINTS : undefined;
  const mockPoints = rawMockPoints ? JSON.parse(rawMockPoints) : [];
  if (!Array.isArray(mockPoints) || mockPoints.some((point) =>
    typeof point !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(point))) {
    throw new Error('EARLY_WARNING_MOCK_POINTS must be a JSON array of sceneKey/parameterKey strings.');
  }
  const mockTarget = mockPoints.length
    ? new URL(process.env.EARLY_WARNING_MOCK_URL || 'http://127.0.0.1:8299')
    : undefined;
  if (mockTarget && (!['http:', 'https:'].includes(mockTarget.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(mockTarget.hostname) ||
    mockTarget.username || mockTarget.password || mockTarget.pathname !== '/' ||
    mockTarget.search || mockTarget.hash)) {
    throw new Error('EARLY_WARNING_MOCK_URL must be a loopback HTTP origin.');
  }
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
      ...(mockTarget ? [{
        context: ['/__early-warning-mock'], target: mockTarget.origin, changeOrigin: true,
        secure: false, ws: true, pathRewrite: { '^/__early-warning-mock': '' },
        on: { proxyReq: omitMockCredentials, proxyReqWs: omitMockCredentials },
      }] : []),
    ],
    alias: {
      ...createWorkspaceSingletonAliases(WORKSPACE_ROOT),
      '@': path.resolve(__dirname, 'src'),
      '@designer-common': path.resolve(__dirname, '../../designer-common/src'),
      // Production artifacts exclude the demo package entirely: the bridge
      // module itself is replaced by a stub, so neither the demo package nor
      // its import specifier reaches the bundle.
      ...(mockTarget
        ? {}
        : {
            '@/providers/mockBridge': path.resolve(__dirname, 'src/providers/mockBridge.stub.ts'),
            [path.resolve(__dirname, 'src/providers/mockBridge.ts')]: path.resolve(__dirname, 'src/providers/mockBridge.stub.ts'),
          }),
    },
    defineEnv: {
      EW_STANDALONE: 'false',
      EARLY_WARNING_MOCK_URL: mockTarget ? '/__early-warning-mock' : '',
      EARLY_WARNING_MOCK_POINTS: JSON.stringify(mockPoints),
      API_GATEWAY_URL: isDev ? '' : (process.env.API_GATEWAY_URL || ''),
      AUTH_AUTHORITY: process.env.AUTH_AUTHORITY || (isDev ? gatewayUrl : ''),
      SHELL_ORIGIN: process.env.SHELL_ORIGIN || (isDev
        ? `${portsConfig.protocols.frontend.development}://${process.env.DEV_PUBLIC_HOST || 'localhost'}:${portsConfig.ports.frontend.shell}`
        : ''),
    },
  };
});
