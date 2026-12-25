import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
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
import RefreshOutlined from '@mui/icons-material/RefreshOutlined';
import SensorsOutlined from '@mui/icons-material/SensorsOutlined';
import { PlatformLoadingRing } from '@designer-common/components';
import {
  PLATFORM_MIN_LOADING_MS,
  useMinimumLoadingTime,
} from '@designer-common/hooks/useMinimumLoadingTime';
import {
  PlatformDashboardCard,
  PlatformSearchField,
  PlatformStatusIndicator,
  PlatformText,
  PlatformWorkspaceDetailHeader,
  type PlatformStatusTone,
} from '@designer-common/mui-theme';
import type {
  OpcConnectionStateDto,
  RuntimeCardView,
  RuntimePointView,
  TagValueDto,
} from '@/contracts/data-source.contract';
import type { RuntimeConfiguration, ScreenSummary } from '@/providers/generated/early-warning-api-client';
import { isOlderObservation } from '@/providers/opcObservation';
import {
  platformScreens,
  platformSystemStatus,
  screenRequestError,
} from '@/providers/platformScreens';
import { readConfiguredTag, realOpcProvider } from '@/providers/realOpcProvider';
import { useEarlyWarningSystemStatusAccess } from '@/providers/systemStatusAccess';
import {
  buildDiagnosticRows,
  filterDiagnosticRows,
  formatMegabytes,
  formatOpcValue,
  formatStatusCodeHex,
  formatUptime,
  summarizeDiagnostics,
  type DiagnosticCategory,
  type DiagnosticRuntimeInput,
  type DiagnosticStatusFilter,
} from './systemStatusModel';

export interface SystemStatusPageProps {
  request?: typeof fetch;
}

type DirectReadState =
  | { status: 'reading' }
  | { status: 'ok'; tag: TagValueDto; readAt: string }
  | { status: 'empty'; readAt: string }
  | { status: 'error'; message: string; readAt: string };

const STATUS_FILTER_VALUES: readonly DiagnosticStatusFilter[] = [
  'all',
  'problems',
  'binding_issue',
  'healthy',
];

function parseStatusFilter(value: string | null): DiagnosticStatusFilter {
  if (value && (STATUS_FILTER_VALUES as readonly string[]).includes(value)) {
    return value as DiagnosticStatusFilter;
  }
  return 'all';
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString('zh-CN') : value;
}

function formatTimeOnly(value?: string | null): string {
  if (!value) return '—';
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleTimeString('zh-CN') : value;
}

function categoryTone(category: DiagnosticCategory): PlatformStatusTone {
  switch (category) {
    case 'healthy':
      return 'success';
    case 'binding_issue':
    case 'no_value':
      return 'warning';
    case 'bad_quality':
    case 'server_disconnected':
    case 'transport_disconnected':
    case 'invalidated':
      return 'error';
  }
}

function transportTone(status: 'connected' | 'reconnecting' | 'disconnected'): PlatformStatusTone {
  if (status === 'connected') return 'success';
  if (status === 'reconnecting') return 'warning';
  return 'error';
}

function transportLabel(status: 'connected' | 'reconnecting' | 'disconnected'): string {
  if (status === 'connected') return '已连接';
  if (status === 'reconnecting') return '重连中';
  return '未连接';
}

function toDiagnosticRuntime(config: RuntimeConfiguration | undefined): DiagnosticRuntimeInput | null {
  if (!config) return null;
  const sceneNames = Object.fromEntries(
    (config.instances ?? []).flatMap((scene) =>
      scene.sceneKey && scene.displayName ? [[scene.sceneKey, scene.displayName]] : [],
    ),
  );
  const cards = (config.cards ?? []).filter((card): card is RuntimeCardView =>
    Boolean(card.id && card.region && card.kind && card.sceneKey && card.parameterKey),
  );
  const points = (config.points ?? []).filter(
    (point): point is RuntimePointView & { tagName?: string | null } =>
      Boolean(point.sceneKey && point.parameterKey && point.label && point.bindingStatus && point.referenceRevision),
  );
  const issues = (config.issues ?? []).flatMap((issue) =>
    issue.key && issue.code ? [{ key: issue.key, code: issue.code }] : [],
  );
  return { cards, points, issues, sceneNames };
}

export default function SystemStatusPage({ request }: SystemStatusPageProps) {
  const access = useEarlyWarningSystemStatusAccess(request);
  const showAccessLoading = useMinimumLoadingTime(access.pending, PLATFORM_MIN_LOADING_MS);

  if (showAccessLoading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', minHeight: 280 }}>
        <PlatformLoadingRing />
      </Box>
    );
  }

  if (!access.allowed) {
    return (
      <Box sx={(theme) => ({ minHeight: '100%', backgroundColor: theme.platform.dashboard.canvasBackground })}>
        <PlatformWorkspaceDetailHeader variant="dashboard" title="系统状态" />
        <Box sx={(theme) => ({ p: `${theme.platform.dashboard.canvasPaddingY}px ${theme.platform.dashboard.canvasPaddingX}px` })}>
          <Alert severity="warning">当前账号缺少工艺过程智能预警工程诊断（engineering）权限，无法查看系统状态。</Alert>
        </Box>
      </Box>
    );
  }

  return <SystemStatusContent request={request} />;
}

function SystemStatusContent({ request }: SystemStatusPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedScreenParam = searchParams.get('diagScreen') ?? '';
  const statusFilter = parseStatusFilter(searchParams.get('diagStatus'));
  const sceneFilter = searchParams.get('diagScene') ?? '';
  const searchQuery = searchParams.get('diagQ') ?? '';

  const updateParam = useCallback(
    (key: 'diagScreen' | 'diagStatus' | 'diagScene' | 'diagQ', value: string, replace = false) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key === 'diagScreen') {
          next.delete('diagScene');
        }
        return next;
      }, { replace });
    },
    [setSearchParams],
  );

  const statusQuery = useQuery({
    queryKey: ['early-warning', 'system-status'],
    queryFn: ({ signal }) => platformSystemStatus(request).earlyWarningSystemStatusGet(signal),
    refetchInterval: 15_000,
    retry: false,
  });

  const screensQuery = useQuery({
    queryKey: ['early-warning', 'system-status', 'screens'],
    queryFn: ({ signal }) => platformScreens(request).screensAll(signal),
    refetchInterval: 30_000,
    retry: false,
  });

  const screens = useMemo<ScreenSummary[]>(
    () => (screensQuery.data ?? []).filter((s) => Boolean(s.id && s.name)),
    [screensQuery.data],
  );

  const selectedScreenId = useMemo(() => {
    if (selectedScreenParam && screens.some((s) => s.id === selectedScreenParam)) {
      return selectedScreenParam;
    }
    const firstPublished = screens.find((s) => s.activeVersion != null);
    return firstPublished?.id ?? screens[0]?.id ?? '';
  }, [screens, selectedScreenParam]);

  useEffect(() => {
    if (selectedScreenId && selectedScreenId !== selectedScreenParam) {
      updateParam('diagScreen', selectedScreenId, true);
    }
  }, [selectedScreenId, selectedScreenParam, updateParam]);

  const selectedScreen = useMemo(
    () => screens.find((s) => s.id === selectedScreenId) ?? null,
    [screens, selectedScreenId],
  );

  const runtimeQuery = useQuery({
    queryKey: ['early-warning', 'system-status', 'runtime', selectedScreenId],
    enabled: Boolean(selectedScreenId),
    queryFn: ({ signal }) => platformScreens(request).runtimeConfig(selectedScreenId, signal),
    refetchInterval: 30_000,
    retry: false,
  });

  const runtimeInput = useMemo(() => toDiagnosticRuntime(runtimeQuery.data), [runtimeQuery.data]);

  const boundTagIds = useMemo(() => {
    if (!runtimeInput) return [];
    const ids = new Set<number>();
    for (const point of runtimeInput.points) {
      if (point.bindingStatus === 'bound' && point.tagId != null && point.tagId > 0) {
        ids.add(point.tagId);
      }
    }
    return [...ids].sort((a, b) => a - b);
  }, [runtimeInput]);

  const tagIdsKey = boundTagIds.join(',');

  const [tagsById, setTagsById] = useState<Record<number, TagValueDto & { serverDisconnected?: boolean }>>({});
  const [serverStatesById, setServerStatesById] = useState<Record<number, OpcConnectionStateDto>>({});
  const [transportStatus, setTransportStatus] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [transportError, setTransportError] = useState<string | null>(null);
  const [directReads, setDirectReads] = useState<Record<number, DirectReadState>>({});
  const [streamEpoch, setStreamEpoch] = useState(0);
  const directReadAbortRef = useRef<Map<number, AbortController>>(new Map());

  useEffect(() => {
    setTagsById({});
    setServerStatesById({});
    setDirectReads({});
    setTransportError(null);
    if (!selectedScreenId || boundTagIds.length === 0) {
      setTransportStatus('disconnected');
      return;
    }

    const controller = new AbortController();
    let stopStream: (() => Promise<void>) | undefined;
    let active = true;

    void realOpcProvider
      .subscribeOpc(
        [],
        boundTagIds,
        (batch) => {
          if (!active) return;
          setTagsById((prev) => {
            const next = { ...prev };
            for (const tag of batch.tags) {
              const prior = next[tag.tagId];
              if (isOlderObservation(prior, tag)) continue;
              next[tag.tagId] = tag;
            }
            const disconnectedServers = new Set(
              batch.connectionStates.filter((s) => !s.isConnected).map((s) => s.serverId),
            );
            if (disconnectedServers.size > 0) {
              for (const tag of Object.values(next)) {
                if (tag.source && disconnectedServers.has(tag.source.serverId)) {
                  next[tag.tagId] = { ...tag, serverDisconnected: true };
                }
              }
            }
            return next;
          });
          if (batch.connectionStates.length > 0) {
            setServerStatesById((prev) => {
              const next = { ...prev };
              for (const state of batch.connectionStates) {
                next[state.serverId] = state;
              }
              return next;
            });
          }
        },
        (nextStatus, error) => {
          if (!active) return;
          setTransportStatus(nextStatus);
          setTransportError(error ?? null);
        },
        controller.signal,
      )
      .then((stop) => {
        if (!active || controller.signal.aborted) {
          void stop();
          return;
        }
        stopStream = stop;
      })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) return;
        setTransportStatus('disconnected');
        setTransportError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      active = false;
      controller.abort();
      void stopStream?.();
      for (const abort of directReadAbortRef.current.values()) {
        abort.abort();
      }
      directReadAbortRef.current.clear();
    };
  }, [selectedScreenId, tagIdsKey, streamEpoch]);

  const handleDirectRead = useCallback((tagId: number) => {
    directReadAbortRef.current.get(tagId)?.abort();
    const controller = new AbortController();
    directReadAbortRef.current.set(tagId, controller);
    setDirectReads((prev) => ({ ...prev, [tagId]: { status: 'reading' } }));

    void readConfiguredTag(tagId, controller.signal)
      .then((tag) => {
        if (controller.signal.aborted) return;
        const readAt = new Date().toISOString();
        setDirectReads((prev) => ({
          ...prev,
          [tagId]: tag ? { status: 'ok', tag, readAt } : { status: 'empty', readAt },
        }));
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setDirectReads((prev) => ({
          ...prev,
          [tagId]: {
            status: 'error',
            message: err instanceof Error ? err.message : String(err),
            readAt: new Date().toISOString(),
          },
        }));
      })
      .finally(() => {
        if (directReadAbortRef.current.get(tagId) === controller) {
          directReadAbortRef.current.delete(tagId);
        }
      });
  }, []);

  const diagnosticRows = useMemo(
    () => buildDiagnosticRows(runtimeInput, tagsById, serverStatesById, transportStatus, transportError),
    [runtimeInput, tagsById, serverStatesById, transportStatus, transportError],
  );

  const summary = useMemo(() => summarizeDiagnostics(diagnosticRows), [diagnosticRows]);

  const sceneOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of diagnosticRows) {
      if (!map.has(row.sceneKey)) map.set(row.sceneKey, row.sceneName);
    }
    return [...map.entries()];
  }, [diagnosticRows]);

  const filteredRows = useMemo(
    () => filterDiagnosticRows(diagnosticRows, { status: statusFilter, scene: sceneFilter, query: searchQuery }),
    [diagnosticRows, statusFilter, sceneFilter, searchQuery],
  );

  const serverStates = useMemo(
    () => Object.values(serverStatesById).sort((a, b) => a.serverId - b.serverId),
    [serverStatesById],
  );

  const handleRefreshAll = () => {
    void statusQuery.refetch();
    void screensQuery.refetch();
    if (selectedScreenId) {
      void runtimeQuery.refetch();
      setStreamEpoch((n) => n + 1);
    }
  };

  const status = statusQuery.data;
  const receivedTagCount = Object.keys(tagsById).length;

  return (
    <Box sx={(theme) => ({ minHeight: '100%', backgroundColor: theme.platform.dashboard.canvasBackground })}>
      <PlatformWorkspaceDetailHeader
        variant="dashboard"
        title="系统状态与 OPC 诊断"
        subtitle={selectedScreen ? `当前诊断驾驶舱：${selectedScreen.name}` : undefined}
        actions={
          <Button
            size="small"
            startIcon={<RefreshOutlined />}
            onClick={handleRefreshAll}
            disabled={statusQuery.isFetching || runtimeQuery.isFetching}
          >
            刷新
          </Button>
        }
      />
      <Stack
        spacing={2}
        sx={(theme) => ({
          p: `${theme.platform.dashboard.canvasPaddingY}px ${theme.platform.dashboard.canvasPaddingX}px`,
        })}
      >
        {statusQuery.error ? (
          <Alert severity="error">
            {screenRequestError(statusQuery.error, '无法读取 Early Warning 服务系统状态')}
          </Alert>
        ) : null}

        {statusQuery.isPending ? (
          <PlatformLoadingRing />
        ) : status ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(3, minmax(0, 1fr))' },
              gap: 2,
              alignItems: 'start',
            }}
          >
            <PlatformDashboardCard title="服务主机">
              <Facts
                values={[
                  ['主机名', status.machineName],
                  ['环境', status.environment],
                  ['运行时', status.runtime],
                  ['启动时间', formatDateTime(status.startedAtUtc)],
                  ['运行时长', formatUptime(status.uptimeSeconds)],
                  ['工作集内存', formatMegabytes(status.workingSetBytes)],
                  ['托管堆', formatMegabytes(status.managedHeapBytes)],
                  ['线程数', status.threadCount != null ? String(status.threadCount) : '—'],
                ]}
              />
            </PlatformDashboardCard>

            <PlatformDashboardCard title="数据库与驾驶舱">
              <Facts
                values={[
                  ['数据库状态', status.database?.reachable ? '可达' : '不可达'],
                  ['查询延迟', status.database?.latencyMilliseconds != null ? `${status.database.latencyMilliseconds} ms` : '—'],
                  ['驾驶舱总数', status.database?.screenCount != null ? String(status.database.screenCount) : '—'],
                  ['已发布驾驶舱', status.database?.publishedScreenCount != null ? String(status.database.publishedScreenCount) : '—'],
                  ['采集时间', formatDateTime(status.capturedAtUtc)],
                ]}
              />
            </PlatformDashboardCard>

            <PlatformDashboardCard title="OPC 实时通道">
              <Stack spacing={1.25}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                  <PlatformText level="helper" color="text.secondary">SignalR 通道</PlatformText>
                  <PlatformStatusIndicator
                    variant="dot"
                    size="small"
                    status={boundTagIds.length === 0 ? 'neutral' : transportTone(transportStatus)}
                    label={boundTagIds.length === 0 ? '无订阅点位' : transportLabel(transportStatus)}
                  />
                </Box>
                <Facts
                  values={[
                    ['已订阅点位', String(boundTagIds.length)],
                    ['已收到读数', `${receivedTagCount} / ${boundTagIds.length}`],
                    ['链路错误', transportError || '—'],
                  ]}
                />
                {serverStates.length > 0 ? (
                  <Stack spacing={0.75} sx={(theme) => ({ pt: 0.75, borderTop: `1px solid ${theme.platform.border.subtle}` })}>
                    <PlatformText level="helper" color="text.secondary">OPC 服务器连接状态</PlatformText>
                    {serverStates.map((srv) => (
                      <Box key={srv.serverId} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                        <PlatformText level="body">
                          #{srv.serverId} {srv.serverName || 'OPC Server'}
                        </PlatformText>
                        <PlatformStatusIndicator
                          variant="dot"
                          size="small"
                          status={srv.isConnected ? 'success' : 'error'}
                          label={srv.isConnected ? '已连接' : (srv.errorMessage || '已断开')}
                        />
                      </Box>
                    ))}
                  </Stack>
                ) : null}
              </Stack>
            </PlatformDashboardCard>
          </Box>
        ) : null}

        <PlatformDashboardCard title="驾驶舱 OPC 点位诊断">
          <Stack spacing={2}>
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <FormControl size="small" sx={{ minWidth: 240 }}>
                <InputLabel id="ew-diag-screen-label">驾驶舱</InputLabel>
                <Select
                  labelId="ew-diag-screen-label"
                  label="驾驶舱"
                  value={selectedScreenId}
                  onChange={(event) => updateParam('diagScreen', event.target.value)}
                  disabled={screens.length === 0}
                >
                  {screens.map((screen) => (
                    <MenuItem key={screen.id} value={screen.id}>
                      {screen.name}（{screen.activeVersion != null ? `v${screen.activeVersion}` : '未发布'}）
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel id="ew-diag-scene-label">场景</InputLabel>
                <Select
                  labelId="ew-diag-scene-label"
                  label="场景"
                  value={sceneFilter}
                  onChange={(event) => updateParam('diagScene', event.target.value)}
                >
                  <MenuItem value="">全部场景</MenuItem>
                  {sceneOptions.map(([key, label]) => (
                    <MenuItem key={key} value={key}>
                      {label} ({key})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <ToggleButtonGroup
                size="small"
                exclusive
                value={statusFilter}
                onChange={(_, value: DiagnosticStatusFilter | null) => {
                  if (value) updateParam('diagStatus', value === 'all' ? '' : value);
                }}
                aria-label="诊断状态筛选"
              >
                <ToggleButton value="all">全部 ({summary.total})</ToggleButton>
                <ToggleButton value="problems">
                  异常/无数据 ({summary.total - summary.healthy})
                </ToggleButton>
                <ToggleButton value="binding_issue">
                  配置异常 ({summary.bindingIssues})
                </ToggleButton>
                <ToggleButton value="healthy">正常 ({summary.healthy})</ToggleButton>
              </ToggleButtonGroup>

              <PlatformSearchField
                value={searchQuery}
                onChange={(value) => updateParam('diagQ', value, true)}
                label="搜索场景、参数、TagId 或 OPC 地址"
              />
            </Stack>

            {screensQuery.error ? (
              <Alert severity="error">
                {screenRequestError(screensQuery.error, '无法加载驾驶舱列表')}
              </Alert>
            ) : null}

            {runtimeQuery.error ? (
              <Alert severity="error">
                {screenRequestError(runtimeQuery.error, '无法读取所选驾驶舱的运行配置')}
              </Alert>
            ) : null}

            {selectedScreen && selectedScreen.activeVersion == null ? (
              <Alert severity="warning">
                驾驶舱「{selectedScreen.name}」尚未发布生效版本（activeVersion 为空），因此不会绑定或订阅任何 OPC 点位。请先在驾驶舱数据配置中完成配置并发布。
              </Alert>
            ) : null}

            {selectedScreen ? (
              <Stack
                direction="row"
                spacing={2.5}
                flexWrap="wrap"
                useFlexGap
                sx={(theme) => ({
                  px: 1.5,
                  py: 1,
                  borderRadius: `${theme.platform.shape.control}px`,
                  backgroundColor: theme.platform.surface.panelSubtle,
                  border: `1px solid ${theme.platform.border.subtle}`,
                })}
              >
                <SummaryItem label="生效版本" value={selectedScreen.activeVersion != null ? `v${selectedScreen.activeVersion}` : '未发布'} />
                <SummaryItem label="根资产 ID" value={selectedScreen.rootAssetId != null ? String(selectedScreen.rootAssetId) : '—'} />
                <SummaryItem label="总点位" value={String(summary.total)} />
                <SummaryItem label="已绑定" value={String(summary.bound)} />
                <SummaryItem label="配置异常" value={String(summary.bindingIssues)} />
                <SummaryItem label="正常有数" value={String(summary.healthy)} />
                <SummaryItem label="等待/无读数" value={String(summary.noValue)} />
                <SummaryItem label="质量异常" value={String(summary.badQuality)} />
                <SummaryItem label="链路/服务断开" value={String(summary.disconnected)} />
              </Stack>
            ) : null}

            {runtimeQuery.isPending && selectedScreenId ? (
              <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
                <PlatformLoadingRing />
              </Box>
            ) : (
              <TableContainer
                role="region"
                tabIndex={0}
                aria-label="驾驶舱 OPC 点位诊断表"
                sx={(theme) => ({
                  width: '100%',
                  overflowX: 'auto',
                  border: `1px solid ${theme.platform.border.subtle}`,
                  borderRadius: `${theme.platform.shape.control}px`,
                })}
              >
                <Table
                  size="small"
                  sx={(theme) => ({
                    '& thead th': {
                      backgroundColor: theme.platform.surface.panelSubtle,
                      color: theme.platform.text.primary,
                      fontWeight: theme.platform.typography.tableHeader.fontWeight,
                      whiteSpace: 'nowrap',
                      borderBottom: `1px solid ${theme.platform.border.default}`,
                    },
                    '& tbody td': {
                      borderBottom: `1px solid ${theme.platform.border.subtle}`,
                      verticalAlign: 'top',
                    },
                    '& tbody tr:hover': {
                      backgroundColor: theme.platform.state.hover,
                    },
                  })}
                >
                  <TableHead>
                    <TableRow>
                      <TableCell>场景</TableCell>
                      <TableCell>参数</TableCell>
                      <TableCell>OPC 点位 / 地址</TableCell>
                      <TableCell>实时值</TableCell>
                      <TableCell>质量 / 状态码</TableCell>
                      <TableCell>源时间戳</TableCell>
                      <TableCell>诊断结论</TableCell>
                      <TableCell align="right">单点直读</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                          <PlatformText level="body" color="text.secondary">
                            {screens.length === 0 ? '暂无驾驶舱' : '当前筛选条件下无匹配点位'}
                          </PlatformText>
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredRows.map((row) => {
                        const direct = row.tagId != null ? directReads[row.tagId] : undefined;
                        return (
                          <TableRow key={row.key}>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="body">{row.sceneName}</PlatformText>
                              <PlatformText level="helper" color="text.secondary">{row.sceneKey}</PlatformText>
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="body">{row.label}</PlatformText>
                              <PlatformText level="helper" color="text.secondary">{row.parameterKey}</PlatformText>
                            </TableCell>
                            <TableCell sx={{ maxWidth: 300 }}>
                              {row.tagId != null ? (
                                <>
                                  <PlatformText level="body" sx={{ overflowWrap: 'anywhere' }}>
                                    Tag #{row.tagId}
                                    {row.serverId != null ? ` · Server #${row.serverId}` : ''}
                                    {row.tagName ? ` · ${row.tagName}` : ''}
                                  </PlatformText>
                                  <PlatformText level="helper" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                                    {row.address || '（无地址信息）'}
                                  </PlatformText>
                                </>
                              ) : (
                                <PlatformText level="helper" color="text.secondary">未绑定 Tag</PlatformText>
                              )}
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="body">{row.valueText}</PlatformText>
                              {direct?.status === 'ok' ? (
                                <PlatformText level="helper" color="text.secondary">
                                  直读：{formatOpcValue(direct.tag.value, row.unit)} ({direct.tag.quality}, {formatStatusCodeHex(direct.tag.statusCode)})
                                </PlatformText>
                              ) : direct?.status === 'empty' ? (
                                <PlatformText level="helper" color="text.secondary">
                                  直读：返回空值 ({formatTimeOnly(direct.readAt)})
                                </PlatformText>
                              ) : direct?.status === 'error' ? (
                                <PlatformText level="helper" color="error.main">
                                  直读失败：{direct.message}
                                </PlatformText>
                              ) : null}
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="body">{row.quality}</PlatformText>
                              <PlatformText level="helper" color="text.secondary">{row.statusCodeHex}</PlatformText>
                            </TableCell>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="body">{formatTimeOnly(row.sourceTimestamp)}</PlatformText>
                              {row.telemetrySequence != null ? (
                                <PlatformText level="helper" color="text.secondary">seq #{row.telemetrySequence}</PlatformText>
                              ) : null}
                            </TableCell>
                            <TableCell sx={{ minWidth: 200 }}>
                              <PlatformStatusIndicator
                                variant="dot"
                                size="small"
                                status={categoryTone(row.category)}
                                label={row.diagnosis}
                              />
                            </TableCell>
                            <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                              {row.tagId != null && row.bindingStatus === 'bound' ? (
                                <Tooltip title="向 OPC Gateway 发起一次单点直读以核对采集链路">
                                  <Button
                                    size="small"
                                    variant="text"
                                    startIcon={<SensorsOutlined fontSize="small" />}
                                    disabled={direct?.status === 'reading'}
                                    onClick={() => handleDirectRead(row.tagId!)}
                                  >
                                    {direct?.status === 'reading' ? '读取中…' : '直读'}
                                  </Button>
                                </Tooltip>
                              ) : (
                                <PlatformText level="helper" color="text.secondary">—</PlatformText>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Stack>
        </PlatformDashboardCard>
      </Stack>
    </Box>
  );
}

function Facts({ values }: { values: Array<[string, string | null | undefined]> }) {
  return (
    <Stack spacing={1}>
      {values.map(([label, value]) => (
        <Box key={label} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
          <PlatformText level="helper" color="text.secondary">{label}</PlatformText>
          <PlatformText level="body" sx={{ textAlign: 'right', overflowWrap: 'anywhere' }}>
            {value || '—'}
          </PlatformText>
        </Box>
      ))}
    </Stack>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
      <PlatformText level="helper" color="text.secondary">{label}</PlatformText>
      <PlatformText level="body">{value}</PlatformText>
    </Box>
  );
}
