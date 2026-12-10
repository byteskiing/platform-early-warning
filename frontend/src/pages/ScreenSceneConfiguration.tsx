import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Autocomplete, Box, Button, CircularProgress, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { platformBindings, screenRequestError } from '../providers/platformScreens';
import type { SceneBinding } from '../providers/generated/early-warning-api-client';

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const headerCellSx = {
  bgcolor: '#102a40',
  color: 'text.secondary',
  fontSize: '0.75rem',
  fontWeight: 500,
  whiteSpace: 'nowrap',
  borderBottom: '1px solid',
  borderColor: 'divider',
  py: 1,
};

interface ScreenSceneConfigurationProps {
  screenId: string;
  highlightScene?: string;
  onPublished: () => void;
}

const SCENE_ISSUES: Record<string, string> = {
  template_unavailable: '参数模板不存在或已停用',
  template_asset_type_mismatch: '参数模板与设备类型不匹配',
  template_parameters_missing: '参数模板缺少此场景使用的参数',
  invalid_or_duplicate_scene: '请选择有效的场景资产和参数模板',
  invalid_or_duplicate_hazard: '已有隐患引用，请保留对应的场景资产',
  scene_required: '至少配置一个场景',
  hazard_unavailable: '已关联的隐患不可用',
  not_found: '参数模板不可用',
  access_denied: '无权读取参数模板或关联对象',
  upstream_unavailable: '暂时无法读取上游配置',
};

export function ScreenSceneConfiguration({ screenId, highlightScene, onPublished }: ScreenSceneConfigurationProps) {
  return <SceneConfigurationForm key={screenId} screenId={screenId} highlightScene={highlightScene} onPublished={onPublished} />;
}

function SceneConfigurationForm({ screenId, highlightScene, onPublished }: ScreenSceneConfigurationProps) {
  const queryClient = useQueryClient();
  const configKey = ['early-warning-scene-configuration', screenId];
  const configuration = useQuery({
    queryKey: configKey,
    queryFn: async ({ signal }) => {
      const client = platformBindings();
      const [draft, options] = await Promise.all([client.draftGET(screenId, signal), client.scenes(screenId, signal)]);
      return { draft, options };
    },
    retry: false,
  });
  const [changes, setChanges] = useState<SceneBinding[] | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string>();

  if (configuration.isPending) {
    return (
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ py: 3 }}>
        <CircularProgress size={20} aria-label="正在读取场景配置" />
        <Typography variant="body2" color="text.secondary">正在读取场景配置…</Typography>
      </Stack>
    );
  }
  if (configuration.isError) {
    return (
      <Alert severity="error" action={<Button onClick={() => void configuration.refetch()}>重试</Button>}>
        {screenRequestError(configuration.error, '无法读取场景配置')}
      </Alert>
    );
  }

  const { draft, options } = configuration.data;
  const assets = options.assets ?? [];
  const templates = options.templates ?? [];
  const scenes = options.scenes ?? [];
  const existing = draft.bindings?.scenes ?? [];
  const editing = changes !== null || existing.length === 0 || Boolean(highlightScene);
  const selected = changes ?? existing;
  const configuredCount = scenes.filter((sceneKey) => {
    const row = selected.find((item) => item.sceneKey === sceneKey);
    return Boolean(row?.assetId && row?.parameterTemplateId);
  }).length;

  const update = (sceneKey: string, assetId: number | null, parameterTemplateId: number | null) => {
    setError(undefined);
    const rows = selected.filter((row) => row.sceneKey !== sceneKey);
    if (assetId !== null) rows.push({ sceneKey, assetId, parameterTemplateId });
    setChanges(rows);
  };

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (publishing) return;
    if (selected.length === 0 || selected.some((row) => !row.parameterTemplateId)) {
      setError('请至少配置一个场景，并为每个已选设备选择参数模板');
      return;
    }
    setPublishing(true);
    setError(undefined);
    try {
      const client = platformBindings();
      const saved = await client.draftPUT(screenId, {
        draftId: draft.draftId,
        bindings: { scenes: selected, hazards: draft.bindings?.hazards ?? [] },
      });
      queryClient.setQueryData(configKey, { draft: saved, options });
      await client.apply(screenId, { draftId: saved.draftId });
      setChanges(null);
      await queryClient.invalidateQueries({ queryKey: ['early-warning-runtime', screenId] });
      onPublished();
    } catch (failure) {
      setError(screenRequestError(failure, '无法发布场景配置', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Stack component="form" onSubmit={publish} spacing={2} aria-label="场景配置">
      {error && (
        <Alert
          severity="error"
          action={<Button type="button" color="inherit" size="small" onClick={() => void configuration.refetch()}>重新读取</Button>}
        >
          {error}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ borderColor: 'divider', overflow: 'hidden' }}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1.5}
          flexWrap="wrap"
          sx={{ px: 2, py: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}
        >
          <Stack direction="row" alignItems="baseline" spacing={1.5}>
            <Typography variant="subtitle1" sx={{ fontWeight: 500 }}>场景与资产映射</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              已配置 {configuredCount} / {scenes.length}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1}>
            {editing ? (
              <>
                {changes && (
                  <Button
                    type="button"
                    size="small"
                    disabled={publishing}
                    onClick={() => {
                      setChanges(null);
                      setError(undefined);
                    }}
                  >
                    取消修改
                  </Button>
                )}
                <Button type="submit" size="small" variant="contained" disableElevation disabled={publishing}>
                  保存并发布
                </Button>
              </>
            ) : (
              <Button type="button" size="small" variant="outlined" onClick={() => setChanges(existing)}>
                编辑场景
              </Button>
            )}
          </Stack>
        </Stack>

        <TableContainer role="region" aria-label="场景和设备" tabIndex={0} sx={{ maxHeight: 'calc(100vh - 240px)' }}>
          <Table size="small" stickyHeader sx={{ minWidth: 560 }}>
            <TableHead>
              <TableRow>
                <TableCell scope="col" sx={{ ...headerCellSx, width: 200 }}>场景</TableCell>
                <TableCell scope="col" sx={headerCellSx}>实际资产</TableCell>
                <TableCell scope="col" sx={headerCellSx}>参数模板</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {scenes.map((sceneKey) => {
                const scene = selected.find((row) => row.sceneKey === sceneKey);
                const asset = assets.find((row) => row.id === scene?.assetId) ?? null;
                const template = templates.find((row) => row.id === scene?.parameterTemplateId);
                const compatible = templates.filter((row) => !row.targetAssetNodeTypeCode ||
                  row.targetAssetNodeTypeCode.toLowerCase() === asset?.assetNodeTypeCode?.toLowerCase());
                const isHighlighted = Boolean(highlightScene && highlightScene === sceneKey);
                return (
                  <TableRow
                    key={sceneKey}
                    hover
                    sx={{
                      bgcolor: isHighlighted ? 'rgba(97, 217, 245, 0.08)' : undefined,
                      '&:last-child td, &:last-child th': { borderBottom: 0 },
                    }}
                  >
                    <TableCell component="th" scope="row" sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem', py: 1.25 }}>
                      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                        <Box
                          component="span"
                          sx={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            bgcolor: asset && template ? 'success.main' : 'warning.main',
                            flexShrink: 0,
                          }}
                        />
                        {sceneKey}
                      </Box>
                    </TableCell>
                    <TableCell sx={{ py: 1.25 }}>
                      {editing ? (
                        <Autocomplete
                          size="small"
                          options={assets}
                          value={asset}
                          disabled={publishing}
                          getOptionLabel={(row) => row.path === row.name ? row.name : `${row.name} · ${row.path}`}
                          getOptionKey={(row) => row.id}
                          onChange={(_, value) => update(sceneKey, value?.id ?? null, null)}
                          renderInput={(params) => <TextField {...params} label={`${sceneKey} 资产`} />}
                        />
                      ) : (
                        <Typography variant="body2" color={asset ? 'text.primary' : 'text.secondary'}>
                          {asset ? (asset.path === asset.name ? asset.name : `${asset.name} · ${asset.path}`) : '未配置'}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ py: 1.25 }}>
                      {editing && asset ? (
                        <TextField
                          fullWidth
                          select
                          size="small"
                          label={`${sceneKey} 参数模板`}
                          value={compatible.find((row) => row.id === template?.id)?.id ?? ''}
                          disabled={publishing}
                          onChange={(event) => update(sceneKey, asset.id, Number(event.target.value) || null)}
                        >
                          {compatible.length === 0 && <MenuItem value="" disabled>无可用模板</MenuItem>}
                          {compatible.map((row) => <MenuItem value={row.id} key={row.id}>{row.name}</MenuItem>)}
                        </TextField>
                      ) : (
                        <Typography variant="body2" color={template ? 'text.primary' : 'text.secondary'}>
                          {!editing ? (template?.name ?? (scene ? '模板不可用' : '—')) : '请先选择资产'}
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Stack>
  );
}
