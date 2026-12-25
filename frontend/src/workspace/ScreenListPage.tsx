import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react';
import { FLOAT_ASSISTANT_REMOTE } from '@designer-common/federation/floatAssistantRemote';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@mui/material';
import {
  AddOutlined,
  GridViewOutlined,
  OpenInNewOutlined,
  TuneOutlined,
  ViewListOutlined,
  WarningAmberOutlined,
} from '@mui/icons-material';
import {
  PlatformSearchField,
  PlatformStatusIndicator,
  PlatformText,
  PlatformWorkspaceDetailBody,
  PlatformWorkspaceDetailHeader,
  PlatformWorkspacePaneHeader,
  PlatformWorkspacePanels,
} from '@designer-common/mui-theme';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { listPlatformScreens, screenRequestError } from '../providers/platformScreens';
import { PlatformSessionRequiredError, startPlatformSignIn } from '../providers/platformSession';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { CreatePlatformScreenDialog } from '../pages/CreatePlatformScreenDialog';
import { ScreenCard } from './ScreenCard';
import { SETTINGS_PARAM, screenPath, standaloneScreenUrl, withSettingsScreen, withoutSettings } from './screenNavigation';

const loadLocalProvider = () => import('../providers/compositeDataProvider').then((m) => m.compositeDataProvider);

// 驾驶舱数据配置 renders inside the shell-hosted directory document (?screen= URL state),
// lazy-loaded so the bindings chunk stays out of the directory's initial bundle.
const ScreenBindingsView = lazy(() =>
  import('./OpcBindingsPage').then((m) => ({ default: m.ScreenBindings })),
);

const SystemStatusView = lazy(() => import('./SystemStatusPage'));

const HazardWorkspace = lazy(async () => {
  const { createMf2RemoteLoader } = await import('@designer-common/federation/mf2RuntimeLoader');
  return createMf2RemoteLoader().loadRemoteComponentModule<ComponentType>(FLOAT_ASSISTANT_REMOTE, './HazardWorkspace');
});

export default function ScreenListPage({ request, standaloneBaseUrl }: {
  request?: typeof fetch;
  standaloneBaseUrl?: string;
}) {
  const navigate = useNavigate();
  const localScreens = useEarlyWarningStore((state) => state.screens);
  const [hostedScreens, setHostedScreens] = useState<ScreenSummaryDto[]>([]);
  const screens = request ? hostedScreens : localScreens;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ message: string; signInRequired: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';
  const viewMode = searchParams.get('view') === 'list' ? 'list' : 'grid';
  const hazardsView = Boolean(request) && searchParams.get('view') === 'hazards';
  const systemStatusView = searchParams.get('view') === 'system-status';
  const settingsScreenId = searchParams.get(SETTINGS_PARAM) ?? '';

  function updateListParam(key: 'q' | 'view', value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: key === 'q' });
  }

  const [createOpen, setCreateOpen] = useState(false);
  useEffect(() => {
    if (hazardsView || systemStatusView) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    const loadScreens = async (signal: AbortSignal) => {
      if (request) return listPlatformScreens(signal, request);
      const provider = await loadLocalProvider();
      signal.throwIfAborted();
      return provider.listScreens(signal);
    };
    loadScreens(controller.signal)
      .then((loaded) => {
        if (request && !controller.signal.aborted) setHostedScreens(loaded);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError({
            message: screenRequestError(error, '无法读取驾驶舱列表'),
            signInRequired: error instanceof PlatformSessionRequiredError,
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [hazardsView, systemStatusView, loadAttempt, request]);

  const connectPlatformSession = () => {
    setConnecting(true);
    void startPlatformSignIn().catch(() => {
      setLoadError({ message: '无法启动平台登录，请重试', signInRequired: true });
      setConnecting(false);
    });
  };

  const query = searchQuery.trim().toLowerCase();
  const filteredScreens = screens.filter((screen) =>
    [screen.name, screen.plantName, screen.description, String(screen.rootAssetId ?? '')]
      .some((text) => text.toLowerCase().includes(query)),
  );

  const statusLabel = (screen: ScreenSummaryDto) =>
    (screen.status === 'active' ? '已发布' : '未发布');

  const openScreenRoute = (path: string) => {
    if (standaloneBaseUrl) window.location.assign(standaloneScreenUrl(standaloneBaseUrl, path, searchParams));
    else navigate(path);
  };

  const handleOpenScreen = (screen: ScreenSummaryDto) => openScreenRoute(screenPath(screen.id));

  const handleConfigureBindings = (screen: ScreenSummaryDto) => {
    setSearchParams(withSettingsScreen(searchParams, screen.id));
  };

  const handleSettingsBack = () => {
    setSearchParams(withoutSettings(searchParams), { replace: true });
  };

  const showingGrid = !loadError && filteredScreens.length > 0 && viewMode === 'grid';
  const showingList = !loadError && filteredScreens.length > 0 && viewMode === 'list';

  if (systemStatusView) {
    return (
      <Suspense
        fallback={
          <div className="ew-route-state">
            <CircularProgress size={28} aria-label="正在加载" />
          </div>
        }
      >
        <SystemStatusView request={request} />
      </Suspense>
    );
  }

  if (hazardsView) {
    return (
      <Suspense
        fallback={
          <div className="ew-route-state">
            <CircularProgress size={28} aria-label="正在加载" />
          </div>
        }
      >
        <HazardWorkspace />
      </Suspense>
    );
  }

  // The cockpit data configuration lives in the shell-hosted directory document
  // (?screen=<id>) so it deep-links, refreshes, and backs out like any workspace page.
  if (settingsScreenId) {
    return (
      <Suspense
        key={settingsScreenId}
        fallback={
          <div className="ew-route-state">
            <CircularProgress size={28} aria-label="正在加载" />
          </div>
        }
      >
        <ScreenBindingsView
          screenId={settingsScreenId}
          request={request}
          screenName={screens.find((screen) => screen.id === settingsScreenId)?.name}
          cockpitHref={standaloneBaseUrl
            ? standaloneScreenUrl(standaloneBaseUrl, screenPath(settingsScreenId), withoutSettings(searchParams))
            : undefined}
          onBack={handleSettingsBack}
        />
      </Suspense>
    );
  }

  return (
    <>
      <PlatformWorkspacePanels
        header={
          <PlatformWorkspaceDetailHeader
            title="预警驾驶舱"
            subtitle={`${filteredScreens.length} 个驾驶舱`}
            actions={
              <Button
                variant="contained"
                disableElevation
                size="small"
                startIcon={<AddOutlined />}
                disabled={loading || Boolean(loadError)}
                onClick={() => setCreateOpen(true)}
              >
                新建驾驶舱
              </Button>
            }
          />
        }
        toolbar={
          <PlatformWorkspacePaneHeader>
            <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
              <PlatformSearchField
                value={searchQuery}
                onChange={(value) => updateListParam('q', value)}
                label="搜索驾驶舱名称或装置"
              />
              <ToggleButtonGroup
                size="small"
                value={viewMode}
                exclusive
                onChange={(_, value) => value && updateListParam('view', value === 'list' ? 'list' : '')}
                aria-label="视图切换"
              >
                <ToggleButton value="grid" aria-label="卡片视图">
                  <GridViewOutlined fontSize="small" />
                </ToggleButton>
                <ToggleButton value="list" aria-label="列表视图">
                  <ViewListOutlined fontSize="small" />
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          </PlatformWorkspacePaneHeader>
        }
      >
        <PlatformWorkspaceDetailBody
          sx={(theme) => ({
            backgroundColor: showingGrid ? theme.platform.surface.page : theme.platform.surface.panel,
            p: showingList ? 0 : undefined,
            px: showingGrid ? { xs: 2, md: 3 } : undefined,
            py: showingGrid ? { xs: 2, md: 2.5 } : undefined,
          })}
        >
          {loadError ? (
            <Box
              role="status"
              sx={(theme) => ({
                display: 'grid',
                minHeight: 180,
                placeContent: 'center',
                justifyItems: 'center',
                gap: 1.5,
                p: 3,
                border: `1px dashed ${theme.platform.border.default}`,
                borderRadius: `${theme.platform.shape.card}px`,
                backgroundColor: theme.platform.surface.panel,
              })}
            >
              <PlatformText level="body" color="text.secondary">
                {loadError.message}
              </PlatformText>
              {loadError.signInRequired ? (
                <Button variant="contained" disableElevation size="small" disabled={connecting} onClick={connectPlatformSession}>
                  连接平台会话
                </Button>
              ) : (
                <Button variant="outlined" size="small" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
                  重试
                </Button>
              )}
            </Box>
          ) : filteredScreens.length === 0 ? (
            <Box
              role="status"
              sx={(theme) => ({
                display: 'grid',
                minHeight: 180,
                placeContent: 'center',
                justifyItems: 'center',
                gap: 1.25,
                p: 3,
                border: `1px dashed ${theme.platform.border.default}`,
                borderRadius: `${theme.platform.shape.card}px`,
                backgroundColor: theme.platform.surface.panel,
                color: theme.platform.text.secondary,
              })}
            >
              <WarningAmberOutlined />
              <PlatformText level="body" color="text.secondary">
                {loading ? '正在加载预警驾驶舱列表…' : '暂无匹配的预警驾驶舱'}
              </PlatformText>
            </Box>
          ) : showingGrid ? (
            <Box sx={{ width: '100%', maxWidth: 1480, mx: 'auto' }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: 'repeat(auto-fill, minmax(280px, 1fr))',
                    xl: 'repeat(auto-fill, minmax(300px, 1fr))',
                  },
                  gap: { xs: 2, md: 2.5 },
                }}
              >
                {filteredScreens.map((screen) => (
                  <ScreenCard
                    key={screen.id}
                    screen={screen}
                    statusLabel={statusLabel(screen)}
                    onOpen={handleOpenScreen}
                    onConfigureBindings={handleConfigureBindings}
                  />
                ))}
              </Box>
            </Box>
          ) : (
            <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
              <Table
                size="small"
                sx={(theme) => ({
                  '& thead th': {
                    height: 38,
                    backgroundColor: theme.platform.surface.panelSubtle,
                    color: theme.platform.text.primary,
                    fontSize: theme.platform.typography.tableHeader.fontSize,
                    fontWeight: theme.platform.typography.tableHeader.fontWeight,
                    lineHeight: theme.platform.typography.tableHeader.lineHeight,
                    textTransform: 'none',
                    letterSpacing: theme.platform.typography.tableHeader.letterSpacing,
                    borderBottom: `1px solid ${theme.platform.border.default}`,
                    whiteSpace: 'nowrap',
                  },
                  '& tbody tr:hover': {
                    backgroundColor: theme.platform.state.hover,
                  },
                  '& tbody td': {
                    height: 36,
                    borderBottom: `1px solid ${theme.platform.border.subtle}`,
                  },
                })}
              >
                <TableHead>
                  <TableRow>
                    <TableCell>驾驶舱名称</TableCell>
                    <TableCell>根资产 ID</TableCell>
                    <TableCell>状态</TableCell>
                    <TableCell>更新时间</TableCell>
                    <TableCell align="right">操作</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredScreens.map((screen) => (
                    <TableRow key={screen.id} data-testid={`screen-card-${screen.id}`}>
                      <TableCell>
                        <Button size="small" variant="text" onClick={() => handleOpenScreen(screen)}>
                          {screen.name}
                        </Button>
                      </TableCell>
                      <TableCell>{screen.rootAssetId ?? '—'}</TableCell>
                      <TableCell>
                        <PlatformStatusIndicator
                          status={screen.status === 'active' ? 'success' : 'neutral'}
                          variant="dot"
                          size="small"
                          label={statusLabel(screen)}
                        />
                      </TableCell>
                      <TableCell>{new Date(screen.updatedAt).toLocaleString('zh-CN')}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Stack direction="row" justifyContent="flex-end" spacing={0.25}>
                          <Tooltip title="打开驾驶舱">
                            <IconButton
                              size="small"
                              onClick={() => handleOpenScreen(screen)}
                              aria-label="打开驾驶舱"
                            >
                              <OpenInNewOutlined fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="驾驶舱数据配置">
                            <IconButton
                              size="small"
                              onClick={() => handleConfigureBindings(screen)}
                              aria-label={`驾驶舱数据配置 · ${screen.name}`}
                            >
                              <TuneOutlined fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </PlatformWorkspaceDetailBody>
      </PlatformWorkspacePanels>

      {createOpen ? (
        <CreatePlatformScreenDialog
          onClose={() => setCreateOpen(false)}
          onCreated={(screenId) => setSearchParams(withSettingsScreen(searchParams, screenId, 'scenes'))}
          request={request}
        />
      ) : null}
    </>
  );
}
