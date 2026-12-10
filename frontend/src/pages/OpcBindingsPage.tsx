import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Divider, IconButton, InputAdornment, LinearProgress, Paper, Stack,
  TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import {
  ArrowBackOutlined, CloseOutlined, DownloadOutlined, RefreshOutlined, SearchOutlined,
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

type StatusFilter = 'all' | 'bound' | 'unbound' | 'issue';

function normalizeStatusFilter(value: string | null): StatusFilter {
  if (value === 'bound' || value === 'unbound' || value === 'issue') return value;
  return 'all';
}

function isIssueStatus(status?: string | null) {
  return status !== 'bound' && status !== 'unbound';
}

export default function OpcBindingsPage() {
  const { screenId = '' } = useParams<{ screenId: string }>();
  return <ScreenBindings key={screenId} screenId={screenId} />;
}

function ScreenBindings({ screenId }: { screenId: string }) {
  const [params, setParams] = useSearchParams();
  const section = params.get('section') || '';
  const statusFilter = normalizeStatusFilter(params.get('status'));
  const search = params.get('q') || '';
  const batch = params.get('batch') || '';
  const showScenes = params.get('view') === 'scenes';
  const focusScene = params.get('scene') || '';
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
    queryKey: requirementsKey, queryFn: ({ signal }) => platformBindings().requirements(screenId, signal),
    enabled: !showScenes, retry: false,
  });
  const receipt = useQuery({
    queryKey: receiptKey, queryFn: () => getBindingImport(screenId, batch),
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

  const counts = useMemo(() => {
    let bound = 0;
    let unbound = 0;
    let issue = 0;
    const unconfiguredScenes = new Set<string>();
    for (const row of allRows) {
      if (row.status === 'bound') bound += 1;
      else if (row.status === 'unbound') unbound += 1;
      else {
        issue += 1;
        if (row.status === 'scene_unbound') {
          for (const key of row.sceneKeys ?? []) unconfiguredScenes.add(key);
        }
      }
    }
    return { total: allRows.length, bound, unbound, issue, unconfiguredSceneCount: unconfiguredScenes.size };
  }, [allRows]);

  const needle = search.trim().toLowerCase();
  const rows = useMemo(() => allRows.filter((row) => (
    (!section || row.section === section || row.usedSections?.includes(section)) &&
    (statusFilter === 'bound' ? row.status === 'bound'
      : statusFilter === 'unbound' ? row.status === 'unbound'
      : statusFilter === 'issue' ? isIssueStatus(row.status) : true) &&
    (!needle || [row.label, row.parameterKey, row.assetPath, row.currentTagName, ...row.sceneKeys ?? []]
      .some((value) => value?.toLowerCase().includes(needle)))
  )), [allRows, section, statusFilter, needle]);

  const hasFilters = Boolean(section || statusFilter !== 'all' || needle);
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
      return next;
    }, { replace });
  }
  function openView(nextView: 'bindings' | 'scenes', sceneKey?: string) {
    setError('');
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (nextView === 'scenes') {
        next.set('view', 'scenes');
        if (sceneKey) next.set('scene', sceneKey);
        else next.delete('scene');
      } else {
        next.delete('view');
        next.delete('scene');
      }
      return next;
    });
  }
  function clearFilters() {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('section');
      next.delete('status');
      next.delete('q');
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
    void run(async () => receivePreview(await previewBindingImport(screenId, file)), '无法解析工作簿，请重新下载模板');
  }
  function download(keys?: readonly string[]) {
    const targetKeys = keys?.length ? keys : undefined;
    void run(async () => {
      const response = await downloadBindingTemplate(screenId, targetKeys);
      if (!response.ok) {
        if (response.status === 401) throw new Error('平台会话已失效，请重新登录');
        if (response.status === 403) throw new Error('当前账号没有导出绑定模板的权限');
        throw new Error('下载点位模板失败（HTTP ' + response.status + '）');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = targetKeys ? 'opc-parameter-bindings-selected.xlsx' : 'opc-parameter-bindings.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }, '无法下载点位模板');
  }
  function apply() {
    void run(async () => {
      try {
        await client.cancelQueries({ queryKey: receiptKey, exact: true });
        const result = await applyBindingImport(screenId, batch);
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
  const boundPercent = counts.total > 0 ? Math.round((counts.bound / counts.total) * 100) : 0;

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: '#071521' }}>
      <Box
        component="header"
        sx={{
          px: { xs: 1.5, sm: 3 },
          py: 1.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          flexShrink: 0,
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap" sx={{ maxWidth: 1600, mx: 'auto' }}>
          <Stack direction="row" alignItems="center" spacing={1.25}>
            <Button
              size="small"
              component={Link}
              to={'/early-warning/screens/' + encodeURIComponent(screenId)}
              startIcon={<ArrowBackOutlined fontSize="small" />}
            >
              返回驾驶舱
            </Button>
            <Divider orientation="vertical" flexItem sx={{ my: 0.5 }} />
            <Typography variant="h6" component="h1" sx={{ fontSize: '1.05rem', fontWeight: 500, lineHeight: 1.2 }}>
              点位配置
            </Typography>
          </Stack>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={showScenes ? 'scenes' : 'bindings'}
            onChange={(_, value) => { if (value) openView(value); }}
            aria-label="配置视图切换"
          >
            <ToggleButton value="bindings" disabled={busy} sx={{ px: 1.5, py: 0.5, gap: 0.75 }}>
              <TuneOutlined fontSize="small" />
              点位维护
            </ToggleButton>
            <ToggleButton value="scenes" disabled={busy} sx={{ px: 1.5, py: 0.5, gap: 0.75 }}>
              <SettingsOutlined fontSize="small" />
              场景配置
              {!showScenes && counts.unconfiguredSceneCount > 0 && (
                <Box
                  component="span"
                  sx={{
                    ml: 0.25,
                    px: 0.75,
                    borderRadius: 1,
                    bgcolor: 'rgba(255, 167, 38, 0.16)',
                    color: 'warning.main',
                    fontSize: '0.75rem',
                    lineHeight: 1.4,
                  }}
                >
                  {counts.unconfiguredSceneCount}
                </Box>
              )}
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, overflow: 'auto', px: { xs: 1.5, sm: 3 }, py: 2, boxSizing: 'border-box' }}>
        <Stack spacing={2} sx={{ maxWidth: 1600, mx: 'auto' }}>
          {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}

          {showScenes ? (
            <ScreenSceneConfiguration
              screenId={screenId}
              highlightScene={focusScene}
              onPublished={() => {
                setPreview(null);
                setParams((current) => {
                  const next = new URLSearchParams(current);
                  next.delete('view');
                  next.delete('scene');
                  next.delete('batch');
                  return next;
                });
                void refreshBindings();
              }}
            />
          ) : (
            <>
              {inventory.data && (
                <Paper
                  variant="outlined"
                  sx={{
                    px: 2,
                    py: 1.25,
                    borderColor: 'divider',
                    bgcolor: 'background.paper',
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
                    <ToggleButtonGroup
                      size="small"
                      exclusive
                      value={statusFilter}
                      onChange={(_, value: StatusFilter | null) => {
                        if (value) changeParam('status', value === 'all' ? null : value);
                      }}
                      aria-label="绑定状态筛选"
                    >
                      <ToggleButton value="all" sx={{ px: 1.5, py: 0.5 }}>
                        全部 ({counts.total})
                      </ToggleButton>
                      <ToggleButton value="bound" sx={{ px: 1.5, py: 0.5 }}>
                        <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'success.main', mr: 0.75 }} />
                        已绑定 ({counts.bound})
                      </ToggleButton>
                      <ToggleButton value="unbound" sx={{ px: 1.5, py: 0.5 }}>
                        <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'text.secondary', mr: 0.75 }} />
                        未绑定 ({counts.unbound})
                      </ToggleButton>
                      <ToggleButton value="issue" sx={{ px: 1.5, py: 0.5 }}>
                        <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'warning.main', mr: 0.75 }} />
                        异常 ({counts.issue})
                      </ToggleButton>
                    </ToggleButtonGroup>

                    <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 180 }}>
                      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                        已绑定 <Box component="span" sx={{ color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>{counts.bound} / {counts.total}</Box>
                      </Typography>
                      <LinearProgress
                        variant="determinate"
                        value={boundPercent}
                        color={boundPercent === 100 ? 'success' : 'primary'}
                        aria-label="点位绑定进度"
                        sx={{ width: 96, height: 6, borderRadius: 3, bgcolor: 'rgba(158, 182, 201, 0.16)' }}
                      />
                      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 32, textAlign: 'right' }}>
                        {boundPercent}%
                      </Typography>
                    </Stack>
                  </Stack>
                </Paper>
              )}

              {inventory.data && counts.unconfiguredSceneCount > 0 && (
                <Alert
                  severity="info"
                  action={
                    <Button color="inherit" size="small" disabled={busy} onClick={() => openView('scenes')}>
                      前往场景配置
                    </Button>
                  }
                >
                  有 {counts.unconfiguredSceneCount} 个场景尚未配置资产与参数模板，需先在「场景配置」中完成映射。
                </Alert>
              )}

              <Box sx={(theme) => ({
                display: 'grid',
                gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: `${theme.spacing(30)} minmax(0, 1fr)` },
                columnGap: 2,
                rowGap: 1.5,
                justifyItems: { xs: 'start', lg: 'stretch' },
              })}>
                <OpcBindingSectionNavigation options={sectionOptions} />
                <Stack spacing={2} sx={{ width: '100%', minWidth: 0 }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
                    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap" sx={{ flex: '1 1 auto' }}>
                      <TextField
                        size="small"
                        placeholder="搜索参数、资产或 Tag"
                        aria-label="搜索参数、资产或 Tag"
                        value={search}
                        sx={{ minWidth: { xs: 200, sm: 260 } }}
                        onChange={(event) => changeParam('q', event.target.value || null, true)}
                        slotProps={{
                          input: {
                            startAdornment: (
                              <InputAdornment position="start">
                                <SearchOutlined fontSize="small" sx={{ color: 'text.secondary' }} />
                              </InputAdornment>
                            ),
                            endAdornment: search ? (
                              <InputAdornment position="end">
                                <IconButton size="small" aria-label="清空搜索" onClick={() => changeParam('q', null, true)}>
                                  <CloseOutlined fontSize="small" />
                                </IconButton>
                              </InputAdornment>
                            ) : undefined,
                          },
                        }}
                      />

                      {hasFilters && (
                        <Stack direction="row" alignItems="center" spacing={0.5}>
                          <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
                            匹配 {rows.length} / {counts.total}
                          </Typography>
                          <Button size="small" onClick={clearFilters}>重置筛选</Button>
                        </Stack>
                      )}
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
                        {selectedKeys.length > 0 ? `导出所选 (${selectedKeys.length})` : '下载全部模板'}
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
                        上传预览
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
                        borderColor: 'divider',
                        borderLeftWidth: 3,
                        borderLeftColor: bindingStatusColor(status || (matchingPreview ? 'previewed' : undefined)),
                      }}
                    >
                      <Stack spacing={1.5}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
                          <Stack direction="row" alignItems="center" spacing={1.25} flexWrap="wrap">
                            <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 500 }}>
                              {batch ? '绑定批次' : '上传预览'}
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
                                  async () => receivePreview(await restoreBindingImport(screenId, batch)),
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
                  {inventory.isPending && <Typography role="status" color="text.secondary">正在读取绑定清单…</Typography>}
                  {inventory.data && (
                    <Paper variant="outlined" sx={{ borderColor: 'divider', overflow: 'hidden' }}>
                      <BindingRequirementsTable
                        rows={rows}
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
                    </Paper>
                  )}
                </Stack>
              </Box>
            </>
          )}

          {point && (
            <PointBindingDialog
              screenId={screenId}
              point={point}
              bindingRevision={pointRevision}
              onClose={() => setPoint(null)}
              onPreview={receivePreview}
            />
          )}
        </Stack>
      </Box>
    </Box>
  );
}
