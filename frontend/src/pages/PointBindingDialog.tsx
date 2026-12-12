import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { RefreshOutlined } from '@mui/icons-material';
import type { BindingImportPreview, ImportRequirement, PointTagChoice } from '../providers/generated/early-warning-api-client';
import { platformBindings, screenRequestError } from '../providers/platformScreens';
import { readConfiguredTag } from '../providers/realOpcProvider';
import { sceneDisplayName } from '../screens/coal-to-olefins/points';

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

interface Props {
  screenId: string;
  request?: typeof fetch;
  point: ImportRequirement;
  bindingRevision: string;
  onClose: () => void;
  onPreview: (preview: BindingImportPreview) => void;
}

export function PointBindingDialog({ screenId, request, point, bindingRevision, onClose, onPreview }: Props) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<PointTagChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const choices = useQuery({
    queryKey: ['early-warning-tag-options', screenId, point.referenceKey, query],
    queryFn: ({ signal }) => platformBindings(request).tags(screenId, point.referenceKey!, query, signal),
    retry: false,
  });
  const readId = tag?.id ?? point.currentTagId;
  const live = useQuery({
    queryKey: ['early-warning-tag-read', screenId, readId],
    queryFn: ({ signal }) => readConfiguredTag(readId!, signal),
    enabled: false, retry: false, gcTime: 0,
  });
  async function preview() {
    if (!tag?.id) return;
    setBusy(true);
    setError('');
    try {
      const result = await platformBindings(request).previewPoint(screenId, {
        referenceKey: point.referenceKey, expectedTagId: point.currentTagId ?? null, tagId: tag.id, bindingRevision,
      });
      onPreview(result);
    } catch (cause) {
      setError(screenRequestError(cause, '无法预览绑定，请刷新点位清单后重试'));
    } finally {
      setBusy(false);
    }
  }
  const sample = live.data;
  const timestamp = sample?.sourceTimestamp || sample?.serverTimestamp;
  const unit = tag ? tag.engineeringUnits : point.unit;
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="bind-point-title">
      <DialogTitle id="bind-point-title">{point.label || point.parameterKey} · {point.currentTagId ? '更换 Tag' : '绑定 Tag'}</DialogTitle>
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
              <Typography variant="caption" color="text.secondary" display="block">场景 / 资产</Typography>
              <Typography variant="body2">{point.sceneLabel || point.sceneKeys?.map(sceneDisplayName).join('、') || '—'}</Typography>
              <Typography variant="body2" sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem' }}>
                {point.assetPath || '—'}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary" display="block">参数标识</Typography>
              <Typography variant="body2" sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem' }}>
                {point.parameterKey || '—'}{point.unit ? ` (${point.unit})` : ''}
              </Typography>
            </Box>
            <Box sx={{ gridColumn: { sm: '1 / -1' } }}>
              <Typography variant="caption" color="text.secondary" display="block">当前 Tag</Typography>
              <Typography
                variant="body2"
                sx={{
                  fontFamily: point.currentTagName || point.currentTagId ? MONO_FONT : 'inherit',
                  fontSize: point.currentTagName || point.currentTagId ? '0.8125rem' : undefined,
                  color: point.currentTagName || point.currentTagId ? 'primary.main' : 'text.secondary',
                }}
              >
                {point.currentTagName ?? point.currentTagId ?? '未绑定'}
              </Typography>
            </Box>
          </Box>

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
              if (reason === 'input' || reason === 'clear') { setSearch(text); setTag(null); }
              else if (reason === 'reset') setSearch('');
            }}
            renderOption={({ key, ...props }, option) => (
              <li key={option.id ?? key} {...props}>
                <Stack spacing={0.25}>
                  <Typography variant="body2" sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem' }}>{option.name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {[option.assetPath, 'ID ' + option.id, option.engineeringUnits].filter(Boolean).join(' · ')}
                  </Typography>
                </Stack>
              </li>
            )}
            renderInput={(params) => <TextField {...params} label="目标 Tag" placeholder="搜索 Tag 名称" />}
          />
          {choices.isError && <Alert severity="error">{screenRequestError(choices.error, '无法查询候选 Tag')}</Alert>}

          <Box
            sx={(theme) => ({
              p: 1.25,
              borderRadius: 1,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: (theme as { platform?: { surface?: { panelSubtle?: string } } }).platform?.surface?.panelSubtle ?? theme.palette.action.hover,
            })}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1.5} flexWrap="wrap">
              <Button
                size="small"
                variant="outlined"
                startIcon={<RefreshOutlined fontSize="small" />}
                disabled={!readId || live.isFetching || busy}
                onClick={() => void live.refetch()}
              >
                {live.isFetching ? '正在读取' : '读取当前值'}
              </Button>
              {live.isSuccess && !live.isFetching ? (
                <Stack direction="row" alignItems="baseline" spacing={1} flexWrap="wrap" aria-live="polite">
                  <Typography variant="body2" sx={{ fontFamily: MONO_FONT, color: 'success.main' }}>
                    {sample
                      ? (sample.value == null ? '无数值' : `${sample.value}${unit ? ' ' + unit : ''}`)
                      : '无采样值'}
                  </Typography>
                  {sample && (sample.quality || timestamp) && (
                    <Typography variant="caption" color="text.secondary">
                      {[sample.quality, timestamp && new Date(timestamp).toLocaleString()].filter(Boolean).join(' · ')}
                    </Typography>
                  )}
                </Stack>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  {readId ? '可实时校验目标或当前点位读数' : '选择目标 Tag 后可测试读取'}
                </Typography>
              )}
            </Stack>
          </Box>

          {live.isError && <Alert severity="warning">{screenRequestError(live.error, '读取失败，请检查点位连接或权限')}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="contained" disableElevation disabled={busy || !tag?.id || tag.id === point.currentTagId} onClick={() => void preview()}>
          预览变更
        </Button>
      </DialogActions>
    </Dialog>
  );
}
