import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress, ThemeProvider } from '@mui/material';
import { createPlatformMuiTheme } from '@designer-common/mui-theme';
import './early-warning.css';

const ScreenViewerPage = lazy(() => import('./pages/ScreenViewerPage'));
const LocateAssetPage = lazy(() => import('./pages/LocateAssetPage'));
const TwinSceneDebugPage = import.meta.env.DEV
  ? lazy(() => import('./pages/TwinSceneDebugPage'))
  : null;

const cockpitTheme = createPlatformMuiTheme('dark', { density: 'standard' });

export default function StandaloneEarlyWarningModule() {
  return (
    <ThemeProvider theme={cockpitTheme}>
      <div className="ew-module ew-cockpit-host">
        <Suspense fallback={<div className="ew-route-state"><CircularProgress size={28} aria-label="正在加载" /></div>}>
          <Routes>
            <Route index element={<Navigate to="/early-warning/screens/coal-to-olefins" replace />} />
            <Route path="locate" element={<LocateAssetPage />} />
            <Route path="screens/:screenId" element={<ScreenViewerPage />} />
            {TwinSceneDebugPage && <Route path="debug/twin" element={<TwinSceneDebugPage />} />}
            <Route path="*" element={<Navigate to="/early-warning/screens/coal-to-olefins" replace />} />
          </Routes>
        </Suspense>
      </div>
    </ThemeProvider>
  );
}
