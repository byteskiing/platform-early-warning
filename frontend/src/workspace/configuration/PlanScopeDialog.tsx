import { useEffect, useMemo, useState } from 'react';
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import { platformMuiPatterns } from '@designer-common/mui-theme';
import type { AssetChoice } from '../../providers/generated/early-warning-api-client';
import { saveScenePlan, SCENE_ISSUES, screenRequestError } from '../../providers/platformScreens';
import { useConfiguration } from './ConfigurationContext';

const assetLabel = (asset: AssetChoice) => [asset.name, asset.path !== asset.name && asset.path].filter(Boolean).join(' · ');
const sameIds = (left: readonly number[], right: readonly number[]) => {
  if (left.length !== right.length) return false;
  const selected = new Set(right);
  return left.every((id) => selected.has(id));
};

/** The equipment plan is independent of the instances, including those not yet created. */
export function PlanScopeDialog({ onClose }: { onClose: () => void }) {
  const { screenId, request, draftId, bindings, options, acceptDraft } = useConfiguration();
  const [baseDraftId] = useState(draftId);
  const [initial] = useState(() => bindings?.plan?.plannedEquipmentAssetIds ?? null);
  const [ids, setIds] = useState<number[]>(() => [...(initial ?? [])]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const dirty = !sameIds(initial ?? [], ids);
  const assets = options?.assets ?? [];
  const choices = useMemo(() => {
    const known = new Set(assets.map((asset) => asset.id));
    return [...assets, ...ids.filter((id) => !known.has(id)).map((id) => ({ id, name: `资产 ${id}（不可用）` }))];
  }, [assets, ids]);
  const selected = ids.map((id) => choices.find((asset) => asset.id === id)!);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const close = () => (dirty ? setDiscard(true) : onClose());
  async function save() {
    setBusy(true);
    setError('');
    try {
      const saved = await saveScenePlan(screenId, baseDraftId,
        (plan) => ({ ...plan, plannedEquipmentAssetIds: ids }), request);
      await acceptDraft(saved);
      onClose();
    } catch (cause) {
      setError(screenRequestError(cause, '无法保存计划范围，请重试', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open onClose={busy ? undefined : close} maxWidth="sm" fullWidth aria-labelledby="plan-scope-title" sx={platformMuiPatterns.dialog.standard}>
        <DialogTitle id="plan-scope-title">计划范围</DialogTitle>
        <DialogContent>
          <Autocomplete
            multiple disableCloseOnSelect limitTags={3} options={choices} value={selected} disabled={busy}
            getOptionKey={(asset) => asset.id!} getOptionLabel={assetLabel}
            isOptionEqualToValue={(left, right) => left.id === right.id}
            onChange={(_, value) => setIds(value.map((asset) => asset.id!))}
            noOptionsText="没有可选资产"
            renderInput={(params) => <TextField {...params} label="计划设备" size="small" sx={{ mt: 1 }} />}
          />
          {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={close}>取消</Button>
          <Button variant="contained" disableElevation disabled={busy || !baseDraftId || (initial !== null && !dirty)} onClick={() => void save()}>
            保存草稿
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={discard} onClose={() => setDiscard(false)} maxWidth="xs" fullWidth aria-labelledby="discard-plan-title">
        <DialogTitle id="discard-plan-title">放弃未保存的修改？</DialogTitle>
        <DialogActions>
          <Button onClick={() => setDiscard(false)}>继续编辑</Button>
          <Button color="error" variant="contained" disableElevation onClick={onClose}>放弃</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
