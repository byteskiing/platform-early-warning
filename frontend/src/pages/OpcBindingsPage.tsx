import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Divider, IconButton, InputAdornment, MenuItem, Paper, Stack,
  TablePagination, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  ArrowBackOutlined, CloseOutlined, DownloadOutlined, OpenInNewOutlined, RefreshOutlined, SearchOutlined,
  SettingsOutlined, TuneOutlined, UploadOutlined,
} from '@mui/icons-material';
import type { BindingImportPreview, ImportRequirement } from '../providers/generated/early-warning-api-client';
import {
  applyBindingImport, downloadBindingTemplate, getBindingImport, platformBindings, previewBindingImport,
  restoreBindingImport, screenRequestError,
} from '../providers/platformScreens';
import { BindingDiffTable, BindingRequirementsTable, bindingStatus, bindingStatusColor } from './BindingTables';
import { OpcBindingSectionNavigation } from './OpcBindingSectionNavigation';
import { PointBindingDialog } from './PointBindingDialog';
import { ScreenSceneConfiguration } from './ScreenSceneConfiguration';
import { sceneDisplayName } from '../screens/coal-to-olefins/points';
import { SETTINGS_STATE_PARAMS, screenPath } from '../workspace/screenNavigation';

const statusLabels = {
  all: '全部',
  scene_unbound: '待映射',
  parameter_missing: '模板缺项',
  unbound: '待绑 Tag',
  bound: '已绑定',
  issue: '其他异常',
} as const;

type StatusFilter = keyof typeof statusLabels;
const pageSizes = [10, 25, 50, 100];
const pageActionLabels = { first: '第一页', previous: '上一页', next: '下一页', last: '最后一页' };

function normalizeStatusFilter(value: string | null): StatusFilter {
  return value && Object.prototype.hasOwnProperty.call(statusLabels, value) ? value as StatusFilter : 'all';
}

function rowStatus(status?: string | null): Exclude<StatusFilter, 'all'> {
  switch (status) {
    case 'scene_unbound':
    case 'parameter_missing':
    case 'bound':
    case 'unbound':
      return status;
    default:
      return 'issue';
  }
}

export interface ScreenBindingsProps {
  screenId: string;
  /** Shell-hosted embeds inject the shell's authenticated fetch; standalone callers keep the EW session. */
  request?: typeof fetch;
  screenName?: string;
  /** Full-page cockpit URL rendered as a secondary header action in embedded mode. */
  cockpitHref?: string;
  /** When set, the page is embedded in the shell-hosted directory and 返回 exits to the directory. */
  onBack?: () => void;
}

export default function OpcBindingsPage() {
  const { screenId = '' } = useParams<{ screenId: string }>();
  return <ScreenBindings key={screenId} screenId={screenId} />;
}

export function ScreenBindings({ screenId, request, screenName, cockpitHref, onBack }: ScreenBindingsProps) {
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const activeLocation = useRef<string | undefined>(locationKey);
  useEffect(() => {
    activeLocation.current = locationKey;
    return () => { activeLocation.current = undefined; };
  }, [locationKey]);
  const section = params.get('section') || '';
  const statusFilter = normalizeStatusFilter(params.get('status'));
  const search = params.get('pq') || '';
  const batch = params.get('batch') || '';
  const showScenes = params.get('tab') === 'scenes';
  const focusScene = params.get('scene') || '';
  const [sceneDirty, setSceneDirty] = useState(false);
  const [scenePublishing, setScenePublishing] = useState(false);
  useEffect(() => {
    if (!showScenes || (!sceneDirty && !scenePublishing)) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [sceneDirty, scenePublishing, showScenes]);
  const [point, setPoint] = useState<ImportRequirement | null>(null);
  const [pointRevision, setPointRevision] = useState('');
  const [preview, setPreview] = useState<BindingImportPreview | null>(null);
  const [rawSelectedKeys, setRawSelectedKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const client = useQueryClient();
  const requirementsKey = ['early-warning-binding-requirements', screenId];
  const receiptKey = ['early-warning-binding-batch', screenId, batch];
  const inventory = useQuery({
    queryKey: requirementsKey, queryFn: ({ signal }) => platformBindings(request).requirements(screenId, signal),
    retry: false,
  });
  const receipt = useQuery({
    queryKey: receiptKey, queryFn: () => getBindingImport(screenId, batch, request),
    enabled: Boolean(batch) && !showScenes, retry: false,
  });

  const allRows = inventory.data?.rows ?? [];
  const sectionNames = inventory.data?.sections ?? {};
  const sections = useMemo(
    () => Object.keys(sectionNames).filter((key) => allRows.some((row) => row.section === key || row.usedSections?.includes(key))),
    [allRows, sectionNames],
  );
  const sectionOptions = [
    { key: '', label: '全部分区' },
    ...sections.map((key) => ({ key, label: sectionNames[key] })),
  ];
  if (section && !sections.includes(section)) {
    sectionOptions.push({ key: section, label: sectionNames[section] || section });
  }

  const sceneKeys = useMemo(() => [...new Set(allRows.flatMap((row) => row.sceneKeys ?? []))].sort(), [allRows]);
  const sceneLabels = useMemo(() => new Map(allRows.flatMap((row) =>
    row.sceneKeys?.length === 1 && row.sceneLabel ? [[row.sceneKeys[0], row.sceneLabel] as const] : [])), [allRows]);
  const unmappedRows = allRows.filter((row) => row.status === 'scene_unbound');
  const unmappedScenes = new Set(unmappedRows.flatMap((row) => row.sceneKeys ?? []));
  const needle = search.trim().toLowerCase();
  const scopedRows = useMemo(() => allRows.filter((row) => (
    (!focusScene || row.sceneKeys?.includes(focusScene)) &&
    (!section || row.section === section || row.usedSections?.includes(section)) &&
    (!needle || [row.label, row.sceneLabel, row.parameterKey, row.assetPath, row.currentTagName,
      ...(row.sceneKeys ?? []).flatMap((key) => [key, sceneDisplayName(key)])]
      .some((value) => value?.toLowerCase().includes(needle)))
  )), [allRows, focusScene, section, needle]);
  const counts = useMemo(() => {
    const groups = { all: scopedRows.length, scene_unbound: 0, parameter_missing: 0, bound: 0, unbound: 0, issue: 0 };
    for (const row of scopedRows) groups[rowStatus(row.status)]++;
    return groups;
  }, [scopedRows]);
  const rows = useMemo(() => scopedRows.filter((row) => statusFilter === 'all' || rowStatus(row.status) === statusFilter),
    [scopedRows, statusFilter]);
  const pageParam = params.get('page');
  const pageSizeParam = params.get('pageSize');
  const requestedPage = Number(pageParam ?? 1);
  const requestedPageSize = Number(pageSizeParam);
  const pageSize = pageSizes.includes(requestedPageSize) ? requestedPageSize : pageSizes[0];
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(requestedPage, lastPage)) : 1;
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showScenes || !inventory.data) return;
    const correctPage = pageParam !== null && pageParam !== String(page);
    const correctPageSize = pageSizeParam !== null && pageSizeParam !== String(pageSize);
    if (!correctPage && !correctPageSize) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (correctPage) next.set('page', String(page));
      if (correctPageSize) next.set('pageSize', String(pageSize));
      return next;
    }, { replace: true });
  }, [inventory.data, page, pageParam, pageSize, pageSizeParam, setParams, showScenes]);

  useEffect(() => {
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
  }, [page, pageSize, focusScene, section, statusFilter, needle]);

  const hasFilters = Boolean(focusScene || section || statusFilter !== 'all' || needle);
  const validReferenceKeys = useMemo(
    () => new Set(allRows.map((row) => row.referenceKey).filter((key): key is string => Boolean(key))),
    [allRows],
  );
  const selectedKeys = useMemo(
    () => rawSelectedKeys.filter((key) => validReferenceKeys.has(key)),
    [rawSelectedKeys, validReferenceKeys],
  );

  function toggleSelect(referenceKey: string) {
    setRawSelectedKeys((current) => {
      const valid = current.filter((key) => validReferenceKeys.has(key));
      return valid.includes(referenceKey) ? valid.filter((key) => key !== referenceKey) : [...valid, referenceKey];
    });
  }
  function toggleSelectAll(visibleKeys: string[], checked: boolean) {
    setRawSelectedKeys((current) => {
      const next = new Set(current.filter((key) => validReferenceKeys.has(key)));
      for (const key of visibleKeys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return Array.from(next);
    });
  }

  function changeParam(name: string, value?: string | null, replace = false) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      if (name === 'scene' || name === 'status' || name === 'pq' || name === 'pageSize') next.delete('page');
      return next;
    }, { replace });
  }
  function canLeaveScene() {
    if (!showScenes) return true;
    if (scenePublishing) return false;
    if (!sceneDirty) return true;
    if (!window.confirm('放弃尚未保存的场景映射？')) return false;
    client.removeQueries({ queryKey: ['early-warning-scene-edits', screenId] });
    return true;
  }

  function openView(nextView: 'bindings' | 'scenes', sceneKey?: string, unmappedOnly = false) {
    if (!canLeaveScene()) return;
    setSceneDirty(false);
    setError('');
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', nextView);
      if (sceneKey) next.set('scene', sceneKey);
      else next.delete('scene');
      if (unmappedOnly) next.set('scope', 'unmapped');
      else next.delete('scope');
      if (sceneKey !== (current.get('scene') || undefined)) next.delete('page');
      return next;
    });
  }

  function openScenePoints(sceneKey?: string, status: 'all' | 'unbound' = 'all') {
    setPreview(null);
    setSceneDirty(false);
    setError('');
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', 'bindings');
      if (sceneKey) next.set('scene', sceneKey);
      else next.delete('scene');
      next.delete('scope');
      next.delete('section');
      next.delete('pq');
      next.delete('page');
      if (status === 'unbound') next.set('status', 'unbound');
      else next.delete('status');
      next.delete('batch');
      return next;
    });
  }

  async function showPublishedPoints(sceneKey?: string) {
    const refreshed = await inventory.refetch();
    if (activeLocation.current !== locationKey) return;
    const hasPending = refreshed.isSuccess && sceneKey && refreshed.data.rows?.some(
      (row) => row.status === 'unbound' && row.sceneKeys?.includes(sceneKey),
    );
    setScenePublishing(false);
    openScenePoints(sceneKey, hasPending ? 'unbound' : 'all');
  }

  function clearFilters() {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', 'bindings');
      next.delete('scene');
      next.delete('section');
      next.delete('status');
      next.delete('pq');
      next.delete('page');
      return next;
    }, { replace: true });
  }
  function refreshBindings() {
    return Promise.all([
      client.invalidateQueries({ queryKey: requirementsKey }),
      client.invalidateQueries({ queryKey: ['early-warning-runtime', screenId] }),
    ]);
  }
  function closeBatch() {
    setPreview(null);
    changeParam('batch', null, true);
  }
  function receivePreview(result: BindingImportPreview) {
    setPreview(result);
    changeParam('batch', result.batchId, true);
    setPoint(null);
  }
  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try { await work(); }
    catch (cause) { setError(screenRequestError(cause, fallback)); }
    finally { setBusy(false); }
  }
  function upload(file: File) {
    // Drop the previous file's batch before parsing its replacement, including on HTTP failure.
    closeBatch();
    void run(async () => receivePreview(await previewBindingImport(screenId, file, request)), '无法解析工作簿，请重新导出点位表');
  }
  function download(keys?: readonly string[]) {
    const targetKeys = keys?.length ? keys : undefined;
    void run(async () => {
      const response = await downloadBindingTemplate(screenId, targetKeys, undefined, request);
      if (!response.ok) {
        if (response.status === 401) throw new Error('平台会话已失效，请重新登录');
        if (response.status === 403) throw new Error('当前账号没有导出点位表的权限');
        throw new Error('导出点位表失败（HTTP ' + response.status + '）');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = targetKeys ? 'opc-parameter-bindings-selected.xlsx' : 'opc-parameter-bindings.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }, '无法导出点位表');
  }
  function apply() {
    void run(async () => {
      try {
        await client.cancelQueries({ queryKey: receiptKey, exact: true });
        const result = await applyBindingImport(screenId, batch, request);
        client.setQueryData(receiptKey, result);
        setPreview(null);
        await refreshBindings();
      } catch (cause) {
        // An interrupted response can follow a successful apply. Fetch its authoritative receipt.
        const checked = await receipt.refetch();
        if (checked.data?.status === 'applied') {
          setPreview(null);
          await refreshBindings();
          return;
        }
        throw cause;
      }
    }, '应用失败，请查看批次状态');
  }

  const matchingPreview = (preview?.batchId ?? '') === batch ? preview : null;
  const status = receipt.data?.status;
  const canApply = status ? status === 'previewed'
    : Boolean(matchingPreview?.batchId && matchingPreview.batchId === batch);
  const showBatch = Boolean(batch || matchingPreview);
  const diff = status === 'applied' ? receipt.data?.rows : matchingPreview?.rows ?? receipt.data?.rows;
  const diffPassCount = diff ? diff.filter((row) => !row.issueCode).length : 0;
  const diffIssueCount = diff ? diff.length - diffPassCount : 0;
  const hasBindingsState = SETTINGS_STATE_PARAMS.some((key) => params.has(key));
  if (!hasBindingsState && params.get('tab') !== 'scenes' && allRows.length > 0 && unmappedRows.length === allRows.length) {
    const next = new URLSearchParams(params);
    next.set('tab', 'scenes');
    return <Navigate replace to={{ search: `?${next}` }} />;
  }

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box
        component="header"
        sx={{
          px: 1.5,
          py: 1.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          flexShrink: 0,
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
          <Stack direction="row" alignItems="center" spacing={1.25}>
            {onBack ? (
              <Button
                size="small"
                onClick={() => { if (canLeaveScene()) onBack(); }}
                disabled={showScenes && scenePublishing}
                startIcon={<ArrowBackOutlined fontSize="small" />}
              >
                返回
              </Button>
            ) : (
              <Button
                size="small"
                component={Link}
                to={{ pathname: screenPath(screenId), search: params.has('list') ? `?${new URLSearchParams({ list: params.get('list') ?? '' })}` : '' }}
                disabled={showScenes && scenePublishing}
                onClick={(event) => { if (!canLeaveScene()) event.preventDefault(); }}
                startIcon={<ArrowBackOutlined fontSize="small" />}
              >
                返回驾驶舱
              </Button>
            )}
            <Divider orientation="vertical" flexItem sx={{ my: 0.5 }} />
            <Typography variant="h6" component="h1" sx={{ fontSize: '1.05rem', fontWeight: 500, lineHeight: 1.2 }}>
              驾驶舱数据配置{screenName ? ` · ${screenName}` : ''}
            </Typography>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={1}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={showScenes ? 'scenes' : 'bindings'}
              onChange={(_, value) => { if (value) openView(value, focusScene); }}
              aria-label="配置视图切换"
            >
              <ToggleButton value="scenes" disabled={busy || (showScenes && scenePublishing)} sx={{ px: 1.5, py: 0.5, gap: 0.75 }}>
                <SettingsOutlined fontSize="small" />
                场景映射
              </ToggleButton>
              <ToggleButton value="bindings" disabled={busy || (showScenes && scenePublishing)} sx={{ px: 1.5, py: 0.5, gap: 0.75 }}>
                <TuneOutlined fontSize="small" />
                点位绑定
              </ToggleButton>
            </ToggleButtonGroup>
            {cockpitHref ? (
              <Button size="small" component="a" href={cockpitHref} startIcon={<OpenInNewOutlined fontSize="small" />}>
                打开驾驶舱
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </Box>

      <Stack component="main" sx={{ flex: 1, minHeight: 0, overflow: 'auto', bgcolor: 'background.paper' }}>
        {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}

        {showScenes ? (
          <ScreenSceneConfiguration
            screenId={screenId}
            request={request}
            highlightScene={focusScene}
            unmappedOnly={params.get('scope') === 'unmapped'}
            onShowAllScenes={() => changeParam('scope', null)}
            requirements={inventory.data?.rows}
            onDirtyChange={setSceneDirty}
            onPublishingChange={setScenePublishing}
            onViewPoints={(sceneKey) => { if (canLeaveScene()) openScenePoints(sceneKey); }}
            onPublished={showPublishedPoints}
          />
        ) : (
          <>
            {inventory.data && (
              <Stack
                direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap"
                sx={{ px: 1.5, py: 1, flexShrink: 0, borderBottom: 1, borderColor: 'divider' }}
              >
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={statusFilter}
                  onChange={(_, value: StatusFilter | null) => {
                    if (value) changeParam('status', value === 'all' ? null : value);
                  }}
                  aria-label="点位任务筛选"
                  sx={{ flexWrap: 'wrap' }}
                >
                  {(Object.keys(statusLabels) as StatusFilter[]).map((key) => (
                    <ToggleButton key={key} value={key} sx={{ px: 1.25, py: 0.5 }}>
                      {statusLabels[key]} ({counts[key]})
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                {unmappedScenes.size > 0 && (
                  <Button size="small" disabled={busy} onClick={() => openView('scenes', undefined, true)}>
                    映射 {unmappedScenes.size} 个场景（影响 {unmappedRows.length} 项）
                  </Button>
                )}
              </Stack>
            )}

            <Box sx={(theme) => ({
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: `${theme.spacing(30)} minmax(0, 1fr)` },
              gridTemplateRows: { xs: 'auto minmax(0, 1fr)', lg: 'minmax(0, 1fr)' },
            })}>
              <OpcBindingSectionNavigation options={sectionOptions} />
              <Stack sx={{ minWidth: 0 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap"
                  sx={{ px: 1.5, py: 1.25, flexShrink: 0, borderBottom: 1, borderColor: 'divider' }}>
                  <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap" sx={{ flex: '1 1 auto', minWidth: 0 }}>
                    <TextField
                      size="small"
                      select
                      label="场景"
                      value={focusScene}
                      sx={{ minWidth: 126 }}
                      onChange={(event) => changeParam('scene', event.target.value || null)}
                      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
                    >
                      <MenuItem value="">全部场景</MenuItem>
                      {focusScene && !sceneKeys.includes(focusScene) && <MenuItem value={focusScene}>{focusScene}</MenuItem>}
                      {sceneKeys.map((key) => <MenuItem key={key} value={key}>{sceneLabels.get(key) ?? sceneDisplayName(key)}</MenuItem>)}
                    </TextField>
                    <TextField
                      size="small"
                      placeholder="搜索参数、场景、资产或 Tag"
                      value={search}
                      sx={{ flex: '1 1 160px', minWidth: 0, maxWidth: 280 }}
                      onChange={(event) => changeParam('pq', event.target.value || null, true)}
                      slotProps={{
                        htmlInput: { 'aria-label': '搜索参数、场景、资产或 Tag' },
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <SearchOutlined fontSize="small" sx={{ color: 'text.secondary' }} />
                            </InputAdornment>
                          ),
                          endAdornment: search ? (
                            <InputAdornment position="end">
                              <IconButton size="small" aria-label="清空搜索" onClick={() => changeParam('pq', null, true)}>
                                <CloseOutlined fontSize="small" />
                              </IconButton>
                            </InputAdornment>
                          ) : undefined,
                        },
                      }}
                    />

                    <Typography role="status" variant="caption" color="text.secondary">
                      {hasFilters ? `匹配 ${rows.length} / ${allRows.length} 项` : ''}
                    </Typography>
                    {hasFilters && <Button size="small" onClick={clearFilters}>重置筛选</Button>}
                  </Stack>

                  <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                    {selectedKeys.length > 0 && (
                      <>
                        <Typography variant="body2" color="primary.main" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                          已选 {selectedKeys.length} 项
                        </Typography>
                        <Button size="small" disabled={busy} onClick={() => setRawSelectedKeys([])}>
                          取消选择
                        </Button>
                      </>
                    )}
                    <Tooltip title="刷新清单">
                      <span>
                        <IconButton
                          size="small"
                          aria-label="刷新清单"
                          disabled={busy || inventory.isFetching}
                          onClick={() => void inventory.refetch()}
                          sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1 }}
                        >
                          <RefreshOutlined fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<DownloadOutlined fontSize="small" />}
                      disabled={busy}
                      onClick={() => download(selectedKeys.length > 0 ? selectedKeys : undefined)}
                    >
                      {selectedKeys.length > 0 ? `导出所选点位表（${selectedKeys.length} 项）` : '导出全部点位表（Excel）'}
                    </Button>
                    <Button
                      variant="contained"
                      disableElevation
                      size="small"
                      startIcon={<UploadOutlined fontSize="small" />}
                      component="label"
                      role={undefined}
                      tabIndex={-1}
                      disabled={busy}
                      sx={{ '&:focus-within': { outline: '2px solid currentColor', outlineOffset: 2 } }}
                    >
                      导入点位表
                      <input
                        type="file"
                        accept=".xlsx"
                        disabled={busy}
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          if (file) upload(file);
                        }}
                      />
                    </Button>
                  </Stack>
                </Stack>

                {showBatch && (
                  <Paper
                    component="section"
                    variant="outlined"
                    sx={{
                      p: 2,
                      m: 1.5,
                      flexShrink: 0,
                      borderColor: 'divider',
                      borderLeftWidth: 3,
                      borderLeftColor: bindingStatusColor(status || (matchingPreview ? 'previewed' : undefined)),
                    }}
                  >
                    <Stack spacing={1.5}>
                      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
                        <Stack direction="row" alignItems="center" spacing={1.25} flexWrap="wrap">
                          <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 500 }}>
                            {batch ? '绑定批次' : '导入预览'}
                          </Typography>
                          {batch && (
                            <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', overflowWrap: 'anywhere' }}>
                              {batch}
                            </Typography>
                          )}
                          <Typography variant="body2" sx={{ color: bindingStatusColor(status || (matchingPreview ? 'previewed' : undefined)) }}>
                            {status ? bindingStatus(status) : matchingPreview ? '待应用' : '查询批次状态'}
                          </Typography>
                          {diff && diff.length > 0 && (
                            <Typography variant="caption" color="text.secondary">
                              共 {diff.length} 项（通过 {diffPassCount}{diffIssueCount > 0 ? ` · 未通过 ${diffIssueCount}` : ''}）
                            </Typography>
                          )}
                        </Stack>
                        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
                          {batch && (
                            <Button size="small" disabled={busy || receipt.isFetching} onClick={() => void receipt.refetch()}>
                              查询批次
                            </Button>
                          )}
                          {status === 'applied' && (
                            <Button
                              size="small"
                              variant="outlined"
                              disabled={busy}
              onClick={() => void run(
                async () => receivePreview(await restoreBindingImport(screenId, batch, request)),
                '无法生成回退预览',
              )}
                            >
                              预览回退
                            </Button>
                          )}
                          {canApply && (
                            <Button size="small" variant="contained" disableElevation disabled={busy} onClick={apply}>
                              应用绑定
                            </Button>
                          )}
                          <Button size="small" color="inherit" disabled={busy} onClick={closeBatch}>关闭</Button>
                        </Stack>
                      </Stack>
                      {receipt.isError && <Alert severity="error">{screenRequestError(receipt.error, '无法查询批次状态')}</Alert>}
                      {canApply && (
                        <Typography variant="body2" color="text.secondary">
                          应用后，引用这些 Equipment 参数的驾驶舱将立即使用新绑定。
                        </Typography>
                      )}
                      {diff && <BindingDiffTable rows={diff} />}
                    </Stack>
                  </Paper>
                )}

                {inventory.isError && <Alert severity="error">{screenRequestError(inventory.error, '无法读取绑定清单')}</Alert>}
                {inventory.isPending && <Typography role="status" color="text.secondary" sx={{ p: 1.5 }}>正在读取绑定清单…</Typography>}
                {inventory.data && <>
                  <BindingRequirementsTable
                    scrollRef={tableScrollRef}
                    rows={pageRows}
                    sectionNames={sectionNames}
                    disabled={busy}
                    hasFilters={hasFilters}
                    selectedKeys={selectedKeys}
                    onToggleSelect={toggleSelect}
                    onToggleSelectAll={toggleSelectAll}
                    onClearFilters={clearFilters}
                    onConfigureScene={(sceneKey) => openView('scenes', sceneKey)}
                    onEdit={(row) => {
                      setError('');
                      closeBatch();
                      setPointRevision(inventory.data.bindingRevision!);
                      setPoint(row);
                    }}
                  />
                  <TablePagination
                    component="nav"
                    aria-label="点位分页"
                    count={rows.length}
                    page={page - 1}
                    rowsPerPage={pageSize}
                    rowsPerPageOptions={pageSizes}
                    labelRowsPerPage="每页行数"
                    labelDisplayedRows={({ from, to, count }) => count ? `${from}–${to} / 共 ${count} 项` : '共 0 项'}
                    getItemAriaLabel={(type) => pageActionLabels[type]}
                    onPageChange={(_, nextPage) => changeParam('page', String(nextPage + 1))}
                    onRowsPerPageChange={(event) => changeParam('pageSize', event.target.value)}
                    slotProps={{
                      displayedRows: { role: 'status' },
                      spacer: { sx: { display: 'none' } },
                    }}
                    sx={{
                      flexShrink: 0,
                      borderTop: 1,
                      borderBottom: 0,
                      borderColor: 'divider',
                      '& .MuiTablePagination-toolbar': {
                        px: 1.5, minHeight: 44, flexWrap: 'wrap', justifyContent: 'flex-end', gap: 1,
                      },
                      '& .MuiTablePagination-input': { mx: 0 },
                      '& .MuiTablePagination-actions': { ml: 0 },
                      '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': { my: 0 },
                    }}
                  />
                </>}
              </Stack>
            </Box>
          </>
        )}

        {point && (
          <PointBindingDialog
            screenId={screenId}
            request={request}
            point={point}
            bindingRevision={pointRevision}
            onClose={() => setPoint(null)}
            onPreview={receivePreview}
          />
        )}
      </Stack>
    </Box>
  );
}
