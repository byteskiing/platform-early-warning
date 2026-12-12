import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import { PlatformPropertyCard, PlatformGridToolbar, PlatformStatusIndicator, PlatformText } from '@designer-common/mui-theme';
import { SwaggerException, type BindingIssue, type ScreenBindings } from '../../providers/generated/early-warning-api-client';
import { platformBindings, SCENE_ISSUES, screenRequestError } from '../../providers/platformScreens';
import {
  configurationKeys, useConfiguration, type ConfigurationContextValue,
} from './ConfigurationContext';
import {
  ConfigurationBody, ConfigurationEmpty, ConfigurationSection, configurationSecondaryTextSx, configurationStackSx,
  configurationTableSx,
} from './ConfigurationLayout';
import { bindingChanges, equipmentSummary, issueTarget, type ChangeLabels } from './configurationModel';

const DRAFT_LABELS = { unpublished: '未发布', pending: '有未发布变更', published: '与生效版一致', loading: '读取中' } as const;
const SHEET_LABELS: Record<string, string> = { Scenes: '场景', Points: '点位', Equipment: '设备' };

function sceneTitle(configuration: ConfigurationContextValue, sceneKey: string, liveBindings?: ScreenBindings): string {
  if (!sceneKey) return '整体';
  const entry = configuration.tree.byKey.get(sceneKey)?.entry;
  const liveNode = liveBindings?.plan?.instances?.find((node) => node.sceneKey === sceneKey);
  return [entry?.numberLabel ?? sceneKey, entry?.displayName ?? liveNode?.displayName].filter(Boolean).join(' ');
}

function objectLabel(configuration: ConfigurationContextValue, issue: BindingIssue): string {
  const key = issue.key ?? '';
  if (issue.sheet === 'Points') {
    const [sceneKey, parameterKey] = key.split(/\/(.+)/);
    return [sceneKey ? sceneTitle(configuration, sceneKey) : '', parameterKey ?? ''].filter(Boolean).join(' / ');
  }
  if (issue.sheet === 'Equipment') {
    const id = Number(key.replace(/^asset\//, ''));
    return configuration.options?.assets?.find((asset) => asset.id === id)?.name ?? key;
  }
  return key ? sceneTitle(configuration, key) : '—';
}

export function PublishTab() {
  const configuration = useConfiguration();
  const {
    screenId, request, draftId, status, planMode, bindings, options, tree, typesByKey, activeVersion, refreshAll, updateParams,
  } = configuration;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [published, setPublished] = useState<{ version: number; draftId: string }>();
  const check = useQuery({
    queryKey: [...configurationKeys.check(screenId), draftId],
    queryFn: ({ signal }) => platformBindings(request).check(screenId, { draftId }, signal),
    enabled: Boolean(draftId),
    retry: false,
  });
  const live = useQuery({
    queryKey: [...configurationKeys.published(screenId), activeVersion?.version],
    queryFn: ({ signal }) => platformBindings(request).publishedVersion(screenId, activeVersion!.version!, signal),
    enabled: Boolean(activeVersion),
    retry: false,
  });
  const labels = useMemo<ChangeLabels>(() => ({
    asset: (id) => options?.assets?.find((asset) => asset.id === id)?.name ?? (id ? `资产 ${id}` : '未指定'),
    template: (id) => options?.templates?.find((template) => template.id === id)?.name ?? (id ? `模板 ${id}` : '未选择'),
    parameter: (sceneTypeKey, key) => typesByKey.get(sceneTypeKey ?? '')?.parameters?.find((item) => item.parameterKey === key)?.name ?? key,
  }), [options, typesByKey]);
  // Until the live version has been read nothing can be called new; a screen without one starts from scratch.
  const comparable = status !== 'loading' && !configuration.versionsQuery.isError && (!activeVersion || live.isSuccess);
  const typesReady = !planMode || (Boolean(configuration.sceneTypesQuery.data) && !configuration.sceneTypesQuery.isError);
  const changes = useMemo(
    () => (comparable ? bindingChanges(live.data?.bindings, bindings, labels) : []),
    [comparable, live.data, bindings, labels],
  );
  const equipment = planMode
    ? equipmentSummary(tree, bindings?.scenes, configuration.types, bindings?.plan?.plannedEquipmentAssetIds)
    : undefined;
  const result = check.data;
  const issues = result?.issues ?? [];
  const liveVersion = activeVersion?.version;

  async function publish() {
    if (!bindings || !draftId || !result?.canPublish || result.draftId !== draftId) return;
    if (planMode && !result.bindingRevision) return;
    setBusy(true);
    setError('');
    try {
      const response = await platformBindings(request).apply(screenId, {
        draftId,
        bindingRevision: planMode ? result.bindingRevision : undefined,
      });
      if (response?.version == null) throw new Error('未收到发布版本，请重试');
      setPublished({ version: response.version, draftId });
      await refreshAll();
    } catch (cause) {
      if (cause instanceof SwaggerException && cause.status === 409) {
        setError('配置或点位绑定已变更，已重新质检，请复核后再发布');
        void check.refetch();
        void refreshAll();
      } else {
        setError(screenRequestError(cause, '无法发布，请重试', '当前账号没有发布驾驶舱的权限', SCENE_ISSUES));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfigurationBody>
      <PlatformGridToolbar
        title={(
          <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>
            {status === 'pending' && liveVersion ? `生效版 v${liveVersion}，草稿有未发布变更` : DRAFT_LABELS[status]}
          </PlatformText>
        )}
        actionsEnd={status === 'published' ? (
          <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>没有待发布的变更</PlatformText>
        ) : (
          <Button
            size="small" variant="contained" disableElevation
            disabled={busy || check.isFetching || !result?.canPublish || result.draftId !== draftId || (planMode && !result.bindingRevision) || !comparable || !typesReady}
            onClick={() => void publish()}
          >
            发布
          </Button>
        )}
      />
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', px: 1.5, pb: 2 }} aria-busy={check.isFetching || undefined}>
        <Box sx={configurationStackSx}>
          {published && published.draftId === draftId && <Alert severity="success" sx={{ mt: 1.5 }}>已发布 v{published.version}</Alert>}
          {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
          {check.isError && (
            <Alert severity="error" sx={{ mt: 1.5 }} action={<Button color="inherit" onClick={() => void check.refetch()}>重试</Button>}>
              {screenRequestError(check.error, '无法完成质检')}
            </Alert>
          )}
          {live.isError && (
            <Alert severity="error" sx={{ mt: 1.5 }} action={<Button color="inherit" onClick={() => void live.refetch()}>重试</Button>}>
              {screenRequestError(live.error, '无法读取生效版本')}
            </Alert>
          )}
          <Box sx={{ mt: 1.5 }}>
            <PlatformPropertyCard
              variant="flush"
              columns={{ xs: 1, sm: 2, md: planMode ? 4 : 3 }}
              items={[
                { label: '草稿', value: DRAFT_LABELS[status] },
                ...(planMode ? [{
                  label: '设备',
                  value: `投用 ${result?.equipmentCoverage?.inServiceCount ?? equipment?.inService} / 已建 ${result?.equipmentCoverage?.assignedCount ?? equipment?.assigned}，${
                    result?.equipmentCoverage?.plannedCount != null ? `计划 ${result.equipmentCoverage.plannedCount}`
                      : result ? '计划范围未确认'
                        : equipment?.planned != null ? `计划 ${equipment.planned}` : '计划范围未确认'}`,
                }] : []),
                { label: '点位', value: `已绑定 ${result?.boundPoints ?? '—'} / 共 ${result?.requiredPoints ?? '—'}` },
                {
                  label: '质检', value: result ? (result.canPublish ? '通过' : `${issues.length} 项问题`) : '—',
                  status: !result ? undefined : result.canPublish ? 'success' : 'error',
                },
              ]}
            />
          </Box>
          <ConfigurationSection title={`本次发布变更（${changes.length}）`} />
          <TableContainer sx={{ maxHeight: 320, overflow: 'auto' }}>
            <Table size="small" stickyHeader aria-label="发布变更" sx={[configurationTableSx, { minWidth: 480 }]}>
              <TableHead>
                <TableRow>
                  <TableCell scope="col" sx={{ width: '34%' }}>{planMode ? '实例' : '位置'}</TableCell>
                  <TableCell scope="col">变更</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {changes.map((change) => (
                  <TableRow key={change.sceneKey} hover>
                    <TableCell component="th" scope="row" sx={{ whiteSpace: 'nowrap' }}>{sceneTitle(configuration, change.sceneKey, live.data?.bindings)}</TableCell>
                    <TableCell><PlatformText level="compact" component="div">{change.changes.join('，')}</PlatformText></TableCell>
                  </TableRow>
                ))}
                {!changes.length && (
                  <TableRow>
                    <TableCell colSpan={2}>
                      <ConfigurationEmpty>
                        {status === 'published' ? '草稿与生效版一致'
                          : !comparable ? (configuration.versionsQuery.isError ? '未取得版本列表' : live.isError ? '未取得生效版本' : '正在读取版本…')
                            : '没有变更'}
                      </ConfigurationEmpty>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <ConfigurationSection title={`待处理问题（${issues.length}）`} />
          <TableContainer sx={{ maxHeight: 360, overflow: 'auto' }}>
            <Table size="small" stickyHeader aria-label="质检问题" sx={[configurationTableSx, { minWidth: 560 }]}>
              <TableHead>
                <TableRow>
                  <TableCell scope="col" sx={{ width: '12%' }}>类别</TableCell>
                  <TableCell scope="col" sx={{ width: '38%' }}>对象</TableCell>
                  <TableCell scope="col">原因</TableCell>
                  <TableCell scope="col" align="right">操作</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {issues.map((issue) => {
                  const target = issueTarget(issue);
                  return (
                    <TableRow key={`${issue.sheet}:${issue.key}:${issue.code}`} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{SHEET_LABELS[issue.sheet ?? ''] ?? issue.sheet}</TableCell>
                      <TableCell sx={{ overflowWrap: 'anywhere' }}>{objectLabel(configuration, issue)}</TableCell>
                      <TableCell>
                        <PlatformStatusIndicator
                          status="error" variant="dot" size="small"
                          label={SCENE_ISSUES[issue.code ?? ''] ?? issue.code ?? '—'}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {target ? (
                          <Button size="small" onClick={() => updateParams((next) => {
                            for (const key of ['scene', 'add', 'parent', 'plan', 'pq', 'section', 'status', 'page', 'batch', 'scope']) next.delete(key);
                            next.set('tab', target.tab);
                            for (const [name, value] of Object.entries(target.params)) next.set(name, value);
                          })}
                          >
                            定位
                          </Button>
                        ) : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!issues.length && (
                  <TableRow>
                    <TableCell colSpan={4}>
                      <ConfigurationEmpty>{result ? '质检通过，没有待处理问题' : '尚未取得质检结果'}</ConfigurationEmpty>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      </Box>
    </ConfigurationBody>
  );
}
