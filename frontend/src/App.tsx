import { Navigate, Route, Routes } from 'react-router-dom';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsPage } from '@designer-common/platform-theme-settings';
import EarlyWarningRoutes from './EarlyWarningModule';

export default function App() {
  return (
    <Routes>
      <Route
        path="/settings/appearance"
        element={
          <PlatformMuiThemeBoundary applyCssBaseline={false}>
            <PlatformThemeSettingsPage />
          </PlatformMuiThemeBoundary>
        }
      />
      <Route path="/early-warning/*" element={<EarlyWarningRoutes />} />
      <Route path="*" element={<Navigate to="/early-warning" replace />} />
    </Routes>
  );
}
