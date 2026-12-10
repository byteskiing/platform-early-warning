import { Suspense, lazy, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress } from '@mui/material';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import {
  getCachedPlatformAccessToken,
  getPlatformSessionUser,
  subscribePlatformSession,
} from './providers/platformSession';
import { getGatewayUrl } from './providers/runtimeConfig';
import EarlyWarningWorkspaceLayout from './workspace/EarlyWarningWorkspaceLayout';
import './early-warning.css';

const ScreenListPage = lazy(() => import('./workspace/ScreenListPage'));
const EarlyWarningPlaceholderPage = lazy(() => import('./workspace/EarlyWarningPlaceholderPage'));
const PlatformAppearanceSettingsPage = lazy(() =>
  import('@designer-common/platform-theme-settings').then((m) => ({
    default: m.PlatformAppearanceSettingsPage,
  })),
);
const ScreenViewerPage = lazy(() => import('./pages/ScreenViewerPage'));
const OpcBindingsPage = lazy(() => import('./pages/OpcBindingsPage'));

export default function EarlyWarningModule() {
  const [hasSession, setHasSession] = useState(() => Boolean(getCachedPlatformAccessToken()));

  useEffect(() => {
    let active = true;
    void getPlatformSessionUser().then((user) => {
      if (active) setHasSession(Boolean(user?.accessToken));
    });
    const unsubscribe = subscribePlatformSession((user) => {
      if (active) setHasSession(Boolean(user?.accessToken));
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <PlatformThemeSettingsProvider
      apiBaseUrl={getGatewayUrl()}
      enableRemoteSync={hasSession}
      getAccessToken={getCachedPlatformAccessToken}
    >
      <PlatformMuiThemeBoundary>
        <div className="ew-module">
          <Suspense
            fallback={
              <div className="ew-route-state">
                <CircularProgress size={28} aria-label="正在加载" />
              </div>
            }
          >
            <Routes>
              <Route element={<EarlyWarningWorkspaceLayout />}>
                <Route index element={<ScreenListPage />} />
                <Route path="hazards" element={<EarlyWarningPlaceholderPage section="hazards" />} />
                <Route path="hazard-analysis" element={<EarlyWarningPlaceholderPage section="hazard-analysis" />} />
                <Route path="knowledge-base" element={<EarlyWarningPlaceholderPage section="knowledge-base" />} />
                <Route path="settings/appearance" element={<PlatformAppearanceSettingsPage />} />
                <Route path="screens/:screenId/opc-bindings" element={<OpcBindingsPage />} />
              </Route>
              <Route path="screens/:screenId" element={<ScreenViewerPage />} />
              <Route path="*" element={<Navigate to="/early-warning" replace />} />
            </Routes>
          </Suspense>
        </div>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>
  );
}
