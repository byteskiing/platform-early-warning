import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField,
} from '@mui/material';
import { RefreshOutlined } from '@mui/icons-material';
import { PlatformText, platformMuiPatterns, type PlatformStatusTone } from '@designer-common/mui-theme';
import type { BindingImportPreview, ImportRequirement, PointTagChoice } from '../../providers/generated/early-warning-api-client';
import { applyBindingImport, getBindingImport, screenRequestError } from '../../providers/platformScreens';
import { readConfiguredTag } from '../../providers/realOpcProvider';
import { useConfiguration } from './ConfigurationContext';
import { configurationSecondaryTextSx } from './ConfigurationLayout';
import { BindingDiffTable } from './BindingTables';
import { pointBindings } from './pointScope';
import type { PointScope } from './configurationModel';

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function toneOf(preview: BindingImportPreview): PlatformStatusTone {
  return preview.batchId ? 'info' : 'error';
}

/**
 * Binds or replaces the Tag of one point in a single dialog: pick the Tag,
 * preview the change, then apply the staged Equipment batch.
 */
export function PointBindingDialog({ scope, point, bindingRevision, onClose }: {
  scope: PointScope;
  point: ImportRequirement;
  bindingRevision: string | null | undefined;
  onClose: () => void;
}) {
  const { screenId, request, draftId, refreshPoints } = useConfiguration();
  const access = useMemo(() => pointBindings(screenId, scope, draftId, request), [screenId, scope, draftId, request]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<PointTagChoice | null>(null);
  const [preview, setPreview] = useState<BindingImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const choices = useQuery({
    queryKey: ['early-warning-tag-options', screenId, scope, scope === 'draft' ? draftId : 'active', point.referenceKey, query],
    queryFn: ({ signal }) => access.tags(point.referenceKey!, query, signal),
    retry: false,
  });
  const readId = tag?.id ?? point.currentTagId;
  const live = useQuery({
    queryKey: ['early-warning-tag-read', screenId, readId],
    queryFn: ({ signal }) => readConfiguredTag(readId!, signal),
    enabled: false, retry: false, gcTime: 0,
  });

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(screenRequestError(cause, fallback));
    } finally {
      setBusy(false);
    }
  }

  const previewChange = () => run(async () => {
    if (!tag?.id) return;
    setPreview(await access.previewPoint({
      referenceKey: point.referenceKey, expectedTagId: point.currentTagId ?? null, tagId: tag.id, bindingRevision,
    }));
  }, '无法预览绑定，请刷新点位清单后重试');
  const apply = () => run(async () => {
    if (!preview?.batchId) return;
    try {
      await applyBindingImport(screenId, preview.batchId, request);
    } catch (cause) {
      try {
        const checked = await getBindingImport(screenId, preview.batchId, request);
        if (checked?.status === 'applied') {
          await refreshPoints();
          onClose();
          return;
        }
      } catch {
        // Ignore secondary lookup failures and surface the original apply error.
      }
      throw cause;
    }
    await refreshPoints();
    onClose();
  }, '应用失败，可重试应用或关闭后重新查看');

  const sample = live.data;
  const timestamp = sample?.sourceTimestamp || sample?.serverTimestamp;
  const unit = tag ? tag.engineeringUnits : point.unit;
  return (
    <Dialog
      open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="bind-point-title"
      sx={platformMuiPatterns.dialog.standard}
    >
      <DialogTitle id="bind-point-title">{point.label || point.parameterKey} · {point.currentTagId ? '更换 Tag' : '绑定 Tag'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Box sx={(theme) => ({
            p: 1.5, borderRadius: `${theme.platform.shape.control}px`,
            backgroundColor: theme.platform.surface.panelSubtle,
            display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.25,
          })}
          >
            <Box>
              <PlatformText level="helper" component="div" sx={configurationSecondaryTextSx}>实例 / 资产</PlatformText>
              <PlatformText level="compact" component="div">{point.sceneLabel || point.sceneKeys?.join('、') || '—'}</PlatformText>
              <PlatformText level="compact" component="div">{point.assetPath || '—'}</PlatformText>
            </Box>
            <Box>
              <PlatformText level="helper" component="div" sx={configurationSecondaryTextSx}>参数标识</PlatformText>
              <PlatformText level="compact" component="div" sx={{ fontFamily: MONO_FONT }}>
                {point.parameterKey || '—'}{point.unit ? ` (${point.unit})` : ''}
              </PlatformText>
            </Box>
            <Box sx={{ gridColumn: { sm: '1 / -1' } }}>
              <PlatformText level="helper" component="div" sx={configurationSecondaryTextSx}>当前 Tag</PlatformText>
              <PlatformText level="compact" component="div" sx={configurationSecondaryTextSx}>
                {point.currentTagName ?? point.currentTagId ?? '未绑定'}
              </PlatformText>
            </Box>
          </Box>

          {preview ? (
            <Stack spacing={1}>
              <PlatformText level="compact" component="div" sx={(theme) => ({ color: theme.platform.feedback[toneOf(preview)].main })}>
                {preview.batchId ? '应用后共用此绑定的画面立即生效。' : '变更未通过校验，未生成批次。'}
              </PlatformText>
              <BindingDiffTable rows={preview.rows ?? []} applied={false} />
            </Stack>
          ) : (
            <>
              <Autocomplete
                size="small"
                disabled={busy}
                options={choices.data ?? []}
                loading={choices.isFetching}
                loadingText="正在查询 Tag"
                noOptionsText="没有匹配的 Tag"
                filterOptions={(items) => items}
                getOptionLabel={(item) => item.name || String(item.id)}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                value={tag}
                onChange={(_, next) => setTag(next)}
                onInputChange={(_, text, reason) => {
                  if (reason === 'input' || reason === 'clear') {
                    setSearch(text);
                    setTag(null);
                  } else if (reason === 'reset') setSearch('');
                }}
                renderOption={({ key, ...props }, option) => (
                  <MenuItem key={option.id ?? key} {...props}>
                    <Stack spacing={0.25}>
                      <PlatformText level="compact" component="span" sx={{ fontFamily: MONO_FONT }}>{option.name}</PlatformText>
                      <PlatformText level="helper" component="span" sx={configurationSecondaryTextSx}>
                        {[option.assetPath, `ID ${option.id}`, option.engineeringUnits].filter(Boolean).join(' · ')}
                      </PlatformText>
                    </Stack>
                  </MenuItem>
                )}
                renderInput={(params) => (
                  <TextField {...params} size="small" label="目标 Tag" placeholder="搜索 Tag 名称" sx={platformMuiPatterns.field.form} />
                )}
              />
              {choices.isError && <Alert severity="error">{screenRequestError(choices.error, '无法查询候选 Tag')}</Alert>}
              <Box sx={(theme) => ({
                p: 1.25, borderRadius: `${theme.platform.shape.control}px`,
                border: `1px solid ${theme.platform.border.default}`,
              })}
              >
                <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5} flexWrap="wrap">
                  <Button
                    size="small" variant="outlined" startIcon={<RefreshOutlined fontSize="small" />}
                    disabled={!readId || live.isFetching || busy} onClick={() => void live.refetch()}
                  >
                    {live.isFetching ? '正在读取' : '读取当前值'}
                  </Button>
                  {live.isSuccess && !live.isFetching ? (
                    <Stack direction="row" alignItems="baseline" spacing={1} flexWrap="wrap" aria-live="polite">
                      <PlatformText level="compact" component="span" sx={{ fontFamily: MONO_FONT }}>
                        {sample ? (sample.value == null ? '无数值' : `${sample.value}${unit ? ' ' + unit : ''}`) : '无采样值'}
                      </PlatformText>
                      {sample && (sample.quality || timestamp) && (
                        <PlatformText level="helper" component="span" sx={configurationSecondaryTextSx}>
                          {[sample.quality, timestamp && new Date(timestamp).toLocaleString()].filter(Boolean).join(' · ')}
                        </PlatformText>
                      )}
                    </Stack>
                  ) : null}
                </Stack>
              </Box>
              {live.isError && <Alert severity="warning">{screenRequestError(live.error, '读取失败，请检查点位连接或权限')}</Alert>}
            </>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        {preview && (
          <Button disabled={busy} onClick={() => { setPreview(null); setError(''); }}>返回</Button>
        )}
        <Button disabled={busy} onClick={onClose}>取消</Button>
        {preview ? (
          preview.batchId ? (
            <Button variant="contained" disableElevation disabled={busy} onClick={() => void apply()}>应用绑定</Button>
          ) : null
        ) : (
          <Button
            variant="contained" disableElevation disabled={busy || !tag?.id || tag.id === point.currentTagId}
            onClick={() => void previewChange()}
          >
            预览变更
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
