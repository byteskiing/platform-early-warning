import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress, ThemeProvider, createTheme } from '@mui/material';
import './early-warning.css';

const ScreenViewerPage = lazy(() => import('./pages/ScreenViewerPage'));
const TwinSceneDebugPage = import.meta.env.DEV
  ? lazy(() => import('./pages/TwinSceneDebugPage'))
  : null;

const cockpitTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#61d9f5', contrastText: '#061421' },
    success: { main: '#49e2c1' },
    background: { default: '#061421', paper: '#0d2335' },
    text: { primary: '#f3f7fa', secondary: '#9eb6c9' },
    divider: '#25435a',
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: 'Inter, "Noto Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif',
    button: { textTransform: 'none' },
  },
});

export default function StandaloneEarlyWarningModule() {
  return (
    <ThemeProvider theme={cockpitTheme}>
      <div className="ew-module ew-cockpit-host">
        <Suspense fallback={<div className="ew-route-state"><CircularProgress size={28} aria-label="正在加载" /></div>}>
          <Routes>
            <Route index element={<Navigate to="/early-warning/screens/coal-to-olefins" replace />} />
            <Route path="screens/:screenId" element={<ScreenViewerPage />} />
            {TwinSceneDebugPage && <Route path="debug/twin" element={<TwinSceneDebugPage />} />}
            <Route path="*" element={<Navigate to="/early-warning/screens/coal-to-olefins" replace />} />
          </Routes>
        </Suspense>
      </div>
    </ThemeProvider>
  );
}
