import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Autocomplete, Box, Button, Checkbox, Dialog, DialogActions, DialogTitle, Drawer, FormControlLabel, IconButton,
  Link, ListItemText, MenuItem, Select, TextField, Typography,
} from '@mui/material';
import { CloseOutlined } from '@mui/icons-material';
import {
  PlatformFormField, PlatformFormGrid, PlatformFormSection, PlatformFormSwitch, PlatformText, PlatformTitle,
  PlatformWorkspacePaneHeader, platformMuiPatterns, type PlatformFormFieldProps,
} from '@designer-common/mui-theme';
import type { AssetChoice, SceneType } from '../../providers/generated/early-warning-api-client';
import { equipmentParameterTemplateUrl } from '../../providers/runtimeConfig';
import { platformBindings, saveScenePlan, SCENE_ISSUES, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration } from './ConfigurationContext';
import { configurationSecondaryTextSx } from './ConfigurationLayout';
import {
  ancestorAssets, applyInstanceEdit, appendInstances, assetsWithinScope, compatibleTemplates, nearestScopeAsset,
  replaceSceneBinding, selectedTemplateCoverage, uniqueCompleteTemplate, type InstanceEdit, type SceneTree,
} from './configurationModel';
import { bindingStatus } from './BindingTables';

const assetLabel = (asset: AssetChoice) => [asset.name, asset.path !== asset.name && asset.path].filter(Boolean).join(' · ');

function scenePath(tree: SceneTree, typesByKey: ReadonlyMap<string, SceneType>, sceneKey: string): string {
  const names: string[] = [];
  const seen = new Set<string>();
  let key = tree.byKey.get(sceneKey)?.entry.parentSceneKey ?? undefined;
  while (key && !seen.has(key)) {
    seen.add(key);
    const entry = tree.byKey.get(key)?.entry;
    if (!entry) break;
    names.unshift(entry.displayName || typesByKey.get(entry.sceneTypeKey ?? '')?.name || key);
    key = entry.parentSceneKey ?? undefined;
  }
  return names.join(' / ');
}

function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);
}

/** A contextual drawer over the instance list: header, a left-aligned form column and a stable action band. */
function InstanceDrawer({ title, context, onClose, children, actions }: {
  title: string;
  context?: string;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Drawer
      anchor="right"
      open
      onClose={onClose}
      slotProps={{
        // The paper is the dialog; naming it there keeps a single dialog role.
        paper: {
          'aria-label': title,
          sx: (theme) => ({
            width: { xs: '100%', md: `${theme.platform.workspace.drawerWidthRatio * 100}%` },
            bgcolor: theme.platform.surface.panel,
            backgroundImage: 'none',
            borderLeft: `1px solid ${theme.platform.border.default}`,
          }),
        },
      }}
    >
      <Box sx={{ height: '100%', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <PlatformWorkspacePaneHeader>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <PlatformTitle level="sm" component="h2" noWrap>{title}</PlatformTitle>
              {context && <PlatformText level="compact" component="div" noWrap sx={configurationSecondaryTextSx}>{context}</PlatformText>}
            </Box>
            <IconButton size="small" aria-label="关闭" onClick={onClose} sx={platformMuiPatterns.button.toolbarIcon}>
              <CloseOutlined fontSize="small" />
            </IconButton>
          </Box>
        </PlatformWorkspacePaneHeader>
        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', px: 3, py: 2 }}>
          <Box sx={(theme) => ({
            width: { xs: '100%', md: `${theme.platform.workspace.drawerContentWidthRatio * 100}%` },
            minWidth: { md: 420 },
            maxWidth: 560,
          })}
          >
            {children}
          </Box>
        </Box>
        <Box sx={(theme) => ({
          display: 'flex', justifyContent: 'flex-end', gap: 1, px: 3, py: 1.25,
          borderTop: `1px solid ${theme.platform.border.default}`,
        })}
        >
          {actions}
        </Box>
      </Box>
    </Drawer>
  );
}

/** A labeled control; the label id is wired to the control for assistive technology. */
function Field({ label, children, ...rest }: Omit<PlatformFormFieldProps, 'label' | 'children'> & {
  label: string;
  children: (ids: { labelId: string; inputId: string }) => ReactNode;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const inputId = `${id}-input`;
  return (
    <PlatformFormField {...rest} label={<span id={labelId}>{label}</span>}>
      {children({ labelId, inputId })}
    </PlatformFormField>
  );
}

function DiscardDialog({ open, onStay, onDiscard }: { open: boolean; onStay: () => void; onDiscard: () => void }) {
  return (
    <Dialog open={open} onClose={onStay} maxWidth="xs" fullWidth aria-labelledby="discard-instance-title">
      <DialogTitle id="discard-instance-title">放弃未保存的修改？</DialogTitle>
      <DialogActions>
        <Button onClick={onStay}>继续编辑</Button>
        <Button color="error" variant="contained" disableElevation onClick={onDiscard}>放弃</Button>
      </DialogActions>
    </Dialog>
  );
}

function EditInstanceForm({ sceneKey, onClose }: { sceneKey: string; onClose: () => void }) {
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
      onClose();
    } catch (cause) {
      setError(screenRequestError(cause, '无法保存实例，请重试', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <InstanceDrawer
        title={`${node?.numberLabel ?? sceneKey} ${node?.displayName || type?.name || sceneKey}`}
        context={[type?.name, scenePath(tree, typesByKey, sceneKey)].filter(Boolean).join(' · ')}
        onClose={() => (dirty ? setDiscard(true) : onClose())}
        actions={(
          <>
            <Button disabled={busy} onClick={() => (dirty ? setDiscard(true) : onClose())}>取消</Button>
            <Button variant="contained" disableElevation disabled={busy || !dirty} onClick={() => void save()}>
              保存草稿
            </Button>
          </>
        )}
      >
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
      </InstanceDrawer>
      <DiscardDialog open={discard} onStay={() => setDiscard(false)} onDiscard={onClose} />
    </>
  );
}

function AddInstanceForm({ parentKey, onClose }: { parentKey?: string; onClose: () => void }) {
  const { screenId, request, draftId, bindings, options, types, typesByKey, anchors, tree, scenesByKey, acceptDraft } = useConfiguration();
  const [baseDraftId] = useState(draftId);
  const fieldSx = platformMuiPatterns.field.form;
  const root = tree.nodes[0]?.entry.sceneKey ?? '';
  const [parent, setParent] = useState(() => (parentKey && tree.byKey.has(parentKey) ? parentKey : root));
  const [sceneType, setSceneType] = useState('');
  const [selected, setSelected] = useState<AssetChoice[]>([]);
  const [unassigned, setUnassigned] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [anchorKey, setAnchorKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const dirty = unassigned || selected.length > 0 || Boolean(displayName || templateId || anchorKey);
  useUnsavedGuard(dirty);
  const close = () => (dirty ? setDiscard(true) : onClose());

  const hosts = tree.nodes.filter(({ entry }) => types.some((type) => type.parentTypes?.includes(entry.sceneTypeKey ?? '')));
  const parentType = tree.byKey.get(parent)?.entry.sceneTypeKey;
  const allowedTypes = types.filter((type) => type.parentTypes?.includes(parentType ?? ''));
  const assigned = new Set((bindings?.scenes ?? []).map((scene) => scene.assetId));
  const scopeAssets = useMemo(
    () => assetsWithinScope(options?.assets, nearestScopeAsset(tree, scenesByKey, parent, true)),
    [options?.assets, tree, scenesByKey, parent],
  );
  const scopeIds = useMemo(() => new Set(scopeAssets.map((asset) => asset.id)), [scopeAssets]);
  const templates = (options?.templates ?? []).filter((item) => selected.every(
    (asset) => compatibleTemplates([item], asset.assetNodeTypeCode).length > 0,
  ));
  const typeAnchors = anchors.filter((item) => item.sceneTypeKey === sceneType);

  useEffect(() => {
    if (sceneType && !allowedTypes.some((type) => type.sceneTypeKey === sceneType)) {
      setSceneType('');
      setSelected([]);
      setTemplateId(null);
      setAnchorKey('');
    } else if (!sceneType && allowedTypes.length === 1) {
      setSceneType(allowedTypes[0].sceneTypeKey ?? '');
    }
  }, [allowedTypes, sceneType]);
  useEffect(() => {
    setSelected((current) => (current.every((asset) => scopeIds.has(asset.id!)) ? current
      : current.filter((asset) => scopeIds.has(asset.id!))));
  }, [scopeIds]);
  async function save() {
    setBusy(true);
    setError('');
    try {
      const assets = unassigned ? [null] : selected;
      const saved = await saveScenePlan(screenId, baseDraftId, (plan) => appendInstances(plan, assets.map((asset) => ({
        parentReference: parent,
        sceneTypeKey: sceneType,
        assetId: asset?.id ?? null,
        parameterTemplateId: asset ? templateId : null,
        displayName: unassigned ? displayName.trim() || null : null,
        anchorKey: assets.length === 1 && anchorKey ? anchorKey : null,
      }))), request);
      await acceptDraft(saved);
      onClose();
    } catch (cause) {
      setError(screenRequestError(cause, '无法新增实例，请重试', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <InstanceDrawer
        title="新增实例"
        onClose={close}
        actions={(
          <>
            <Button disabled={busy} onClick={close}>取消</Button>
            <Button
              variant="contained" disableElevation disabled={busy || !sceneType || (!unassigned && !selected.length)}
              onClick={() => void save()}
            >
              保存草稿
            </Button>
          </>
        )}
      >
        <PlatformFormGrid>
          <Field label="父实例" fullWidth required>
            {({ labelId, inputId }) => (
              <Select
                id={inputId} labelId={labelId} size="small" fullWidth disabled={busy} sx={fieldSx} value={parent}
                onChange={(event) => setParent(event.target.value)}
                renderValue={(value) => {
                  const entry = tree.byKey.get(value)?.entry;
                  const path = scenePath(tree, typesByKey, value);
                  return [entry?.numberLabel, path ? `${path} / ${entry?.displayName}` : entry?.displayName]
                    .filter(Boolean).join('  ');
                }}
              >
                {hosts.map(({ entry }) => (
                  <MenuItem key={entry.sceneKey} value={entry.sceneKey}>
                    <ListItemText primary={entry.displayName || entry.sceneKey} secondary={entry.numberLabel} />
                  </MenuItem>
                ))}
              </Select>
            )}
          </Field>
          <Field label="类型" fullWidth required>
            {({ labelId, inputId }) => (
              <Select
                id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={busy} sx={fieldSx} value={sceneType}
                onChange={(event) => {
                  setSceneType(event.target.value);
                  setTemplateId(null);
                  setAnchorKey('');
                }}
                renderValue={(value) => typesByKey.get(value)?.name ?? '请选择'}
              >
                <MenuItem value="" disabled>请选择</MenuItem>
                {allowedTypes.map((type) => <MenuItem key={type.sceneTypeKey} value={type.sceneTypeKey}>{type.name}</MenuItem>)}
              </Select>
            )}
          </Field>
          <Field label="资产" fullWidth>
            {({ labelId, inputId }) => (
              <Autocomplete
                id={inputId} size="small" fullWidth multiple disabled={busy || !sceneType || unassigned} options={scopeAssets}
                value={selected} getOptionKey={(item) => item.id!} getOptionLabel={assetLabel}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                getOptionDisabled={(item) => assigned.has(item.id!)}
                noOptionsText="该范围内没有可选资产"
                onChange={(_, next) => { setSelected(next); setTemplateId(null); }}
                renderInput={({ inputProps, ...params }) => (
                  <TextField
                    {...params} size="small" sx={fieldSx} placeholder="搜索资产"
                    slotProps={{ htmlInput: { ...inputProps, 'aria-labelledby': labelId } }}
                  />
                )}
              />
            )}
          </Field>
          <FormControlLabel
            control={(
              <Checkbox
                size="small" disabled={busy || !sceneType} checked={unassigned}
                onChange={(_, checked) => {
                  setUnassigned(checked);
                  if (checked) { setSelected([]); setTemplateId(null); }
                  else setDisplayName('');
                }}
              />
            )}
            label="暂不指定资产"
          />
          {unassigned && (
            <Field label="显示名称" fullWidth>
              {({ labelId, inputId }) => (
                <TextField
                  id={inputId} size="small" fullWidth disabled={busy} value={displayName} sx={fieldSx}
                  onChange={(event) => setDisplayName(event.target.value)}
                  slotProps={{ htmlInput: { 'aria-labelledby': labelId, maxLength: 200 } }}
                />
              )}
            </Field>
          )}
          <Field label="参数模板" fullWidth>
            {({ labelId, inputId }) => (
              <Select
                id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={!selected.length || busy} sx={fieldSx}
                value={templateId ?? ''}
                onChange={(event) => setTemplateId(event.target.value === '' ? null : Number(event.target.value))}
                renderValue={(value: number | string) => (value === '' ? '未选择' : options?.templates?.find((item) => item.id === value)?.name ?? String(value))}
              >
                <MenuItem value="">未选择</MenuItem>
                {templates.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
              </Select>
            )}
          </Field>
          {typeAnchors.length > 0 && (unassigned || selected.length === 1) && (
            <Field label="位置" fullWidth>
              {({ labelId, inputId }) => (
                <Select
                  id={inputId} labelId={labelId} size="small" fullWidth displayEmpty disabled={busy} sx={fieldSx} value={anchorKey}
                  onChange={(event) => setAnchorKey(event.target.value)}
                  renderValue={(value) => value || '不指定'}
                >
                  <MenuItem value="">不指定</MenuItem>
                  {typeAnchors.map((item) => <MenuItem key={item.anchorKey} value={item.anchorKey}>{item.anchorKey}</MenuItem>)}
                </Select>
              )}
            </Field>
          )}
        </PlatformFormGrid>
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      </InstanceDrawer>
      <DiscardDialog open={discard} onStay={() => setDiscard(false)} onDiscard={onClose} />
    </>
  );
}

/** Configures one scene instance, or adds instances under a parent. Every save writes the draft only. */
export function SceneInstanceDrawer({ sceneKey, parentKey, onClose }: {
  sceneKey?: string;
  parentKey?: string;
  onClose: () => void;
}) {
  return sceneKey
    ? <EditInstanceForm key={sceneKey} sceneKey={sceneKey} onClose={onClose} />
    : <AddInstanceForm parentKey={parentKey} onClose={onClose} />;
}
