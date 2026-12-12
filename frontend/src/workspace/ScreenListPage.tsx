import { Suspense, lazy, useEffect, useState, type ComponentType, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@mui/material';
import {
  AddOutlined,
  ContentCopyOutlined,
  DeleteOutline,
  DriveFileRenameOutline,
  GridViewOutlined,
  MoreVertOutlined,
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
import { isMockMode } from '../providers/runtimeConfig';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { CreatePlatformScreenDialog } from '../pages/CreatePlatformScreenDialog';
import { ScreenCard } from './ScreenCard';
import { SETTINGS_PARAM, screenPath, standaloneScreenUrl, withSettingsScreen, withoutSettings } from './screenNavigation';
import { DataSourceSettingsDialog } from '../components/DataSourceSettingsDialog';

const loadLocalProvider = () => import('../providers/compositeDataProvider').then((m) => m.compositeDataProvider);

// 驾驶舱数据配置 renders inside the shell-hosted directory document (?screen= URL state),
// lazy-loaded so the bindings chunk stays out of the directory's initial bundle.
const ScreenBindingsView = lazy(() =>
  import('./OpcBindingsPage').then((m) => ({ default: m.ScreenBindings })),
);

export default function ScreenListPage({ request, standaloneBaseUrl, hazardsPanel }: {
  request?: typeof fetch;
  standaloneBaseUrl?: string;
  /** Shell-hosted read-only hazard ledger panel (Float Assistant `./HazardsLedger`). */
  hazardsPanel?: ComponentType;
}) {
  const navigate = useNavigate();
  const localScreens = useEarlyWarningStore((state) => state.screens);
  const [hostedScreens, setHostedScreens] = useState<ScreenSummaryDto[]>([]);
  const isMock = isMockMode;
  const screens = request && !isMock ? hostedScreens : localScreens;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ message: string; signInRequired: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';
  const viewMode = searchParams.get('view') === 'list' ? 'list' : 'grid';
  const hazardsView = searchParams.get('view') === 'hazards';
  const settingsScreenId = searchParams.get(SETTINGS_PARAM) ?? '';

  function updateListParam(key: 'q' | 'view', value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: key === 'q' });
  }

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPlantName, setNewPlantName] = useState('煤制烯烃示范基地');
  const [submitting, setSubmitting] = useState(false);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuTarget, setMenuTarget] = useState<ScreenSummaryDto | null>(null);

  const [renameTarget, setRenameTarget] = useState<ScreenSummaryDto | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<ScreenSummaryDto | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    const loadScreens = async (signal: AbortSignal) => {
      if (request && !isMock) return listPlatformScreens(signal, request);
      const provider = await loadLocalProvider();
      signal.throwIfAborted();
      return provider.listScreens(signal);
    };
    loadScreens(controller.signal)
      .then((loaded) => {
        if (request && !isMock && !controller.signal.aborted) setHostedScreens(loaded);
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
  }, [loadAttempt, request, isMock]);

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

  const statusLabel = (screen: ScreenSummaryDto) => isMock
    ? (screen.status === 'active' ? '运行监测中' : '待命')
    : (screen.status === 'active' ? '已发布' : '未发布');

  const openScreenRoute = (path: string) => {
    if (standaloneBaseUrl) window.location.assign(standaloneScreenUrl(standaloneBaseUrl, path, searchParams));
    else navigate(isMock ? `${path}?source=mock` : path);
  };

  const handleOpenScreen = (screen: ScreenSummaryDto) => openScreenRoute(screenPath(screen.id));

  const handleConfigureBindings = (screen: ScreenSummaryDto) => {
    setSearchParams(withSettingsScreen(searchParams, screen.id));
  };

  const handleSettingsBack = () => {
    setSearchParams(withoutSettings(searchParams), { replace: true });
  };

  const handleMenuOpen = (event: MouseEvent<HTMLElement>, screen: ScreenSummaryDto) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuTarget(screen);
  };

  const handleMenuClose = () => {
    setMenuAnchor(null);
    setMenuTarget(null);
  };

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const [{ listScreenTemplates }, provider] = await Promise.all([import('../screens/registry'), loadLocalProvider()]);
      const tpl = listScreenTemplates()[0];
      await provider.createScreen({
        name: trimmed,
        description: newDescription.trim() || tpl?.description || '工艺过程智能预警驾驶舱',
        plantName: newPlantName.trim() || tpl?.plantName || '煤制烯烃示范基地',
        templateKey: tpl?.templateKey || 'coal-to-olefins',
      });
      setCreateOpen(false);
      setNewName('');
      setNewDescription('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartRename = (screen: ScreenSummaryDto) => {
    handleMenuClose();
    setRenameTarget(screen);
    setRenameValue(screen.name);
  };

  const handleConfirmRename = async () => {
    if (!renameTarget || !renameValue.trim() || submitting) return;
    setSubmitting(true);
    try {
      const provider = await loadLocalProvider();
      await provider.updateScreen(renameTarget.id, { name: renameValue.trim() });
      setRenameTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicate = async (screen: ScreenSummaryDto) => {
    handleMenuClose();
    if (submitting) return;
    setSubmitting(true);
    try {
      const provider = await loadLocalProvider();
      await provider.createScreen({
        name: `${screen.name} (副本)`,
        description: screen.description,
        plantName: screen.plantName,
        templateKey: screen.templateKey,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || submitting) return;
    setSubmitting(true);
    try {
      const provider = await loadLocalProvider();
      await provider.deleteScreen(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const showingGrid = !loadError && filteredScreens.length > 0 && viewMode === 'grid';
  const showingList = !loadError && filteredScreens.length > 0 && viewMode === 'list';

  // The shell-hosted read-only ledger replaces the cockpit directory body;
  // standalone openings keep the directory when no panel is supplied.
  if (hazardsView && hazardsPanel) {
    const HostedHazardsPanel = hazardsPanel;
    return (
      <Suspense
        fallback={
          <div className="ew-route-state">
            <CircularProgress size={28} aria-label="正在加载" />
          </div>
        }
      >
        <HostedHazardsPanel />
      </Suspense>
    );
  }

  // The cockpit data configuration lives in the shell-hosted directory document
  // (?screen=<id>) so it deep-links, refreshes, and backs out like any workspace page.
  if (!isMock && settingsScreenId) {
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
                    onConfigureBindings={!isMock ? handleConfigureBindings : undefined}
                    onMenuOpen={isMock ? handleMenuOpen : undefined}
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
                    <TableCell>{isMock ? '所属工厂' : '根资产 ID'}</TableCell>
                    <TableCell>状态</TableCell>
                    {isMock ? <TableCell>范围</TableCell> : null}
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
                      <TableCell>{isMock ? screen.plantName : screen.rootAssetId ?? '—'}</TableCell>
                      <TableCell>
                        <PlatformStatusIndicator
                          status={screen.status === 'active' ? 'success' : 'neutral'}
                          variant="dot"
                          size="small"
                          label={statusLabel(screen)}
                        />
                      </TableCell>
                      {isMock ? (
                        <TableCell>{screen.zoneCount} 区 · {screen.unitCount} 单元</TableCell>
                      ) : null}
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
                          {!isMock ? (
                            <Tooltip title="驾驶舱数据配置">
                              <IconButton
                                size="small"
                                onClick={() => handleConfigureBindings(screen)}
                                aria-label={`驾驶舱数据配置 · ${screen.name}`}
                              >
                                <TuneOutlined fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          ) : (
                            <Tooltip title="更多操作">
                              <IconButton
                                size="small"
                                onClick={(event) => handleMenuOpen(event, screen)}
                                aria-label={`操作 ${screen.name}`}
                              >
                                <MoreVertOutlined fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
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

      <DataSourceSettingsDialog open={searchParams.get('settings') === 'data-source'} onAppearance={() => navigate('/settings/appearance')} onClose={() => {
        const next = new URLSearchParams(searchParams);
        next.delete('settings');
        setSearchParams(next, { replace: true });
      }} onSelect={(mock) => {
        const next = new URL(window.location.href);
        next.searchParams.delete('settings');
        if (mock) next.searchParams.set('source', 'mock');
        else next.searchParams.delete('source');
        window.location.assign(next.href);
      }} />
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={handleMenuClose}>
        <MenuItem
          onClick={() => {
            if (menuTarget) handleOpenScreen(menuTarget);
            handleMenuClose();
          }}
        >
          <OpenInNewOutlined fontSize="small" sx={{ mr: 1 }} />
          打开驾驶舱
        </MenuItem>
        <MenuItem onClick={() => menuTarget && handleStartRename(menuTarget)}>
          <DriveFileRenameOutline fontSize="small" sx={{ mr: 1 }} />
          重命名
        </MenuItem>
        <MenuItem onClick={() => menuTarget && void handleDuplicate(menuTarget)}>
          <ContentCopyOutlined fontSize="small" sx={{ mr: 1 }} />
          创建副本
        </MenuItem>
        <MenuItem
          onClick={() => {
            setDeleteTarget(menuTarget);
            handleMenuClose();
          }}
          sx={{ color: 'error.main' }}
        >
          <DeleteOutline fontSize="small" sx={{ mr: 1 }} />
          删除
        </MenuItem>
      </Menu>

      {!isMock && createOpen ? (
        <CreatePlatformScreenDialog
          onClose={() => setCreateOpen(false)}
          onCreated={(screenId) => setSearchParams(withSettingsScreen(searchParams, screenId, 'scenes'))}
          request={request}
        />
      ) : null}
      <Dialog open={isMock && createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>新建预警驾驶舱</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              autoFocus
              fullWidth
              size="small"
              label="驾驶舱名称"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label="所属工厂/装置"
              value={newPlantName}
              onChange={(event) => setNewPlantName(event.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              multiline
              rows={2}
              label="说明"
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>取消</Button>
          <Button variant="contained" disableElevation disabled={!newName.trim() || submitting} onClick={() => void handleCreate()}>
            创建
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>重命名驾驶舱</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="驾驶舱名称"
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>取消</Button>
          <Button variant="contained" disableElevation disabled={!renameValue.trim() || submitting} onClick={() => void handleConfirmRename()}>
            保存
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>确认删除</DialogTitle>
        <DialogContent>
          <PlatformText level="body" color="text.primary">
            确定要删除驾驶舱“{deleteTarget?.name}”吗？此操作无法撤销。
          </PlatformText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>取消</Button>
          <Button color="error" variant="contained" disableElevation disabled={submitting} onClick={() => void handleConfirmDelete()}>
            删除
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
