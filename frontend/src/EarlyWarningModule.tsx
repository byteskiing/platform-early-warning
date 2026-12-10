import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress, ThemeProvider, createTheme } from '@mui/material';
import './early-warning.css';

const ScreenListPage = lazy(() => import('./pages/ScreenListPage'));
const ScreenViewerPage = lazy(() => import('./pages/ScreenViewerPage'));
const OpcBindingsPage = lazy(() => import('./pages/OpcBindingsPage'));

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
    fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", sans-serif',
    button: { textTransform: 'none' },
  },
});

export default function EarlyWarningModule() {
  return (
    <ThemeProvider theme={cockpitTheme}>
      <div className="ew-module">
        <Suspense fallback={<div className="ew-route-state"><CircularProgress size={28} aria-label="正在加载" /></div>}>
          <Routes>
            <Route index element={<ScreenListPage />} />
            <Route path="screens/:screenId" element={<ScreenViewerPage />} />
            <Route path="screens/:screenId/opc-bindings" element={<OpcBindingsPage />} />
            <Route path="*" element={<Navigate to="/early-warning" replace />} />
          </Routes>
        </Suspense>
      </div>
    </ThemeProvider>
  );
}
