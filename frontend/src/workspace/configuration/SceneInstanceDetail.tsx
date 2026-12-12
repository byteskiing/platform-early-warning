import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Autocomplete, Box, Button, Checkbox, FormControlLabel, IconButton, Link, ListItemText, MenuItem, Select,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { DeleteOutline } from '@mui/icons-material';
import {
  PlatformFormGrid, PlatformFormSection, PlatformFormSwitch, PlatformPropertyCard, PlatformStatusIndicator,
  PlatformText, PlatformWorkspaceDetailBody, PlatformWorkspaceDetailHeader, platformMuiPatterns,
  type PlatformPropertyItemConfig, type PlatformStatusTone,
} from '@designer-common/mui-theme';
import type {
  AssetChoice, EquipmentParameterTemplate, ImportRequirement,
} from '../../providers/generated/early-warning-api-client';
import { sceneDisplayName } from '../../screens/coal-to-olefins/points';
import { equipmentParameterTemplateUrl } from '../../providers/runtimeConfig';
import { platformBindings, saveScenePlan, SCENE_ISSUES, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration, type ConfigurationContextValue } from './ConfigurationContext';
import {
  ConfigurationSection, configurationSecondaryTextSx, configurationStackSx, configurationTableSx,
} from './ConfigurationLayout';
import {
  ancestorAssets, applyInstanceEdit, assetsWithinScope, compatibleTemplates, nearestScopeAsset, replaceSceneBinding,
  sceneCoverage, sceneState, selectedTemplateCoverage, uniqueCompleteTemplate, type InstanceEdit, type SceneCoverage,
  type SceneState,
} from './configurationModel';
import { bindingStatus } from './BindingTables';
import { assetLabel, DiscardDialog, Field, scenePath, useUnsavedGuard } from './SceneInstanceDrawer';

export const STATE_PRESENTATION: Record<SceneState, { label: string; tone: PlatformStatusTone }> = {
  group: { label: '分组', tone: 'neutral' },
  unassigned: { label: '待指定资产', tone: 'warning' },
  inservice: { label: '已投用', tone: 'success' },
  outofservice: { label: '未投用', tone: 'neutral' },
};

export interface SceneRow {
  key: string;
  depth: number;
  name: string;
  code: string;
  typeName: string;
  kind?: string;
  state: SceneState;
  asset?: AssetChoice;
  template?: EquipmentParameterTemplate;
  hasParameters: boolean;
  hasChildren: boolean;
  isRoot: boolean;
  inService: boolean;
  coverage?: SceneCoverage;
}

export function sceneStateDisplay(row: Pick<SceneRow, 'state' | 'inService'>, planMode: boolean) {
  const presentation = STATE_PRESENTATION[row.state];
  const label = !planMode && row.state === 'inservice' ? '已映射'
    : planMode && !row.inService && (row.state === 'group' || row.state === 'unassigned')
      ? `${presentation.label} · 未投用` : presentation.label;
  return { ...presentation, label };
}

export function sceneRows(configuration: ConfigurationContextValue, points: ImportRequirement[] | undefined): SceneRow[] {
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
      kind: type?.kind ?? undefined,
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

export function CoverageCell({ row, onOpenCatalog }: { row: SceneRow; onOpenCatalog: () => void }) {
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

interface DetailProps {
  sceneKey: string;
  row: SceneRow;
  descendants: SceneRow[];
  canAddChild: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSelectChild: (childKey: string) => void;
  onAddChild: () => void;
  onViewPoints: () => void;
  onRemove: () => void;
}

/** Single-level detail and inline edit surface for the selected scene instance. */
export function SceneInstanceDetail(props: DetailProps) {
  const {
    sceneKey, row, descendants, canAddChild, editing, onStartEdit, onCancelEdit, onSaved, onDirtyChange,
    onSelectChild, onAddChild, onViewPoints, onRemove,
  } = props;
  const { planMode, tree, typesByKey, bindings, options, noteCatalogOpened } = useConfiguration();
  const state = sceneStateDisplay(row, planMode);
  const parentPath = scenePath(tree, typesByKey, sceneKey);
  const title = row.code !== row.name ? `${row.code} ${row.name}` : row.name;
  const subtitle = [row.typeName, parentPath].filter(Boolean).join(' · ') || undefined;

  if (editing) {
    return (
      <EditInstanceInline
        key={sceneKey}
        sceneKey={sceneKey}
        title={title}
        subtitle={subtitle}
        stateLabel={state.label}
        stateTone={state.tone}
        onCancel={onCancelEdit}
        onSaved={onSaved}
        onDirtyChange={onDirtyChange}
      />
    );
  }

  const node = tree.byKey.get(sceneKey)?.entry;
  const instance = bindings?.plan?.instances?.find((item) => item.sceneKey === sceneKey);
  const type = typesByKey.get(node?.sceneTypeKey ?? '');
  const typeAnchors = options && type ? (bindings?.plan ? [] : []) : [];
  void typeAnchors;
  const optional = (type?.parameters ?? []).filter((parameter) => !parameter.required);
  const selectedOptional = optional
    .filter((parameter) => (instance?.optionalParameters ?? []).includes(parameter.parameterKey ?? ''))
    .map((parameter) => parameter.name || parameter.parameterKey);
  const collectionAsset = instance?.collectionAssetId != null
    ? options?.assets?.find((item) => item.id === instance.collectionAssetId)
    : undefined;

  const items: PlatformPropertyItemConfig[] = [
    ...(planMode ? [{ key: 'type', label: '类型', value: row.typeName || '—' }] : []),
    {
      key: 'state',
      label: '状态',
      value: <PlatformStatusIndicator status={state.tone} variant="dot" size="small" label={state.label} />,
    },
    {
      key: 'asset',
      label: '资产',
      value: row.asset ? assetLabel(row.asset) : row.state === 'group' ? '分组' : '未指定',
    },
    {
      key: 'template',
      label: '参数模板',
      value: row.template?.name ?? (row.asset && row.hasParameters ? '未选择' : '—'),
    },
    {
      key: 'coverage',
      label: '参数覆盖',
      value: <CoverageCell row={row} onOpenCatalog={noteCatalogOpened} />,
    },
    {
      key: 'bound',
      label: '已绑定',
      value: row.coverage && !row.coverage.blocked ? `${row.coverage.bound} / ${row.coverage.covered}` : '—',
    },
    ...(planMode && (instance?.collectionAssetId != null || row.asset) ? [{
      key: 'collection',
      label: '采集资产',
      value: instance?.collectionAssetId != null
        ? (collectionAsset ? assetLabel(collectionAsset) : `资产 ${instance.collectionAssetId}（不可用）`)
        : '随资产',
    }] : []),
    ...(planMode && instance?.anchorKey ? [{
      key: 'anchor',
      label: '位置',
      value: instance.anchorKey,
    }] : []),
    ...(planMode && optional.length > 0 ? [{
      key: 'optional',
      label: '可选参数',
      value: selectedOptional.length ? selectedOptional.join('、') : '无',
      colSpan: { xs: 1, sm: 2, md: 3 },
    }] : []),
  ];

  return (
    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <PlatformWorkspaceDetailHeader
        title={title}
        subtitle={subtitle}
        actions={(
          <>
            <PlatformStatusIndicator status={state.tone} variant="dot" size="small" label={state.label} />
            {planMode && canAddChild && (
              <Button size="small" variant="outlined" onClick={onAddChild}>新增子实例</Button>
            )}
            {row.inService && row.asset && row.template && (
              <Button size="small" variant="outlined" onClick={onViewPoints}>查看点位</Button>
            )}
            <Button size="small" variant="contained" disableElevation onClick={onStartEdit}>编辑</Button>
            {planMode && (
              <Tooltip title={row.isRoot ? '全厂根实例不可移除' : row.hasChildren ? '先移除子实例' : '移除实例'}>
                <span>
                  <IconButton
                    size="small" aria-label={`移除实例 ${row.code}`} disabled={row.isRoot || row.hasChildren}
                    onClick={onRemove} sx={(theme) => ({ color: theme.platform.text.secondary })}
                  >
                    <DeleteOutline fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            )}
          </>
        )}
      />
      <PlatformWorkspaceDetailBody>
        <Box sx={configurationStackSx}>
          <PlatformPropertyCard variant="flush" columns={{ xs: 1, sm: 2, md: 3 }} items={items} />
          {(descendants.length > 0 || (planMode && canAddChild)) && (
            <Box sx={{ mt: 2 }}>
              <ConfigurationSection title={`下属实例（${descendants.length}）`} />
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small" aria-label="下属实例" sx={[configurationTableSx, { minWidth: 680 }]}>
                  <TableHead>
                    <TableRow>
                      <TableCell scope="col">实例</TableCell>
                      {planMode && <TableCell scope="col">类型</TableCell>}
                      <TableCell scope="col">资产</TableCell>
                      <TableCell scope="col">参数模板</TableCell>
                      <TableCell scope="col">参数覆盖</TableCell>
                      <TableCell scope="col">已绑定</TableCell>
                      <TableCell scope="col">状态</TableCell>
                      <TableCell scope="col" align="right">操作</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {descendants.map((child) => {
                      const childState = sceneStateDisplay(child, planMode);
                      const childAsset = child.asset
                        ? assetLabel(child.asset)
                        : child.state === 'group' ? '分组' : '未指定';
                      return (
                        <TableRow key={child.key} hover>
                          <TableCell component="th" scope="row" sx={{ whiteSpace: 'nowrap' }}>
                            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5 }}>
                              <PlatformText level="compact" component="span">{child.name}</PlatformText>
                              {child.code !== child.name && (
                                <PlatformText level="helper" component="span" sx={configurationSecondaryTextSx}>{child.code}</PlatformText>
                              )}
                            </Box>
                          </TableCell>
                          {planMode && (
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              <PlatformText level="compact">{child.typeName}</PlatformText>
                            </TableCell>
                          )}
                          <TableCell>
                            <PlatformText level="compact" component="div" sx={child.asset ? undefined : configurationSecondaryTextSx}>
                              {childAsset}
                            </PlatformText>
                          </TableCell>
                          <TableCell>
                            <PlatformText level="compact" component="div" sx={child.template ? undefined : configurationSecondaryTextSx}>
                              {child.template?.name ?? (child.asset && child.hasParameters ? '未选择' : '—')}
                            </PlatformText>
                          </TableCell>
                          <TableCell><CoverageCell row={child} onOpenCatalog={noteCatalogOpened} /></TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <PlatformText level="compact" sx={configurationSecondaryTextSx}>
                              {child.coverage && !child.coverage.blocked ? `${child.coverage.bound} / ${child.coverage.covered}` : '—'}
                            </PlatformText>
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <PlatformStatusIndicator status={childState.tone} variant="dot" size="small" label={childState.label} />
                          </TableCell>
                          <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                            <Button size="small" onClick={() => onSelectChild(child.key)}>查看</Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {!descendants.length && (
                      <TableRow>
                        <TableCell colSpan={planMode ? 8 : 7} sx={{ py: 3, textAlign: 'center', borderBottom: 0 }}>
                          <PlatformText level="compact" sx={configurationSecondaryTextSx}>暂无下属实例</PlatformText>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </Box>
      </PlatformWorkspaceDetailBody>
    </Box>
  );
}

function EditInstanceInline({
  sceneKey, title, subtitle, stateLabel, stateTone, onCancel, onSaved, onDirtyChange,
}: {
  sceneKey: string;
  title: string;
  subtitle?: string;
  stateLabel: string;
  stateTone: PlatformStatusTone;
  onCancel: () => void;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const configuration = useConfiguration();
  const {
    screenId, request, draftId, bindings, options, typesByKey, anchors, tree, scenesByKey, acceptDraft, noteCatalogOpened,
  } = configuration;
  const node = tree.byKey.get(sceneKey)?.entry;
  const binding = scenesByKey.get(sceneKey);
  const instance = bindings?.plan?.instances?.find((item) => item.sceneKey === sceneKey);
  const planned = Boolean(instance);
  const type = typesByKey.get(node?.sceneTypeKey ?? '');
  const [initial] = useState<InstanceEdit>(() => ({
    assetId: binding?.assetId ?? null,
    parameterTemplateId: binding?.parameterTemplateId ?? null,
    displayName: instance?.displayName ?? null,
    inService: instance?.inService !== false,
    optionalParameters: [...(instance?.optionalParameters ?? [])],
    collectionAssetId: instance?.collectionAssetId ?? null,
    anchorKey: instance?.anchorKey ?? null,
  }));
  const [edit, setEdit] = useState(initial);
  const [baseDraftId] = useState(draftId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const dirty = JSON.stringify(edit) !== JSON.stringify(initial);
  useUnsavedGuard(dirty);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const patch = (changes: Partial<InstanceEdit>) => setEdit((current) => ({ ...current, ...changes }));

  // Plan instances keep their assigned asset. Fixed positions may be remapped.
  const assetLocked = planned && Boolean(binding);
  const asset = options?.assets?.find((item) => item.id === edit.assetId);
  const assigned = useMemo(
    () => new Set((bindings?.scenes ?? []).filter((scene) => scene.sceneKey !== sceneKey).map((scene) => scene.assetId)),
    [bindings?.scenes, sceneKey],
  );
  const assetOptions = useMemo(() => (assetLocked ? []
    : assetsWithinScope(options?.assets, planned ? nearestScopeAsset(tree, scenesByKey, sceneKey, false) : undefined)),
  [assetLocked, options?.assets, planned, tree, scenesByKey, sceneKey]);
  const compatible = compatibleTemplates(options?.templates, asset?.assetNodeTypeCode);
  const sortedOptional = useMemo(() => [...edit.optionalParameters].sort(), [edit.optionalParameters]);
  const coverage = useQuery({
    queryKey: ['early-warning-template-coverage', screenId, sceneKey, asset?.id, planned ? sortedOptional.join(',') : ''],
    queryFn: ({ signal }) => platformBindings(request).coverage(
      screenId, sceneKey, asset!.id!, planned ? true : undefined, planned ? sortedOptional : undefined, signal,
    ),
    enabled: Boolean(asset?.id),
    retry: false,
  });
  const suggested = useRef(new Set<number>());
  const userChangedAsset = useRef(false);
  useEffect(() => {
    if (!userChangedAsset.current || edit.parameterTemplateId || !asset?.id || !coverage.data || coverage.isFetching || coverage.isError) return;
    if (suggested.current.has(asset.id)) return;
    suggested.current.add(asset.id);
    const id = uniqueCompleteTemplate(coverage.data);
    if (id && compatible.some((item) => item.id === id)) patch({ parameterTemplateId: id });
  }, [asset?.id, compatible, coverage.data, coverage.isError, coverage.isFetching, edit.parameterTemplateId]);
  const match = coverage.data?.templates?.find((entry) => entry.templateId === edit.parameterTemplateId);
  const selected = selectedTemplateCoverage(coverage.data?.requiredParameterKeys, match);
  const typeAnchors = anchors.filter((item) => item.sceneTypeKey === type?.sceneTypeKey);
  const collectionAssets = ancestorAssets(options?.assets, edit.assetId);
  const optional = (type?.parameters ?? []).filter((parameter) => !parameter.required);
  const needsTemplate = Boolean(type?.parameters?.some((parameter) =>
    parameter.required || edit.optionalParameters.includes(parameter.parameterKey ?? '')));
  const fieldSx = platformMuiPatterns.field.form;

  async function save() {
    setBusy(true);
    setError('');
    try {
      const saved = planned
        ? await saveScenePlan(screenId, baseDraftId, (plan) => applyInstanceEdit(plan, sceneKey, edit), request)
        : await platformBindings(request).draftPUT(screenId, {
          draftId: baseDraftId, bindings: replaceSceneBinding(bindings, sceneKey, edit.assetId, edit.parameterTemplateId),
        });
      await acceptDraft(saved);
      onSaved();
    } catch (cause) {
      setError(screenRequestError(cause, '无法保存实例，请重试', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <PlatformWorkspaceDetailHeader
          title={title}
          subtitle={subtitle}
          actions={<PlatformStatusIndicator status={stateTone} variant="dot" size="small" label={stateLabel} />}
        />
        <PlatformWorkspaceDetailBody>
          <Box sx={{ maxWidth: 560 }}>
            <PlatformFormGrid>
              {planned && (
                <Field label="显示名称" fullWidth>
                  {({ labelId, inputId }) => (
                    <TextField
                      id={inputId} size="small" fullWidth disabled={busy} value={edit.displayName ?? ''} sx={fieldSx}
                      onChange={(event) => patch({ displayName: event.target.value || null })}
                      slotProps={{ htmlInput: { 'aria-labelledby': labelId, maxLength: 200 } }}
                    />
                  )}
                </Field>
              )}
              {planned && typeAnchors.length > 0 && (
                <Field label="位置" fullWidth>
                  {({ labelId, inputId }) => (
                    <Select
                      id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={busy} sx={fieldSx}
                      value={edit.anchorKey ?? ''}
                      onChange={(event) => patch({ anchorKey: event.target.value || null })}
                      renderValue={(value) => typeAnchors.find((item) => item.anchorKey === value)?.anchorKey ?? '不指定'}
                    >
                      <MenuItem value="">不指定</MenuItem>
                      {typeAnchors.map((item) => <MenuItem key={item.anchorKey} value={item.anchorKey}>{item.anchorKey}</MenuItem>)}
                    </Select>
                  )}
                </Field>
              )}
              <PlatformFormSection title="资产与模板" />
              <Field label="资产" fullWidth>
                {({ labelId, inputId }) => (assetLocked ? (
                  <PlatformText level="compact" component="div" id={inputId} sx={{ py: 1 }}>
                    {asset ? assetLabel(asset) : edit.assetId}
                  </PlatformText>
                ) : (
                  <Autocomplete
                    id={inputId} size="small" fullWidth options={assetOptions} disabled={busy}
                    value={asset ?? null} getOptionKey={(item) => item.id!} getOptionLabel={assetLabel}
                    isOptionEqualToValue={(a, b) => a.id === b.id}
                    getOptionDisabled={(item) => assigned.has(item.id!)}
                    noOptionsText="该范围内没有可选资产"
                    onChange={(_, next) => {
                      userChangedAsset.current = Boolean(next?.id);
                      patch({ assetId: next?.id ?? null, parameterTemplateId: null, collectionAssetId: null });
                    }}
                    renderInput={({ inputProps, ...params }) => (
                      <TextField
                        {...params} size="small" sx={fieldSx} placeholder="搜索资产"
                        slotProps={{ htmlInput: { ...inputProps, 'aria-labelledby': labelId } }}
                      />
                    )}
                  />
                ))}
              </Field>
              <Field label="参数模板" fullWidth required={planned && needsTemplate}>
                {({ labelId, inputId }) => (
                  <>
                    <Select
                      id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={!asset || busy} sx={fieldSx}
                      value={edit.parameterTemplateId ?? ''}
                      onChange={(event) => patch({ parameterTemplateId: event.target.value === '' ? null : Number(event.target.value) })}
                      renderValue={(value: number | string) => (value === ''
                        ? (asset ? '未选择' : '—')
                        : options?.templates?.find((item) => item.id === value)?.name ?? `模板 ${value}（不可用）`)}
                    >
                      <MenuItem value="" disabled={!asset}>{asset ? '未选择' : '—'}</MenuItem>
                      {edit.parameterTemplateId != null && !compatible.some((item) => item.id === edit.parameterTemplateId) && (
                        <MenuItem value={edit.parameterTemplateId} disabled>
                          {options?.templates?.find((item) => item.id === edit.parameterTemplateId)?.name ?? `模板 ${edit.parameterTemplateId}（不可用）`}
                        </MenuItem>
                      )}
                      {compatible.map((item) => {
                        const stats = selectedTemplateCoverage(
                          coverage.data?.requiredParameterKeys, coverage.data?.templates?.find((entry) => entry.templateId === item.id),
                        );
                        return (
                          <MenuItem key={item.id} value={item.id}>
                            <ListItemText
                              primary={item.name}
                              secondary={stats
                                ? `覆盖 ${stats.covered} / ${stats.total}，已绑定 ${stats.bound}`
                                : coverage.isFetching ? '读取中' : undefined}
                            />
                          </MenuItem>
                        );
                      })}
                    </Select>
                    {selected && selected.missing.length > 0 && (
                      <PlatformText level="helper" component="div" sx={{ mt: 0.5 }}>
                        {`缺项：${selected.missing.join('、')}`}
                        {edit.parameterTemplateId && (
                          <>
                            {'　'}
                            <Link
                              href={equipmentParameterTemplateUrl(edit.parameterTemplateId)} target="_blank" rel="noopener noreferrer"
                              onClick={noteCatalogOpened}
                              sx={(theme) => ({ color: theme.platform.brand.primary.main, fontSize: theme.platform.typography.helper.fontSize })}
                            >
                              去设备管理补参数
                            </Link>
                          </>
                        )}
                      </PlatformText>
                    )}
                    {asset && !compatible.length && (
                      <Link
                        href={equipmentParameterTemplateUrl()} target="_blank" rel="noopener noreferrer" onClick={noteCatalogOpened}
                        sx={(theme) => ({ mt: 0.5, color: theme.platform.brand.primary.main, fontSize: theme.platform.typography.helper.fontSize })}
                      >
                        新建参数模板
                      </Link>
                    )}
                  </>
                )}
              </Field>
              {planned && asset && (collectionAssets.length > 0 || edit.collectionAssetId != null) && (
                <Field label="采集资产" fullWidth>
                  {({ labelId, inputId }) => (
                    <Select
                      id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={busy} sx={fieldSx}
                      value={edit.collectionAssetId ?? ''}
                      onChange={(event) => patch({ collectionAssetId: event.target.value === '' ? null : Number(event.target.value) })}
                      renderValue={(value: number | string) => {
                        if (value === '') return '随资产';
                        const found = collectionAssets.find((item) => item.id === value);
                        return found ? assetLabel(found) : `资产 ${value}（不可用）`;
                      }}
                    >
                      <MenuItem value="">随资产</MenuItem>
                      {edit.collectionAssetId != null && !collectionAssets.some((item) => item.id === edit.collectionAssetId) && (
                        <MenuItem value={edit.collectionAssetId} disabled>{`资产 ${edit.collectionAssetId}（不可用）`}</MenuItem>
                      )}
                      {collectionAssets.map((item) => <MenuItem key={item.id} value={item.id}>{assetLabel(item)}</MenuItem>)}
                    </Select>
                  )}
                </Field>
              )}
              {planned && (
                <>
                  <PlatformFormSection title="投用" />
                  <PlatformFormSwitch
                    checked={edit.inService} disabled={busy} onLabel="已投用" offLabel="未投用"
                    onChange={(inService) => patch({ inService })}
                  />
                  {optional.length > 0 && (
                    <Field label="可选参数" fullWidth>
                      {() => (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                          {optional.map((parameter) => (
                            <FormControlLabel
                              key={parameter.parameterKey}
                              sx={{ mx: 0 }}
                              control={(
                                <Checkbox
                                  size="small" disabled={busy} checked={edit.optionalParameters.includes(parameter.parameterKey ?? '')}
                                  onChange={() => patch({
                                    optionalParameters: edit.optionalParameters.includes(parameter.parameterKey ?? '')
                                      ? edit.optionalParameters.filter((key) => key !== parameter.parameterKey)
                                      : [...edit.optionalParameters, parameter.parameterKey ?? ''],
                                  })}
                                />
                              )}
                              label={(
                                <Typography sx={(theme) => ({ fontSize: theme.platform.typography.bodySm.fontSize })}>
                                  {parameter.name || parameter.parameterKey}
                                  {parameter.unit && (
                                    <Typography component="span" sx={(theme) => ({ ml: 0.75, fontSize: theme.platform.typography.helper.fontSize, color: theme.platform.text.secondary })}>
                                      {parameter.unit}
                                    </Typography>
                                  )}
                                </Typography>
                              )}
                            />
                          ))}
                        </Box>
                      )}
                    </Field>
                  )}
                </>
              )}
            </PlatformFormGrid>
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
          </Box>
        </PlatformWorkspaceDetailBody>
        <Box sx={(theme) => ({
          display: 'flex', justifyContent: 'flex-end', gap: 1, px: 3, py: 1.25, flexShrink: 0,
          borderTop: `1px solid ${theme.platform.border.default}`,
          backgroundColor: theme.platform.surface.panel,
        })}
        >
          <Button disabled={busy} onClick={() => (dirty ? setDiscard(true) : onCancel())}>取消</Button>
          <Button variant="contained" disableElevation disabled={busy || !dirty} onClick={() => void save()}>
            保存草稿
          </Button>
        </Box>
      </Box>
      <DiscardDialog open={discard} onStay={() => setDiscard(false)} onDiscard={onCancel} />
    </>
  );
}
