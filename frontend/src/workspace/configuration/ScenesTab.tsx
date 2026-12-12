import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, useTheme,
} from '@mui/material';
import {
  PlatformSearchField, PlatformText, PlatformTitle, PlatformTonalCallout, PlatformWorkspacePaneHeader,
  PlatformWorkspacePanels,
} from '@designer-common/mui-theme';
import { saveScenePlan, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration, usePointRequirements } from './ConfigurationContext';
import { ConfigurationBody, ConfigurationEmpty, configurationSecondaryTextSx } from './ConfigurationLayout';
import { equipmentSummary, removeInstance, sceneScope } from './configurationModel';
import { AddInstanceDrawer, DiscardDialog } from './SceneInstanceDrawer';
import { SceneInstanceDetail, sceneRows, sceneStateDisplay, type SceneRow } from './SceneInstanceDetail';
import { SceneTreePane } from './SceneTreePane';
import { PlanScopeDialog } from './PlanScopeDialog';

/** State that belongs to one tab only and is dropped when the operator moves on. */
const TAB_STATE_PARAMS = ['scene', 'add', 'parent', 'plan', 'pq', 'status', 'section', 'page', 'batch'] as const;

export function ScenesTab() {
  const theme = useTheme();
  const configuration = useConfiguration();
  const { status, planMode, bindings, types, sceneTypesQuery, tree, updateParams } = configuration;
  const [params] = useSearchParams();
  const points = usePointRequirements('draft');
  const [removing, setRemoving] = useState<{ row: SceneRow; draftId: string | undefined; parentKey?: string | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const search = params.get('pq') ?? '';

  const rows = useMemo(() => sceneRows(configuration, points.data?.rows), [configuration, points.data?.rows]);
  const rowsByKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);
  const summary = useMemo(() => (planMode
    ? equipmentSummary(tree, bindings?.scenes, types, bindings?.plan?.plannedEquipmentAssetIds)
    : undefined), [planMode, tree, bindings, types]);

  const requested = params.get('scene') || undefined;
  const selectedKey = (requested && tree.byKey.has(requested) ? requested : tree.nodes[0]?.entry.sceneKey) ?? '';
  const selectedRow = selectedKey ? rowsByKey.get(selectedKey) : undefined;
  const adding = planMode && params.get('add') === '1';
  const planning = planMode && params.get('plan') === '1';

  useEffect(() => {
    setEditing(false);
    setEditDirty(false);
  }, [selectedKey]);

  const descendants = useMemo(() => {
    if (!selectedKey) return [];
    const scope = sceneScope(tree, selectedKey);
    return rows.filter((row) => row.key !== selectedKey && scope.has(row.key));
  }, [rows, selectedKey, tree]);

  const selectedTypeKey = selectedKey ? tree.byKey.get(selectedKey)?.entry.sceneTypeKey : undefined;
  const canAddChild = Boolean(planMode && selectedTypeKey && types.some((type) => type.parentTypes?.includes(selectedTypeKey)));

  function requestAction(action: () => void) {
    if (editing && editDirty) setPendingAction(() => action);
    else action();
  }

  const openTab = (tab: 'points' | 'publish', sceneKey?: string) => requestAction(() => updateParams((next) => {
    for (const key of TAB_STATE_PARAMS) next.delete(key);
    next.set('tab', tab);
    if (tab === 'points') next.set('scope', 'draft');
    if (sceneKey) next.set('scene', sceneKey);
  }));

  const selectScene = (key: string) => requestAction(() => updateParams((next) => {
    next.delete('add');
    next.delete('parent');
    next.delete('plan');
    if (key) next.set('scene', key);
    else next.delete('scene');
  }));

  const openAdd = (parentKey?: string) => requestAction(() => updateParams((next) => {
    next.delete('plan');
    next.set('add', '1');
    if (parentKey) next.set('parent', parentKey);
    else next.delete('parent');
  }));

  const openPlanScope = () => requestAction(() => updateParams((next) => {
    next.delete('add');
    next.delete('parent');
    next.set('plan', '1');
  }));

  if (planMode && (!sceneTypesQuery.data || sceneTypesQuery.isError)) {
    return <ConfigurationBody>{sceneTypesQuery.isPending && <ConfigurationEmpty>正在读取场景类型…</ConfigurationEmpty>}</ConfigurationBody>;
  }

  return (
    <ConfigurationBody>
      {status === 'pending' && (
        <Box sx={{ px: 1.5, pt: 1, pb: 0.5, flexShrink: 0 }}>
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
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <PlatformWorkspacePanels
          middleLabel={planMode ? '场景实例' : '场景位置'}
          minContentWidth={theme.platform.workspace.detailMinWidth}
          selectionKey={selectedKey}
          middleHeader={(
            <PlatformWorkspacePaneHeader>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <PlatformTitle level="sm" component="h3" sx={{ flex: 1, minWidth: 0 }}>
                  {planMode ? '场景实例' : '场景位置'}
                </PlatformTitle>
                {planMode && (
                  <>
                    <Button size="small" variant="text" onClick={openPlanScope}>计划范围</Button>
                    <Button size="small" variant="contained" disableElevation onClick={() => openAdd()}>新增实例</Button>
                  </>
                )}
              </Box>
            </PlatformWorkspacePaneHeader>
          )}
          middleToolbar={(
            <PlatformWorkspacePaneHeader>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                <PlatformSearchField
                  value={search}
                  onChange={(value) => updateParams((next) => {
                    if (value) next.set('pq', value);
                    else next.delete('pq');
                  }, { replace: true })}
                  label="搜索实例、类型或资产"
                />
                <PlatformText level="helper" component="div" sx={configurationSecondaryTextSx}>
                  {planMode
                    ? `设备投用 ${summary?.inService} / ${summary?.assigned} 已建，${summary?.planned != null ? `计划 ${summary.planned}` : '计划范围未确认'}`
                    : `已映射 ${rows.filter((row) => row.state === 'inservice').length} / ${rows.length}`}
                </PlatformText>
              </Box>
            </PlatformWorkspacePaneHeader>
          )}
          middle={(
            <SceneTreePane
              tree={tree}
              selectedKey={selectedKey}
              onSelect={selectScene}
              search={search}
              ariaLabel={planMode ? '场景实例' : '场景位置'}
              emptyText={rows.length ? '没有匹配的实例' : '当前驾驶舱暂无场景'}
              nodeMeta={(entry) => {
                const row = rowsByKey.get(entry.sceneKey ?? '');
                if (!row) return {};
                const display = sceneStateDisplay(row, planMode);
                return {
                  displayName: row.name,
                  code: row.code,
                  kind: row.kind,
                  typeName: row.typeName,
                  assetText: row.asset ? [row.asset.name, row.asset.path].filter(Boolean).join(' ') : undefined,
                  templateText: row.template?.name,
                  tone: display.tone,
                  statusLabel: display.label,
                };
              }}
            />
          )}
        >
          {selectedRow ? (
            <SceneInstanceDetail
              key={selectedRow.key}
              sceneKey={selectedRow.key}
              row={selectedRow}
              descendants={descendants}
              canAddChild={canAddChild}
              editing={editing}
              onStartEdit={() => setEditing(true)}
              onCancelEdit={() => { setEditing(false); setEditDirty(false); }}
              onSaved={() => { setEditing(false); setEditDirty(false); }}
              onDirtyChange={setEditDirty}
              onSelectChild={selectScene}
              onAddChild={() => openAdd(selectedRow.key)}
              onViewPoints={() => openTab('points', selectedRow.key)}
              onRemove={() => setRemoving({
                row: selectedRow,
                draftId: configuration.draftId,
                parentKey: tree.byKey.get(selectedRow.key)?.entry.parentSceneKey,
              })}
            />
          ) : (
            <ConfigurationEmpty>当前驾驶舱暂无场景</ConfigurationEmpty>
          )}
        </PlatformWorkspacePanels>
      </Box>
      {!planning && adding && (
        <AddInstanceDrawer
          parentKey={params.get('parent') || undefined}
          onClose={() => updateParams((next) => {
            next.delete('add');
            next.delete('parent');
          })}
        />
      )}
      {planning && <PlanScopeDialog onClose={() => updateParams((next) => next.delete('plan'))} />}
      <RemoveInstanceDialog
        row={removing?.row ?? null}
        draftId={removing?.draftId}
        onCancel={() => setRemoving(null)}
        onRemoved={() => {
          const parentKey = removing?.parentKey;
          const removedKey = removing?.row.key;
          setRemoving(null);
          if (removedKey && removedKey === selectedKey) {
            updateParams((next) => {
              if (parentKey) next.set('scene', parentKey);
              else next.delete('scene');
            });
          }
        }}
      />
      <DiscardDialog
        open={Boolean(pendingAction)}
        onStay={() => setPendingAction(null)}
        onDiscard={() => {
          const next = pendingAction;
          setPendingAction(null);
          setEditing(false);
          setEditDirty(false);
          next?.();
        }}
      />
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
