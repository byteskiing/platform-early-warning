import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, FormControlLabel, Stack, Switch, Typography,
} from '@mui/material';
import type { SceneInstance, SceneParameter, SceneType } from '../providers/generated/early-warning-api-client';
import { platformBindings, saveSceneCommission, screenRequestError } from '../providers/platformScreens';

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Selectable optional parameters = the type's non-required parameters (required ones are always on). */
export function optionalParametersOf(type: SceneType | undefined): SceneParameter[] {
  return (type?.parameters ?? []).filter((parameter) => !parameter.required);
}

interface Props {
  screenId: string;
  request?: typeof fetch;
  instance: SceneInstance;
  assetLabel?: string;
  templateLabel?: string;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Commission a single planned scene instance: toggle 投用 and pick its optional
 * parameters. Saves to the draft through the scene-plan round-trip; it never
 * publishes (publication is gated on every in-service point being bound).
 */
export function SceneCommissionDialog({
  screenId, request, instance, assetLabel, templateLabel, onClose, onSaved,
}: Props) {
  const [inService, setInService] = useState(instance.inService !== false);
  const [selected, setSelected] = useState<Set<string>>(new Set(instance.optionalParameters ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const types = useQuery({
    queryKey: ['early-warning-scene-types', screenId],
    queryFn: ({ signal }) => platformBindings(request).sceneTypes(screenId, signal),
    retry: false,
    staleTime: Infinity,
  });

  const type = types.data?.types?.find((item) => item.sceneTypeKey === instance.sceneTypeKey);
  const optional = optionalParametersOf(type);

  function toggle(parameterKey: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(parameterKey)) next.delete(parameterKey);
      else next.add(parameterKey);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      await saveSceneCommission(screenId, instance.sceneKey ?? '', { inService, optionalParameters: [...selected] }, request);
      onSaved();
    } catch (cause) {
      setError(screenRequestError(cause, '无法保存投用与参数，请重试'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="commission-title">
      <DialogTitle id="commission-title">
        {instance.sceneKey} · {instance.displayName || type?.name || '投用与参数'}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Box
            sx={(theme) => ({
              p: 1.5,
              borderRadius: 1,
              bgcolor: (theme as { platform?: { surface?: { panelSubtle?: string } } }).platform?.surface?.panelSubtle ?? theme.palette.action.hover,
              border: '1px solid',
              borderColor: 'divider',
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 1.25,
            })}
          >
            <Box>
              <Typography variant="caption" color="text.secondary" display="block">场景类型</Typography>
              <Typography variant="body2">
                {type?.name ?? instance.sceneTypeKey}
                {type?.typeNumber != null ? ` · ${type.typeNumber}` : ''}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary" display="block">资产 / 参数模板</Typography>
              <Typography variant="body2" sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem' }}>
                {[assetLabel || '—', templateLabel].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
          </Box>

          <FormControlLabel
            control={<Switch checked={inService} disabled={busy} onChange={(_, next) => setInService(next)} />}
            label="投用此场景"
          />
          <Typography variant="caption" color="text.secondary">
            投用后实例进入运行配置；发布仍要求该场景所有必需参数已绑定真实点位。停用父场景前需先停用其子场景。
          </Typography>

          <Divider />

          <Box>
            <Typography variant="subtitle2" gutterBottom>可选参数</Typography>
            {types.isError ? (
              <Alert severity="error">{screenRequestError(types.error, '无法读取场景类型参数')}</Alert>
            ) : optional.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                此场景类型没有可选参数{types.isFetching ? '（正在读取）' : ''}。
              </Typography>
            ) : (
              <Stack>
                {optional.map((parameter) => (
                  <FormControlLabel
                    key={parameter.parameterKey}
                    control={
                      <Checkbox
                        checked={selected.has(parameter.parameterKey ?? '')}
                        disabled={busy}
                        onChange={() => toggle(parameter.parameterKey ?? '')}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {parameter.name || parameter.parameterKey}
                        {parameter.unit ? <Typography component="span" variant="caption" color="text.secondary"> · {parameter.unit}</Typography> : null}
                      </Typography>
                    }
                  />
                ))}
              </Stack>
            )}
          </Box>

          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="contained" disableElevation disabled={busy} onClick={() => void save()}>
          {busy ? '保存中…' : '保存到草稿'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}