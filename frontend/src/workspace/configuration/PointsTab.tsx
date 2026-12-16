import { selectConfigurationPage } from '@designer-common/federation/earlyWarningNavigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, IconButton, MenuItem, TablePagination, TextField, Tooltip,
  Typography, useTheme,
} from '@mui/material';
import { DownloadOutlined, RefreshOutlined, UploadOutlined } from '@mui/icons-material';
import {
  PlatformGridFilterBar, PlatformGridToolbar, PlatformSearchField, PlatformText, PlatformTitle,
  PlatformWorkspacePaneHeader, PlatformWorkspacePanels, platformMuiPatterns,
} from '@designer-common/mui-theme';
import type { BindingImportPreview, ImportRequirement } from '../../providers/generated/early-warning-api-client';
import { platformBindings, screenRequestError } from '../../providers/platformScreens';
import { configurationKeys, useConfiguration, usePointRequirements } from './ConfigurationContext';
import { ConfigurationBody, configurationSecondaryTextSx } from './ConfigurationLayout';
import {
  buildSceneTree, filterPoints, pageWindow, parsePointStatusFilter, pointStatusGroup, POINT_PAGE_SIZES,
  POINT_STATUS_FILTERS, resolvePointScope, sceneScope, type PointScope, type PointStatusFilter,
} from './configurationModel';
import { downloadPointTemplate, pointBindings } from './pointScope';
import { rememberScene } from './sceneMemory';
import { BindingBatchCard } from './BindingBatchCard';
import { BindingRequirementsTable } from './BindingTables';
import { PointBindingDialog } from './PointBindingDialog';
import { fixedSceneName, SceneTreePane } from './SceneTreePane';

const STATUS_LABELS: Record<PointStatusFilter, string> = {
  all: '全部', unbound: '待绑 Tag', bound: '已绑定', issue: '异常',
};

const PAGE_ACTION_LABELS = { first: '第一页', previous: '上一页', next: '下一页', last: '最后一页' };

export function PointsTab() {
  const theme = useTheme();
  const configuration = useConfiguration();
  const { screenId, request, draftId, status, planMode, tree, typesByKey, activeVersion, versionsQuery, updateParams } = configuration;
  const [params] = useSearchParams();
  const scope = resolvePointScope(params.get('scope'), status);
  const points = usePointRequirements(scope, status !== 'loading');
  const pointsData = status === 'loading' ? undefined : points.data;
  const scene = params.get('scene') || '';
  const section = params.get('section') || '';
  const search = params.get('pq') || '';
  const statusFilter = parsePointStatusFilter(params.get('status'));
  const batch = params.get('batch') || '';
  const [treeSearch, setTreeSearch] = useState('');
  const [point, setPoint] = useState<ImportRequirement | null>(null);
  const [preview, setPreview] = useState<BindingImportPreview | null>(null);
  const [rawSelectedKeys, setRawSelectedKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const access = useMemo(() => pointBindings(screenId, scope, draftId, request), [screenId, scope, draftId, request]);

  const allRows = pointsData?.rows ?? [];
  const sectionNames = pointsData?.sections ?? {};
  const sections = useMemo(() => Object.keys(sectionNames)
    .filter((key) => allRows.some((row) => row.section === key || row.usedSections?.includes(key))), [allRows, sectionNames]);
  const live = useQuery({
    queryKey: [...configurationKeys.published(screenId), activeVersion?.version],
    queryFn: ({ signal }) => platformBindings(request).publishedVersion(screenId, activeVersion!.version!, signal),
    enabled: scope === 'active' && Boolean(activeVersion?.version),
    retry: false,
  });
  const scopeTree = useMemo(() => {
    const instances = scope === 'active' ? live.data?.bindings?.plan?.instances : undefined;
    if (!instances) return tree;
    const keysById = new Map(instances.map((node) => [node.sceneInstanceId ?? '', node.sceneKey ?? '']));
    return buildSceneTree(instances.map((node) => ({
      sceneKey: node.sceneKey,
      sceneNumber: node.sceneNumber,
      numberLabel: node.sceneKey,
      sceneTypeKey: node.sceneTypeKey,
      displayName: node.displayName,
      parentSceneKey: node.parentInstanceId ? keysById.get(node.parentInstanceId) ?? null : null,
      inService: node.inService,
    })));
  }, [live.data?.bindings?.plan?.instances, scope, tree]);
  const nodePointCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const { entry } of scopeTree.nodes) {
      const key = entry.sceneKey ?? '';
      const keys = sceneScope(scopeTree, key);
      map.set(key, allRows.filter((item) => item.sceneKeys?.some((k) => keys.has(k))).length);
    }
    return map;
  }, [allRows, scopeTree]);
  const sceneKeys = useMemo(() => (scene ? sceneScope(scopeTree, scene) : undefined), [scopeTree, scene]);
  const scopedRows = useMemo(() => filterPoints(allRows, { sceneKeys, section, needle: search }), [allRows, sceneKeys, section, search]);
  const counts = useMemo(() => scopedRows.reduce<Record<PointStatusFilter, number>>((total, row) => {
    total[pointStatusGroup(row.status)]++;
    return total;
  }, { all: scopedRows.length, unbound: 0, bound: 0, issue: 0 }), [scopedRows]);
  const rows = useMemo(() => scopedRows.filter((row) => statusFilter === 'all' || pointStatusGroup(row.status) === statusFilter),
    [scopedRows, statusFilter]);
  const requestedPageSize = Number(params.get('pageSize'));
  const pageSize = POINT_PAGE_SIZES.includes(requestedPageSize) ? requestedPageSize : POINT_PAGE_SIZES[0];
  const { page } = pageWindow(rows.length, params.get('page') ? Number(params.get('page')) : null, pageSize);
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const hasFilters = Boolean(scene || section || statusFilter !== 'all' || search.trim());
  const selectedKeys = useMemo(() => rawSelectedKeys.filter((key) => allRows.some((row) => row.referenceKey === key)), [rawSelectedKeys, allRows]);
  const hiddenSelected = useMemo(() => selectedKeys.filter((key) => !rows.some((row) => row.referenceKey === key)).length,
    [selectedKeys, rows]);
  const activeLabel = activeVersion ? `生效版 v${activeVersion.version}` : '生效版';
  const activeEntry = scene ? scopeTree.byKey.get(scene)?.entry : undefined;
  const activeSceneCaption = scene
    ? [activeEntry?.numberLabel ?? scene, activeEntry?.displayName].filter(Boolean).join(' ')
    : '';

  const changeParam = (name: string, value?: string | null, replace = false) => updateParams((next) => {
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
  }, { replace });

  // Keep the address bar honest about the page that is actually shown.
  const pageParam = params.get('page');
  const pageSizeParam = params.get('pageSize');
  useEffect(() => {
    if (!pointsData) return;
    const wrongPage = pageParam !== null && pageParam !== String(page);
    const wrongSize = pageSizeParam !== null && pageSizeParam !== String(pageSize);
    if (wrongPage || wrongSize) {
      updateParams((next) => {
        if (wrongPage) next.set('page', String(page));
        if (wrongSize) next.set('pageSize', String(pageSize));
      }, { replace: true });
    }
  }, [page, pageParam, pageSize, pageSizeParam, pointsData, updateParams]);
  useEffect(() => {
    tableScrollRef.current?.scrollTo({ top: 0 });
  }, [page, pageSize, scene, section, statusFilter, search]);

  function toggleSelect(referenceKey: string) {
    setRawSelectedKeys((current) => (current.includes(referenceKey)
      ? current.filter((key) => key !== referenceKey) : [...current, referenceKey]));
  }
  function toggleSelectAll(visible: string[], checked: boolean) {
    setRawSelectedKeys((current) => {
      const next = new Set(current);
      for (const key of visible) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return Array.from(next);
    });
  }
  function clearFilters() {
    rememberScene(screenId, null);
    updateParams((next) => {
      for (const key of ['scene', 'section', 'status', 'pq', 'page']) next.delete(key);
    }, { replace: true });
  }
  function changeScope(nextScope: PointScope) {
    if (nextScope === scope) return;
    setPreview(null);
    setPoint(null);
    setRawSelectedKeys([]);
    setError('');
    updateParams((next) => {
      next.set('scope', nextScope);
      next.delete('batch');
      next.delete('page');
    });
  }
  function receivePreview(result: BindingImportPreview) {
    setPreview(result);
    setPoint(null);
    updateParams((next) => {
      if (result.batchId) next.set('batch', result.batchId);
      else next.delete('batch');
    }, { replace: true });
  }
  function closeBatch() {
    setPreview(null);
    updateParams((next) => next.delete('batch'), { replace: true });
  }
  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(screenRequestError(cause, fallback));
    } finally {
      setBusy(false);
    }
  }
  const upload = (file: File) => {
    // Drop the previous file's batch before parsing its replacement, including on failure.
    closeBatch();
    void run(async () => receivePreview(await access.preview(file)), '无法解析工作簿，请重新导出点位表');
  };
  const download = (keys?: readonly string[]) => {
    const targetKeys = keys?.length ? keys : undefined;
    void run(async () => {
      const response = await downloadPointTemplate(access.templateUrl(targetKeys), request);
      if (!response.ok) {
        if (response.status === 401) throw new Error('平台会话已失效，请重新登录');
        if (response.status === 403) throw new Error('当前账号没有导出点位表的权限');
        throw new Error(`导出点位表失败（HTTP ${response.status}）`);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = targetKeys ? 'opc-parameter-bindings-selected.xlsx' : 'opc-parameter-bindings.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }, '无法导出点位表');
  };

  const scopeControl = status === 'pending' ? (
    <TextField
      size="small" select label="点位作用域" value={scope} sx={platformMuiPatterns.field.form} style={{ minWidth: '9em' }}
      onChange={(event) => changeScope(event.target.value as PointScope)}
    >
      <MenuItem value="draft">草稿</MenuItem>
      <MenuItem value="active">{activeLabel}</MenuItem>
    </TextField>
  ) : (
    <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>
      {scope === 'draft' ? (status === 'unpublished' ? '草稿（未发布）' : '草稿') : activeLabel}
    </PlatformText>
  );

  return (
    <ConfigurationBody>
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <PlatformWorkspacePanels
          middleLabel={planMode ? '实例范围' : '场景范围'}
          minContentWidth={theme.platform.workspace.tableMinWidth}
          selectionKey={scene}
          middleHeader={(
            <PlatformWorkspacePaneHeader>
              <PlatformTitle level="sm" component="h3">{planMode ? '实例范围' : '场景范围'}</PlatformTitle>
            </PlatformWorkspacePaneHeader>
          )}
          middleToolbar={(
            <PlatformWorkspacePaneHeader>
              <PlatformSearchField value={treeSearch} onChange={setTreeSearch} label={planMode ? '搜索实例' : '搜索场景'} />
            </PlatformWorkspacePaneHeader>
          )}
          middle={(
            <SceneTreePane
              tree={scopeTree}
              selectedKey={scene}
              onSelect={(key) => {
                changeParam('scene', key || null);
                if (!key) rememberScene(screenId, null);
              }}
              search={treeSearch}
              includeAll
              allLabel={planMode ? '全部实例' : '全部场景'}
              allCount={allRows.length}
              ariaLabel={planMode ? '实例范围树' : '场景范围树'}
              nodeMeta={(entry) => ({
                displayName: (planMode ? entry.displayName : fixedSceneName(entry.sceneKey ?? ''))
                  || typesByKey.get(entry.sceneTypeKey ?? '')?.name || entry.sceneKey || '',
                code: entry.numberLabel ?? entry.sceneKey ?? '',
                kind: typesByKey.get(entry.sceneTypeKey ?? '')?.kind ?? undefined,
                count: nodePointCounts.get(entry.sceneKey ?? '') ?? 0,
              })}
            />
          )}
          header={(
            <PlatformGridToolbar
              sx={{ py: 1 }}
              title={(
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  {scopeControl}
                  {activeSceneCaption && (
                    <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>
                      {`· ${activeSceneCaption}`}
                    </PlatformText>
                  )}
                  {selectedKeys.length > 0 && (
                    <>
                      <Typography sx={(t) => ({ color: t.platform.brand.primary.main, fontVariantNumeric: 'tabular-nums' })}>
                        {`已选 ${selectedKeys.length} 项`}
                      </Typography>
                      {hiddenSelected > 0 && (
                        <PlatformText level="helper" component="span" sx={configurationSecondaryTextSx}>
                          {`（${hiddenSelected} 项不在筛选内）`}
                        </PlatformText>
                      )}
                      <Button size="small" disabled={busy} onClick={() => setRawSelectedKeys([])}>取消选择</Button>
                    </>
                  )}
                </Box>
              )}
              actionsEnd={(
                <>
                  <Tooltip title="刷新清单">
                    <span>
                      <IconButton
                        size="small" aria-label="刷新清单" disabled={busy || status === 'loading' || points.isFetching}
                        onClick={() => void points.refetch()} sx={platformMuiPatterns.button.toolbarIcon}
                      >
                        <RefreshOutlined fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Button
                    size="small" variant="outlined" startIcon={<DownloadOutlined fontSize="small" />} disabled={busy || !pointsData}
                    onClick={() => download(selectedKeys.length > 0 ? selectedKeys : undefined)}
                  >
                    {selectedKeys.length > 0 ? `导出所选点位表（${selectedKeys.length} 项）` : '导出全部点位表（Excel）'}
                  </Button>
                  <Button
                    size="small" variant="contained" disableElevation startIcon={<UploadOutlined fontSize="small" />}
                    component="label" role={undefined} tabIndex={-1} disabled={busy || !pointsData}
                    sx={{ '&:focus-within': { outline: '2px solid currentColor', outlineOffset: 2 } }}
                  >
                    导入点位表
                    <input
                      type="file" accept=".xlsx" disabled={busy || !pointsData}
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (file) upload(file);
                      }}
                    />
                  </Button>
                </>
              )}
            />
          )}
          toolbar={(
            <PlatformGridFilterBar
              sx={{ py: 1 }}
              value={search} placeholder="搜索参数、实例、资产或 Tag" ariaLabel="搜索参数、实例、资产或 Tag"
              onChange={(value) => changeParam('pq', value || null, true)}
              filters={(
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <TextField
                    size="small" select label="点位状态" value={statusFilter} sx={platformMuiPatterns.field.form} style={{ minWidth: '8em' }}
                    onChange={(event) => changeParam('status', event.target.value === 'all' ? null : event.target.value)}
                  >
                    {POINT_STATUS_FILTERS.map((key) => (
                      <MenuItem key={key} value={key}>{`${STATUS_LABELS[key]} ${counts[key]}`}</MenuItem>
                    ))}
                  </TextField>
                  {(sections.length > 0 || Boolean(section)) && (
                    <TextField
                      size="small" select label="画面分区" value={section}
                      sx={platformMuiPatterns.field.form} style={{ minWidth: '8em' }}
                      onChange={(event) => changeParam('section', event.target.value || null)}
                      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
                    >
                      <MenuItem value="">全部分区</MenuItem>
                      {section && !sections.includes(section) && (
                        <MenuItem value={section}>{sectionNames[section] || section}</MenuItem>
                      )}
                      {sections.map((key) => <MenuItem key={key} value={key}>{sectionNames[key] || key}</MenuItem>)}
                    </TextField>
                  )}
                </Box>
              )}
              end={hasFilters ? (
                <>
                  <PlatformText level="helper" component="span" role="status" sx={configurationSecondaryTextSx}>
                    {`匹配 ${rows.length} / ${allRows.length} 项`}
                  </PlatformText>
                  <Button size="small" onClick={clearFilters}>重置筛选</Button>
                </>
              ) : undefined}
            />
          )}
        >
          {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
          {status !== 'loading' && (batch || preview) && !point && (
            <BindingBatchCard
              key={batch || 'preview'}
              batch={batch}
              preview={preview}
              onPreview={receivePreview}
              onClose={closeBatch}
            />
          )}
          {points.isError && <Alert severity="error">{screenRequestError(points.error, '无法读取点位清单')}</Alert>}
          {((status === 'loading' && !versionsQuery.isError) || (status !== 'loading' && points.isPending)) && (
            <Box role="status" sx={{ p: 1.5 }}>
              <PlatformText level="compact" sx={configurationSecondaryTextSx}>正在读取点位清单…</PlatformText>
            </Box>
          )}
          {pointsData && (
            <>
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
                onConfigureScene={(sceneKey) => updateParams((next) => {
                  selectConfigurationPage(next, 'scenes');
                  if (sceneKey) next.set('scene', sceneKey);
                })}
                onEdit={(row) => {
                  setError('');
                  closeBatch();
                  setPoint(row);
                }}
              />
              <TablePagination
                component="nav" aria-label="点位分页" count={rows.length} page={page - 1} rowsPerPage={pageSize}
                rowsPerPageOptions={POINT_PAGE_SIZES} labelRowsPerPage="每页行数"
                labelDisplayedRows={({ from, to, count }) => (count ? `${from}–${to} / 共 ${count} 项` : '共 0 项')}
                getItemAriaLabel={(type) => PAGE_ACTION_LABELS[type]}
                onPageChange={(_, nextPage) => changeParam('page', String(nextPage + 1))}
                onRowsPerPageChange={(event) => changeParam('pageSize', event.target.value)}
                sx={(t) => ({
                  flexShrink: 0, overflow: 'hidden', minHeight: 44,
                  borderTop: `1px solid ${t.platform.border.default}`,
                  '& .MuiTablePagination-toolbar': { px: 1.5, flexWrap: 'nowrap', justifyContent: 'flex-end', gap: 1 },
                  '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': { my: 0, whiteSpace: 'nowrap' },
                  '& .MuiTablePagination-spacer': { display: 'none' },
                })}
              />
            </>
          )}
        </PlatformWorkspacePanels>
      </Box>
      {point && (
        <PointBindingDialog
          scope={scope} point={point} bindingRevision={pointsData?.bindingRevision} onClose={() => setPoint(null)}
        />
      )}
    </ConfigurationBody>
  );
}
