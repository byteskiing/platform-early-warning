import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Autocomplete, Box, Button, Checkbox, Dialog, DialogActions, DialogTitle, Drawer, FormControlLabel, IconButton,
  ListItemText, MenuItem, Select, TextField,
} from '@mui/material';
import { CloseOutlined } from '@mui/icons-material';
import {
  PlatformFormField, PlatformFormGrid, PlatformText, PlatformTitle, PlatformWorkspacePaneHeader, platformMuiPatterns,
  type PlatformFormFieldProps,
} from '@designer-common/mui-theme';
import type { AssetChoice, SceneType } from '../../providers/generated/early-warning-api-client';
import { platformBindings, saveScenePlan, SCENE_ISSUES, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration } from './ConfigurationContext';
import {
  appendInstances, assetsWithinScope, compatibleTemplates, nearestScopeAsset, type SceneTree,
} from './configurationModel';

export const assetLabel = (asset: AssetChoice) =>
  [asset.name, asset.path !== asset.name && asset.path].filter(Boolean).join(' · ');

export function scenePath(tree: SceneTree, typesByKey: ReadonlyMap<string, SceneType>, sceneKey: string): string {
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

export function useUnsavedGuard(dirty: boolean) {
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

/** A labeled control; the label id is wired to the control for assistive technology. */
export function Field({ label, children, ...rest }: Omit<PlatformFormFieldProps, 'label' | 'children'> & {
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

export function DiscardDialog({ open, onStay, onDiscard }: { open: boolean; onStay: () => void; onDiscard: () => void }) {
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

/** Contextual drawer used to add one or more scene instances under a chosen parent. */
export function AddInstanceDrawer({ parentKey, onClose }: { parentKey?: string; onClose: () => void }) {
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
      <Drawer
        anchor="right"
        open
        onClose={close}
        slotProps={{
          paper: {
            'aria-label': '新增实例',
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
                <PlatformTitle level="sm" component="h2" noWrap>新增实例</PlatformTitle>
              </Box>
              <IconButton size="small" aria-label="关闭" onClick={close} sx={platformMuiPatterns.button.toolbarIcon}>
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
            </Box>
          </Box>
          <Box sx={(theme) => ({
            display: 'flex', justifyContent: 'flex-end', gap: 1, px: 3, py: 1.25,
            borderTop: `1px solid ${theme.platform.border.default}`,
          })}
          >
            <Button disabled={busy} onClick={close}>取消</Button>
            <Button
              variant="contained" disableElevation disabled={busy || !sceneType || (!unassigned && !selected.length)}
              onClick={() => void save()}
            >
              保存草稿
            </Button>
          </Box>
        </Box>
      </Drawer>
      <DiscardDialog open={discard} onStay={() => setDiscard(false)} onDiscard={onClose} />
    </>
  );
}
