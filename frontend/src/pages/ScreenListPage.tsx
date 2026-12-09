import { useEffect, useState, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EarlyWarningBrand } from '../components/EarlyWarningBrand';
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
  WarningAmberOutlined,
} from '@mui/icons-material';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { listScreenTemplates } from '../screens/registry';

export default function ScreenListPage() {
  const navigate = useNavigate();
  const screens = useEarlyWarningStore((state) => state.screens);
  const [loading, setLoading] = useState(false);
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
    let active = true;
    setLoading(true);
    compositeDataProvider
      .listScreens()
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const query = searchQuery.trim().toLowerCase();
  const filteredScreens = screens.filter((screen) =>
    [screen.name, screen.plantName, screen.description].some((text) => text.toLowerCase().includes(query)),
  );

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
            <p>{filteredScreens.length} 个监控大屏</p>
          </div>
          <Button variant="contained" disableElevation startIcon={<AddOutlined />} onClick={() => setCreateOpen(true)}>
            新建驾驶舱
          </Button>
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

        {filteredScreens.length === 0 ? (
          <div className="ew-directory-empty" role="status">
            <WarningAmberOutlined />
            {loading ? '正在加载预警驾驶舱列表…' : '暂无匹配的预警驾驶舱'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="ew-directory-grid">
            {filteredScreens.map((screen) => (
              <Card key={screen.id} className="ew-screen-card" variant="outlined" data-testid={`screen-card-${screen.id}`}>
                <CardActionArea onClick={() => handleOpenScreen(screen)} className="ew-screen-open">
                  <div className="ew-screen-preview">
                    <img src={factoryOverview} width="1920" height="914" alt="" />
                    <span className="ew-screen-status" data-active={screen.status === 'active'}>
                      {screen.status === 'active' ? '运行监测中' : '待命'}
                    </span>
                  </div>
                  <CardContent className="ew-screen-summary">
                    <p className="ew-screen-plant">{screen.plantName}</p>
                    <h2>{screen.name}</h2>
                    <p>{screen.description}</p>
                  </CardContent>
                </CardActionArea>
                <div className="ew-screen-footer">
                  <span>{screen.zoneCount} 工艺区 · {screen.unitCount} 核心单元</span>
                  <div className="ew-screen-actions">
                    <Tooltip title="打开驾驶舱">
                      <IconButton size="small" onClick={() => handleOpenScreen(screen)} aria-label="打开驾驶舱">
                        <OpenInNewOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="更多操作">
                      <IconButton
                        size="small"
                        onClick={(e) => handleMenuOpen(e, screen)}
                        aria-label={`操作 ${screen.name}`}
                      >
                        <MoreVertOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>驾驶舱名称</TableCell>
                  <TableCell>所属工厂</TableCell>
                  <TableCell>状态</TableCell>
                  <TableCell>范围</TableCell>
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
                    <TableCell>{screen.plantName}</TableCell>
                    <TableCell>{screen.status === 'active' ? '运行监测中' : '待命'}</TableCell>
                    <TableCell>{screen.zoneCount} 区 · {screen.unitCount} 单元</TableCell>
                    <TableCell>{new Date(screen.updatedAt).toLocaleString('zh-CN')}</TableCell>
                    <TableCell align="right">
                      <Tooltip title="更多操作">
                        <IconButton size="small" onClick={(e) => handleMenuOpen(e, screen)} aria-label={`操作 ${screen.name}`}>
                          <MoreVertOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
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

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth>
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
