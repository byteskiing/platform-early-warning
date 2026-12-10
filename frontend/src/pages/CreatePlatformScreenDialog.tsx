import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import type { AssetChoice } from '../providers/generated/early-warning-api-client';
import { platformScreens, screenRequestError } from '../providers/platformScreens';

export function CreatePlatformScreenDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const assets = useQuery({
    queryKey: ['early-warning-root-assets'],
    queryFn: ({ signal }) => platformScreens().rootAssets(signal),
    retry: false,
  });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [asset, setAsset] = useState<AssetChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!asset || !name.trim()) {
      setError('请填写驾驶舱名称并选择根资产');
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const created = await platformScreens().screens({ name: name.trim(), description: description.trim(), rootAssetId: asset.id });
      if (!created.screen?.id) throw new Error('未收到新驾驶舱编号，请刷新列表确认');
      navigate(`/early-warning/screens/${encodeURIComponent(created.screen.id)}/opc-bindings?view=scenes`);
    } catch (failure) {
      setError(screenRequestError(failure, '无法创建驾驶舱', '当前账号没有新建驾驶舱的权限'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open maxWidth="sm" fullWidth onClose={busy ? undefined : onClose} aria-labelledby="new-platform-screen-title">
      <form onSubmit={create}>
        <DialogTitle id="new-platform-screen-title">新建驾驶舱</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {assets.isError && <Alert severity="error" action={
              <Button type="button" onClick={() => void assets.refetch()}>重试</Button>
            }>{screenRequestError(assets.error, '无法读取可用资产', '当前账号没有新建驾驶舱的权限')}</Alert>}
            {error && <Alert severity="error">{error}</Alert>}
            <TextField autoFocus required name="name" label="驾驶舱名称" size="small" disabled={busy}
              value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
            <Autocomplete
              size="small"
              value={asset}
              loading={assets.isFetching}
              loadingText="正在读取资产"
              noOptionsText="没有可选资产"
              disabled={busy}
              options={assets.data ?? []}
              getOptionKey={(option) => option.id}
              getOptionLabel={(option) => option.path === option.name ? option.name : `${option.name} · ${option.path}`}
              onChange={(_, option) => setAsset(option)}
              renderInput={(params) => <TextField {...params} required name="rootAsset" label="根资产" />}
            />
            <TextField name="description" label="说明" size="small" disabled={busy} value={description}
              onChange={(event) => setDescription(event.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" disabled={busy} onClick={onClose}>取消</Button>
          <Button type="submit" variant="contained" disabled={busy}>创建</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
