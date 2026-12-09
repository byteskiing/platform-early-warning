import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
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
  useTheme,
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
import {
  PLATFORM_GRID_ROW_HEIGHT,
  PlatformText,
  PlatformTitle,
  PlatformWorkspacePageHeader,
} from '@designer-common/mui-theme';
import type { ScreenSummaryDto } from '../contracts/data-source.contract';
import { compositeDataProvider } from '../providers/compositeDataProvider';
import { useEarlyWarningStore } from '../stores/earlyWarningStore';
import { listScreenTemplates } from '../screens/registry';

export default function ScreenListPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const screens = useEarlyWarningStore((state) => state.screens);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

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

  const templates = useMemo(() => listScreenTemplates(), []);

  const filteredScreens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return screens;
    return screens.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.plantName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q),
    );
  }, [screens, searchQuery]);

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
      const tpl = templates[0];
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
    <Box
      sx={{
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: theme.platform.surface.panel,
      }}
    >
      <PlatformWorkspacePageHeader
        title="工艺智能预警驾驶舱"
        subtitle={`${filteredScreens.length} 个监控大屏`}
        actions={
          <Button
            variant="contained"
            startIcon={<AddOutlined />}
            onClick={() => setCreateOpen(true)}
            sx={{ textTransform: 'none', borderRadius: `${theme.platform.shape.button}px` }}
          >
            新建驾驶舱
          </Button>
        }
      />

      <Box
        sx={{
          px: 3,
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          flexWrap: 'wrap',
          borderBottom: `1px solid ${theme.platform.border.subtle}`,
        }}
      >
        <TextField
          size="small"
          label="搜索驾驶舱名称或装置"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          sx={{ width: 340, maxWidth: '100%' }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchOutlined fontSize="small" />
              </InputAdornment>
            ),
          }}
        />
        <Box sx={{ ml: 'auto' }}>
          <ToggleButtonGroup
            size="small"
            value={viewMode}
            exclusive
            onChange={(_, val) => val && setViewMode(val)}
            aria-label="视图切换"
          >
            <ToggleButton value="grid" aria-label="卡片视图">
              <GridViewOutlined fontSize="small" />
            </ToggleButton>
            <ToggleButton value="list" aria-label="列表视图">
              <ViewListOutlined fontSize="small" />
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 3 }}>
        {filteredScreens.length === 0 ? (
          <Box
            sx={{
              height: 260,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1.5,
              border: `1px dashed ${theme.platform.border.default}`,
              borderRadius: `${theme.platform.shape.card}px`,
            }}
          >
            <WarningAmberOutlined sx={{ fontSize: 36, color: 'text.secondary' }} />
            <PlatformText level="body" sx={{ color: 'text.secondary' }}>
              {loading ? '正在加载预警驾驶舱列表...' : '暂无匹配的预警驾驶舱'}
            </PlatformText>
          </Box>
        ) : viewMode === 'grid' ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: 2.5,
            }}
          >
            {filteredScreens.map((screen) => (
              <Card
                key={screen.id}
                variant="outlined"
                data-testid={`screen-card-${screen.id}`}
                sx={{
                  borderRadius: `${theme.platform.shape.card}px`,
                  borderColor: theme.platform.border.default,
                  bgcolor: theme.platform.surface.panel,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <CardActionArea
                  onClick={() => handleOpenScreen(screen)}
                  sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <Box
                    sx={{
                      height: 118,
                      px: 2.5,
                      py: 2,
                      background: 'linear-gradient(135deg, #091d2e 0%, #0f3049 55%, #071624 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      color: '#e5f4fb',
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Chip
                        size="small"
                        label={screen.status === 'active' ? '运行监测中' : '待命'}
                        sx={{
                          height: 22,
                          bgcolor: screen.status === 'active' ? 'rgba(22, 199, 165, 0.2)' : 'rgba(127, 145, 161, 0.2)',
                          color: screen.status === 'active' ? '#49e2c1' : '#b8c8d4',
                        }}
                      />
                      <PlatformText level="helper" sx={{ color: '#9cc4d8' }}>
                        {screen.plantName}
                      </PlatformText>
                    </Stack>
                    <Stack direction="row" spacing={2}>
                      <PlatformText level="helper" sx={{ color: '#8ad8ef' }}>
                        工艺区 {screen.zoneCount}
                      </PlatformText>
                      <PlatformText level="helper" sx={{ color: '#8ad8ef' }}>
                        核心单元 {screen.unitCount}
                      </PlatformText>
                    </Stack>
                  </Box>
                  <CardContent sx={{ flex: 1, width: '100%', pb: 1.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                      <PlatformTitle level="sm" sx={{ mb: 0.5 }}>
                        {screen.name}
                      </PlatformTitle>
                    </Stack>
                    <PlatformText
                      level="compact"
                      sx={{
                        color: 'text.secondary',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {screen.description}
                    </PlatformText>
                  </CardContent>
                </CardActionArea>
                <Box
                  sx={{
                    px: 2,
                    py: 1,
                    borderTop: `1px solid ${theme.platform.border.subtle}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <PlatformText level="helper" sx={{ color: 'text.secondary' }}>
                    更新于 {new Date(screen.updatedAt).toLocaleString('zh-CN')}
                  </PlatformText>
                  <Stack direction="row" spacing={0.5} alignItems="center">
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
                  </Stack>
                </Box>
              </Card>
            ))}
          </Box>
        ) : (
          <TableContainer
            component={Paper}
            variant="outlined"
            sx={{ borderRadius: `${theme.platform.shape.card}px`, borderColor: theme.platform.border.default }}
          >
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: theme.platform.surface.panelSubtle }}>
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
                  <TableRow
                    key={screen.id}
                    hover
                    data-testid={`screen-card-${screen.id}`}
                    sx={{ height: PLATFORM_GRID_ROW_HEIGHT, cursor: 'pointer' }}
                    onClick={() => handleOpenScreen(screen)}
                  >
                    <TableCell>
                      <PlatformText level="listItem">{screen.name}</PlatformText>
                    </TableCell>
                    <TableCell>
                      <PlatformText level="compact" sx={{ color: 'text.secondary' }}>
                        {screen.plantName}
                      </PlatformText>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={screen.status === 'active' ? '运行监测中' : '待命'}
                        color={screen.status === 'active' ? 'success' : 'default'}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      <PlatformText level="compact">
                        {screen.zoneCount} 区 · {screen.unitCount} 单元
                      </PlatformText>
                    </TableCell>
                    <TableCell>
                      <PlatformText level="helper" sx={{ color: 'text.secondary' }}>
                        {new Date(screen.updatedAt).toLocaleString('zh-CN')}
                      </PlatformText>
                    </TableCell>
                    <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                      <Tooltip title="打开驾驶舱">
                        <IconButton size="small" onClick={() => handleOpenScreen(screen)} aria-label="打开驾驶舱">
                          <OpenInNewOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="更多操作">
                        <IconButton size="small" onClick={(e) => handleMenuOpen(e, screen)} aria-label="更多操作">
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
      </Box>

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
          <PlatformText level="body">
            确定要删除驾驶舱“{deleteTarget?.name}”吗？此操作无法撤销。
          </PlatformText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)}>取消</Button>
          <Button color="error" variant="contained" disabled={submitting} onClick={() => void handleConfirmDelete()}>
            删除
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
