import { useEffect, useState, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EarlyWarningBrand } from '../components/EarlyWarningBrand';
import { CreatePlatformScreenDialog } from './CreatePlatformScreenDialog';
import factoryOverview from '../../assets/factory-overview.webp';
import {
  Button,
  Card,
  CardActionArea,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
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
  Typography,
} from '@mui/material';
import {
  AddOutlined,
  ContentCopyOutlined,
  DeleteOutline,
  DriveFileRenameOutline,
  GridViewOutlined,
  MoreVertOutlined,
  OpenInNewOutlined,
  SearchOutlined,
  ViewListOutlined,
  WarningAmberOutlined, TuneOutlined } from '@mui/icons-material';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { screenRequestError } from '../providers/platformScreens';
import { PlatformSessionRequiredError, startPlatformSignIn } from '../providers/platformSession';
import { getMockPointAllowlist, isStandaloneMock } from '../providers/runtimeConfig';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { listScreenTemplates } from '../screens/registry';

export default function ScreenListPage() {
  const navigate = useNavigate();
  const screens = useEarlyWarningStore((state) => state.screens);
  const isMock = isStandaloneMock;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ message: string; signInRequired: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get('q') ?? '';
  const viewMode = searchParams.get('view') === 'list' ? 'list' : 'grid';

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
    const request = new AbortController();
    setLoading(true);
    setLoadError(null);
    compositeDataProvider
      .listScreens(request.signal)
      .catch((error: unknown) => {
        if (!request.signal.aborted) {
          setLoadError({
            message: screenRequestError(error, '无法读取驾驶舱列表'),
            signInRequired: error instanceof PlatformSessionRequiredError,
          });
        }
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [loadAttempt]);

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

  const handleOpenScreen = (screen: ScreenSummaryDto) => {
    navigate(`/early-warning/screens/${encodeURIComponent(screen.id)}`);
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
      const tpl = listScreenTemplates()[0];
      await compositeDataProvider.createScreen({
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
      await compositeDataProvider.updateScreen(renameTarget.id, { name: renameValue.trim() });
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
      await compositeDataProvider.createScreen({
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
      await compositeDataProvider.deleteScreen(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="ew-directory">
      <header className="ew-directory-bar">
        <EarlyWarningBrand />
      </header>

      <div className="ew-directory-content">
        <div className="ew-directory-heading">
          <div>
            <h1>预警驾驶舱</h1>
            <p>{isMock ? 'Mock 演示' : getMockPointAllowlist().size > 0 ? '联调' : '现场数据'} · {filteredScreens.length} 个驾驶舱</p>
          </div>
          <Stack direction="row" spacing={1}>
            <Button variant="contained" disableElevation startIcon={<AddOutlined />}
              disabled={loading || Boolean(loadError)} onClick={() => setCreateOpen(true)}>
              新建驾驶舱
            </Button>
          </Stack>
        </div>

        <div className="ew-directory-toolbar">
          <TextField
            size="small"
            label="搜索驾驶舱名称或装置"
            value={searchQuery}
            onChange={(e) => updateListParam('q', e.target.value)}
            slotProps={{
              input: {
                startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment>,
              },
            }}
          />
          <ToggleButtonGroup
            size="small"
            value={viewMode}
            exclusive
            onChange={(_, value) => value && updateListParam('view', value === 'list' ? 'list' : '')}
            aria-label="视图切换"
          >
            <ToggleButton value="grid" aria-label="卡片视图"><GridViewOutlined fontSize="small" /></ToggleButton>
            <ToggleButton value="list" aria-label="列表视图"><ViewListOutlined fontSize="small" /></ToggleButton>
          </ToggleButtonGroup>
        </div>

        {loadError && (
          <div className="ew-directory-empty" role="status">
            <span>{loadError.message}</span>
            {loadError.signInRequired ? (
              <Button disabled={connecting} onClick={connectPlatformSession}>连接平台会话</Button>
            ) : (
              <Button onClick={() => setLoadAttempt((attempt) => attempt + 1)}>重试</Button>
            )}
          </div>
        )}
        {loadError ? null : filteredScreens.length === 0 ? (
          <div className="ew-directory-empty" role="status">
            <WarningAmberOutlined />
            {loading ? '正在加载预警驾驶舱列表…' : '暂无匹配的预警驾驶舱'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="ew-directory-grid">
            {filteredScreens.map((screen) => {
              const bindingId = !isMock ? screen.id : undefined;
              return (
              <Card key={screen.id} className="ew-screen-card" variant="outlined" data-testid={`screen-card-${screen.id}`}>
                <CardActionArea onClick={() => handleOpenScreen(screen)} className="ew-screen-open">
                  <div className="ew-screen-preview">
                    <img src={factoryOverview} width="1920" height="914" alt="" />
                    <span className="ew-screen-status" data-active={screen.status === 'active'}>
                      {statusLabel(screen)}
                    </span>
                  </div>
                  <CardContent className="ew-screen-summary">
                    {isMock && <p className="ew-screen-plant">{screen.plantName}</p>}
                    <h2>{screen.name}</h2>
                    <p>{screen.description}</p>
                  </CardContent>
                </CardActionArea>
                <div className="ew-screen-footer">
                  <span>{isMock ? `${screen.zoneCount} 工艺区 · ${screen.unitCount} 核心单元` : `根资产 ${screen.rootAssetId ?? '—'}`}</span>
                  <div className="ew-screen-actions">
                    <Tooltip title="打开驾驶舱">
                      <IconButton size="small" onClick={() => handleOpenScreen(screen)} aria-label="打开驾驶舱">
                        <OpenInNewOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    {bindingId && (
                      <Tooltip title="驾驶舱数据配置">
                        <IconButton
                          size="small"
                          onClick={() => navigate(`/early-warning/screens/${encodeURIComponent(bindingId)}/opc-bindings`)}
                          aria-label={`驾驶舱数据配置 · ${screen.name}`}
                        >
                          <TuneOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    {isMock && <Tooltip title="更多操作">
                      <IconButton
                        size="small"
                        onClick={(e) => handleMenuOpen(e, screen)}
                        aria-label={`操作 ${screen.name}`}
                      >
                        <MoreVertOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>}
                  </div>
                </div>
              </Card>
              );
            })}
          </div>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>驾驶舱名称</TableCell>
                  <TableCell>{isMock ? '所属工厂' : '根资产 ID'}</TableCell>
                  <TableCell>状态</TableCell>
                  {isMock && <TableCell>范围</TableCell>}
                  <TableCell>更新时间</TableCell>
                  <TableCell align="right">操作</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredScreens.map((screen) => (
                  <TableRow key={screen.id} hover data-testid={`screen-card-${screen.id}`}>
                    <TableCell>
                      <Button onClick={() => handleOpenScreen(screen)}>{screen.name}</Button>
                    </TableCell>
                    <TableCell>{isMock ? screen.plantName : screen.rootAssetId}</TableCell>
                    <TableCell>{statusLabel(screen)}</TableCell>
                    {isMock && <TableCell>{screen.zoneCount} 区 · {screen.unitCount} 单元</TableCell>}
                    <TableCell>{new Date(screen.updatedAt).toLocaleString('zh-CN')}</TableCell>
                    <TableCell align="right">
                      {isMock ? (
                        <Tooltip title="更多操作">
                          <IconButton size="small" onClick={(e) => handleMenuOpen(e, screen)} aria-label={`操作 ${screen.name}`}>
                            <MoreVertOutlined fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Button size="small" onClick={() => navigate(`/early-warning/screens/${encodeURIComponent(screen.id)}/opc-bindings`)}>
                          驾驶舱数据配置
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </div>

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

      {!isMock && createOpen && <CreatePlatformScreenDialog onClose={() => setCreateOpen(false)} />}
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
              onChange={(e) => setNewName(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              label="所属工厂/装置"
              value={newPlantName}
              onChange={(e) => setNewPlantName(e.target.value)}
            />
            <TextField
              fullWidth
              size="small"
              multiline
              rows={2}
              label="说明"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>取消</Button>
          <Button variant="contained" disabled={!newName.trim() || submitting} onClick={() => void handleCreate()}>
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
            onChange={(e) => setRenameValue(e.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>取消</Button>
          <Button variant="contained" disabled={!renameValue.trim() || submitting} onClick={() => void handleConfirmRename()}>
            保存
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>确认删除</DialogTitle>
        <DialogContent>
          <Typography>
            确定要删除驾驶舱“{deleteTarget?.name}”吗？此操作无法撤销。
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>取消</Button>
          <Button color="error" variant="contained" disabled={submitting} onClick={() => void handleConfirmDelete()}>
            删除
          </Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}
