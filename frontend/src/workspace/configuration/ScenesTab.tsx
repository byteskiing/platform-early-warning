import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tooltip,
} from '@mui/material';
import { DeleteOutline } from '@mui/icons-material';
import {
  PLATFORM_TREE_NODE_LAYOUT, PlatformGridToolbar, PlatformSearchField, PlatformStatusIndicator, PlatformText,
  PlatformTonalCallout, type PlatformStatusTone,
} from '@designer-common/mui-theme';
import { sceneDisplayName } from '../../screens/coal-to-olefins/points';
import { equipmentParameterTemplateUrl } from '../../providers/runtimeConfig';
import { saveScenePlan, screenRequestError } from '../../providers/platformScreens';
import type { AssetChoice, EquipmentParameterTemplate, ImportRequirement } from '../../providers/generated/early-warning-api-client';
import { useConfiguration, usePointRequirements, type ConfigurationContextValue } from './ConfigurationContext';
import {
  ConfigurationBody, ConfigurationEmpty, configurationSecondaryTextSx, configurationTableSx,
} from './ConfigurationLayout';
import { equipmentSummary, removeInstance, sceneCoverage, sceneState, type SceneCoverage, type SceneState } from './configurationModel';
import { SceneInstanceDrawer } from './SceneInstanceDrawer';
import { PlanScopeDialog } from './PlanScopeDialog';
import { bindingStatus } from './BindingTables';

const STATE_PRESENTATION: Record<SceneState, { label: string; tone: PlatformStatusTone }> = {
  group: { label: '分组', tone: 'neutral' },
  unassigned: { label: '待指定资产', tone: 'warning' },
  inservice: { label: '已投用', tone: 'success' },
  outofservice: { label: '未投用', tone: 'neutral' },
};

/** State that belongs to one tab only and is dropped when the operator moves on. */
const TAB_STATE_PARAMS = ['scene', 'add', 'parent', 'plan', 'pq', 'status', 'section', 'page', 'batch'] as const;

interface SceneRow {
  key: string;
  depth: number;
  name: string;
  code: string;
  typeName: string;
  state: SceneState;
  asset?: AssetChoice;
  template?: EquipmentParameterTemplate;
  hasParameters: boolean;
  hasChildren: boolean;
  isRoot: boolean;
  inService: boolean;
  coverage?: SceneCoverage;
}

function sceneRows(configuration: ConfigurationContextValue, points: ImportRequirement[] | undefined): SceneRow[] {
  const { tree, scenesByKey, options, typesByKey, planMode, bindings } = configuration;
  const instances = new Map((bindings?.plan?.instances ?? []).map((instance) => [instance.sceneKey, instance]));
  return tree.nodes.map(({ entry, depth }) => {
    const key = entry.sceneKey ?? '';
    const binding = scenesByKey.get(key);
    const type = typesByKey.get(entry.sceneTypeKey ?? '');
    const optional = new Set(instances.get(key)?.optionalParameters ?? []);
    const needsPoints = Boolean(type?.parameters?.some((parameter) => parameter.required || optional.has(parameter.parameterKey ?? '')));
    const state = sceneState(entry, binding, type?.kind, !planMode, needsPoints);
    return {
      key,
      depth,
      state,
      name: planMode ? entry.displayName || type?.name || key : sceneDisplayName(key),
      code: entry.numberLabel ?? key,
      typeName: type?.name ?? entry.sceneTypeKey ?? '',
      asset: binding ? options?.assets?.find((item) => item.id === binding.assetId) : undefined,
      template: binding?.parameterTemplateId
        ? options?.templates?.find((item) => item.id === binding.parameterTemplateId) : undefined,
      hasParameters: needsPoints,
      hasChildren: tree.children.has(key),
      isRoot: !entry.parentSceneKey,
      inService: entry.inService !== false,
      coverage: entry.inService === false ? undefined : sceneCoverage(points, key, binding),
    };
  });
}

function CoverageCell({ row, onOpenCatalog }: { row: SceneRow; onOpenCatalog: () => void }) {
  const { coverage, template } = row;
  if (!coverage) return <PlatformText level="compact" sx={configurationSecondaryTextSx}>—</PlatformText>;
  if (coverage.blocked) {
    return <PlatformText level="compact" sx={configurationSecondaryTextSx}>{bindingStatus(coverage.blocked)}</PlatformText>;
  }
  return (
    <Box>
      <PlatformText level="compact" component="div">{coverage.covered} / {coverage.total}</PlatformText>
      {coverage.missing.length > 0 && (
        <Box component="details">
          <Box component="summary" sx={(theme) => ({ cursor: 'pointer', color: theme.platform.brand.primary.main })}>
            查看 {coverage.missing.length} 个缺项
          </Box>
          <Box component="ul" sx={{ my: 0.5, pl: 2, overflowWrap: 'anywhere' }}>
            {coverage.missing.map((parameterKey) => (
              <PlatformText level="helper" component="li" key={parameterKey}>{parameterKey}</PlatformText>
            ))}
          </Box>
          {template?.id != null && (
            <Link
              href={equipmentParameterTemplateUrl(template.id)} target="_blank" rel="noopener noreferrer" onClick={onOpenCatalog}
              sx={(theme) => ({ fontSize: theme.platform.typography.bodySm.fontSize, color: theme.platform.brand.primary.main })}
            >
              去设备管理补参数
            </Link>
          )}
        </Box>
      )}
    </Box>
  );
}

export function ScenesTab() {
  const configuration = useConfiguration();
  const { status, planMode, bindings, types, sceneTypesQuery, tree, noteCatalogOpened, updateParams } = configuration;
  const [params] = useSearchParams();
  const points = usePointRequirements('draft');
  const [removing, setRemoving] = useState<{ row: SceneRow; draftId: string | undefined } | null>(null);
  const search = params.get('pq') ?? '';
  const needle = search.trim().toLowerCase();
  const rows = useMemo(() => sceneRows(configuration, points.data?.rows), [configuration, points.data?.rows]);
  const visible = rows.filter((row) => !needle || [row.name, row.code, row.typeName, row.asset?.name, row.asset?.path, row.template?.name]
    .some((value) => value?.toLowerCase().includes(needle)));
  const summary = useMemo(() => (planMode
    ? equipmentSummary(tree, bindings?.scenes, types, bindings?.plan?.plannedEquipmentAssetIds)
    : undefined), [planMode, tree, bindings, types]);
  const requested = params.get('scene') || undefined;
  const editing = requested && tree.byKey.has(requested) ? requested : undefined;
  const adding = planMode && params.get('add') === '1';
  const planning = planMode && params.get('plan') === '1';
  const openTab = (tab: 'points' | 'publish') => updateParams((next) => {
    for (const key of TAB_STATE_PARAMS) next.delete(key);
    next.set('tab', tab);
    if (tab === 'points') next.set('scope', 'draft');
  });

  if (planMode && (!sceneTypesQuery.data || sceneTypesQuery.isError)) {
    return <ConfigurationBody>{sceneTypesQuery.isPending && <ConfigurationEmpty>正在读取场景类型…</ConfigurationEmpty>}</ConfigurationBody>;
  }

  return (
    <ConfigurationBody>
      {status === 'pending' && (
        <Box sx={{ px: 1.5, pt: 1 }}>
          <PlatformTonalCallout
            severity="info"
            action={(
              <Box sx={{ display: 'flex', gap: 0.75 }}>
                <Button size="small" onClick={() => openTab('points')}>参数与点位</Button>
                <Button size="small" variant="contained" disableElevation onClick={() => openTab('publish')}>质检与发布</Button>
              </Box>
            )}
          >
            草稿有未发布变更
          </PlatformTonalCallout>
        </Box>
      )}
      <PlatformGridToolbar
        title={(
          <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>
            {planMode
              ? `设备投用 ${summary?.inService} / ${summary?.assigned} 已建，${summary?.planned != null ? `计划 ${summary.planned}` : '计划范围未确认'}`
              : `已映射 ${rows.filter((row) => row.state === 'inservice').length} / ${rows.length}`}
          </PlatformText>
        )}
        actions={planMode ? (
          <>
            <Button size="small" variant="outlined" onClick={() => updateParams((next) => {
              next.delete('scene');
              next.delete('add');
              next.set('plan', '1');
            })}>计划范围</Button>
            <Button size="small" variant="contained" disableElevation onClick={() => updateParams((next) => {
              next.delete('scene');
              next.delete('plan');
              next.set('add', '1');
            })}>
              新增实例
            </Button>
          </>
        ) : undefined}
        actionsEnd={(
          <PlatformSearchField
            value={search}
            onChange={(value) => updateParams((next) => {
              if (value) next.set('pq', value);
              else next.delete('pq');
            }, { replace: true })}
            label="搜索实例、类型或资产"
          />
        )}
      />
      <TableContainer tabIndex={0} role="region" aria-label="场景实例" sx={{ flex: 1, minHeight: 120, overflow: 'auto' }}>
        <Table size="small" stickyHeader sx={[configurationTableSx, { minWidth: 900 }]}>
          <TableHead>
            <TableRow>
              <TableCell scope="col" sx={{ width: '24%' }}>{planMode ? '实例' : '位置'}</TableCell>
              {planMode && <TableCell scope="col" sx={{ width: '11%' }}>类型</TableCell>}
              <TableCell scope="col" sx={{ width: '24%' }}>资产</TableCell>
              <TableCell scope="col" sx={{ width: '17%' }}>参数模板</TableCell>
              <TableCell scope="col">参数覆盖</TableCell>
              <TableCell scope="col">已绑定</TableCell>
              <TableCell scope="col">状态</TableCell>
              <TableCell scope="col" align="right">操作</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map((row) => {
              const state = STATE_PRESENTATION[row.state];
              const assetLabel = row.asset
                ? [row.asset.name, row.asset.path !== row.asset.name && row.asset.path].filter(Boolean).join(' · ')
                : row.state === 'group' ? '分组' : '未指定';
              return (
                <TableRow key={row.key} hover>
                  <TableCell
                    component="th" scope="row" sx={{ whiteSpace: 'nowrap',
                      pl: PLATFORM_TREE_NODE_LAYOUT.basePaddingLeftPx + row.depth * PLATFORM_TREE_NODE_LAYOUT.indentStepPx }}
                  >
                    <PlatformText level="compact" component="div">{row.name}</PlatformText>
                    <PlatformText level="helper" component="div" sx={configurationSecondaryTextSx}>{row.code}</PlatformText>
                  </TableCell>
                  {planMode && <TableCell sx={{ whiteSpace: 'nowrap' }}><PlatformText level="compact">{row.typeName}</PlatformText></TableCell>}
                  <TableCell>
                    <PlatformText level="compact" component="div" sx={row.asset ? undefined : configurationSecondaryTextSx}>{assetLabel}</PlatformText>
                  </TableCell>
                  <TableCell>
                    <PlatformText level="compact" component="div" sx={row.template ? undefined : configurationSecondaryTextSx}>
                      {row.template?.name ?? (row.asset && row.hasParameters ? '未选择' : '—')}
                    </PlatformText>
                  </TableCell>
                  <TableCell><CoverageCell row={row} onOpenCatalog={noteCatalogOpened} /></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <PlatformText level="compact" sx={configurationSecondaryTextSx}>
                      {row.coverage && !row.coverage.blocked ? `${row.coverage.bound} / ${row.coverage.covered}` : '—'}
                    </PlatformText>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <PlatformStatusIndicator
                      status={state.tone} variant="dot" size="small"
                      label={!planMode && row.state === 'inservice' ? '已映射'
                        : planMode && !row.inService && (row.state === 'group' || row.state === 'unassigned')
                          ? `${state.label} · 未投用` : state.label}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                      <Button size="small" onClick={() => updateParams((next) => {
                        next.set('scene', row.key);
                        next.delete('add');
                      })}
                      >
                        配置
                      </Button>
                      {planMode && (
                        <Tooltip title={row.isRoot ? '全厂根实例不可移除' : row.hasChildren ? '先移除子实例' : '移除实例'}>
                          <span>
                            <IconButton
                              size="small" aria-label={`移除实例 ${row.code}`} disabled={row.isRoot || row.hasChildren}
                              onClick={() => setRemoving({ row, draftId: configuration.draftId })} sx={(theme) => ({ color: theme.platform.text.secondary })}
                            >
                              <DeleteOutline fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </Box>
                  </TableCell>
                </TableRow>
              );
            })}
            {!visible.length && (
              <TableRow>
                <TableCell colSpan={planMode ? 8 : 7}>
                  <ConfigurationEmpty>{rows.length ? '没有匹配的实例' : '当前驾驶舱暂无场景'}</ConfigurationEmpty>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      {!planning && (editing || adding) && (
        <SceneInstanceDrawer
          key={editing ?? 'new'}
          sceneKey={editing}
          parentKey={params.get('parent') || undefined}
          onClose={() => updateParams((next) => {
            for (const key of ['scene', 'add', 'parent']) next.delete(key);
          })}
        />
      )}
      {planning && <PlanScopeDialog onClose={() => updateParams((next) => next.delete('plan'))} />}
      <RemoveInstanceDialog row={removing?.row ?? null} draftId={removing?.draftId} onCancel={() => setRemoving(null)} onRemoved={() => setRemoving(null)} />
    </ConfigurationBody>
  );
}

function RemoveInstanceDialog({ row, draftId, onCancel, onRemoved }: {
  row: SceneRow | null;
  draftId?: string;
  onCancel: () => void;
  onRemoved: () => void;
}) {
  const { screenId, request, acceptDraft } = useConfiguration();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    if (!row) return;
    setBusy(true);
    setError('');
    try {
      await acceptDraft(await saveScenePlan(screenId, draftId, (plan) => removeInstance(plan, row.key), request));
      onRemoved();
    } catch (cause) {
      setError(screenRequestError(cause, '无法移除实例，请重试'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(row)} onClose={busy ? undefined : onCancel} maxWidth="xs" fullWidth aria-labelledby="remove-instance-title">
      <DialogTitle id="remove-instance-title">移除实例</DialogTitle>
      <DialogContent>
        <PlatformText level="body" component="p">
          从草稿移除{row ? ` ${row.code} ${row.name}` : ''}？已发布的版本不受影响。
        </PlatformText>
        {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onCancel}>取消</Button>
        <Button color="error" variant="contained" disableElevation disabled={busy} onClick={() => void remove()}>移除</Button>
      </DialogActions>
    </Dialog>
  );
}
