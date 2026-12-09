import { Suspense, lazy, useMemo } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { DelayedFallback } from '@designer-common/components';
import {
  PlatformEmbeddedSurface,
  PlatformMuiThemeBoundary,
  PlatformWorkspaceLayout,
  type PlatformAppHeaderBreadcrumbItem,
} from '@designer-common/mui-theme';
import { PlatformThemeSettingsPage } from '@designer-common/platform-theme-settings';
import { getEarlyWarningNavigationDescriptor } from './navigation';

const ScreenListPage = lazy(() => import('./pages/ScreenListPage'));
const ScreenViewerPage = lazy(() => import('./pages/ScreenViewerPage'));

function LoadingFallback() {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: 240 }}>
      <CircularProgress size={28} />
    </Box>
  );
}

function WorkspaceLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const descriptor = useMemo(() => getEarlyWarningNavigationDescriptor(), []);

  const breadcrumbs = useMemo<PlatformAppHeaderBreadcrumbItem[]>(() => {
    const items: PlatformAppHeaderBreadcrumbItem[] = [
      {
        label: descriptor.title,
        onNavigate: () => navigate('/early-warning'),
      },
    ];
    if (location.pathname.includes('/settings/appearance')) {
      items.push({ label: '外观设置', isCurrent: true });
    } else {
      items.push({ label: '预警驾驶舱列表', isCurrent: true });
    }
    return items;
  }, [descriptor.title, location.pathname, navigate]);

  return (
    <PlatformWorkspaceLayout
      title={descriptor.title}
      hideNavigationWhenHosted
      breadcrumbs={breadcrumbs}
      headerBrandHome="/early-warning"
      navigationItems={descriptor.items.map((item) =>
        item.kind === 'leaf'
          ? { label: item.label, to: item.to, end: item.end, icon: item.icon ?? null }
          : { label: item.label, to: '', icon: null },
      )}
      contentSx={(theme) => ({
        overflow: 'auto',
        scrollbarGutter: 'stable',
        backgroundColor: theme.platform.surface.panel,
      })}
    />
  );
}

export default function EarlyWarningModule() {
  return (
    <PlatformMuiThemeBoundary applyCssBaseline={false}>
      <PlatformEmbeddedSurface app="early-warning">
        <Suspense fallback={<DelayedFallback><LoadingFallback /></DelayedFallback>}>
          <Routes>
            <Route element={<WorkspaceLayout />}>
              <Route index element={<ScreenListPage />} />
              <Route path="settings/appearance" element={<PlatformThemeSettingsPage />} />
            </Route>
            <Route path="screens/:screenId" element={<ScreenViewerPage />} />
            <Route path="*" element={<Navigate to="." replace />} />
          </Routes>
        </Suspense>
      </PlatformEmbeddedSurface>
    </PlatformMuiThemeBoundary>
  );
}
