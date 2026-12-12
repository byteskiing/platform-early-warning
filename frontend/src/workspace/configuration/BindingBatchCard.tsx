import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Stack } from '@mui/material';
import { PlatformText, PlatformTitle } from '@designer-common/mui-theme';
import type { BindingImportPreview } from '../../providers/generated/early-warning-api-client';
import {
  applyBindingImport, getBindingImport, restoreBindingImport, screenRequestError,
} from '../../providers/platformScreens';
import { useConfiguration } from './ConfigurationContext';
import { configurationSecondaryTextSx } from './ConfigurationLayout';
import { BindingDiffTable, bindingStatus, bindingStatusTone } from './BindingTables';

/** A staged Equipment batch: the import preview, or a receipt opened through `?batch=`. */
export function BindingBatchCard({ batch, preview, onPreview, onClose }: {
  batch: string;
  preview: BindingImportPreview | null;
  onPreview: (preview: BindingImportPreview) => void;
  onClose: () => void;
}) {
  const { screenId, request, refreshPoints } = useConfiguration();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const receiptKey = ['early-warning-binding-batch', screenId, batch];
  const receipt = useQuery({
    queryKey: receiptKey,
    queryFn: () => getBindingImport(screenId, batch, request),
    enabled: Boolean(batch),
    retry: false,
  });
  const matching = (preview?.batchId ?? '') === batch ? preview : null;
  const status = receipt.data?.status;
  const canApply = status ? status === 'previewed' : Boolean(matching?.batchId);
  const diff = status === 'applied' ? receipt.data?.rows : matching?.rows ?? receipt.data?.rows;
  const passCount = diff ? diff.filter((row) => !row.issueCode).length : 0;
  const issueCount = diff ? diff.length - passCount : 0;
  const tone = bindingStatusTone(status || (matching ? 'previewed' : undefined));

  async function apply() {
    setBusy(true);
    setError('');
    try {
      await queryClient.cancelQueries({ queryKey: receiptKey, exact: true });
      queryClient.setQueryData(receiptKey, await applyBindingImport(screenId, batch, request));
      await refreshPoints();
    } catch (cause) {
      // An interrupted response can follow a successful apply. Fetch its authoritative receipt.
      const checked = await receipt.refetch();
      if (checked.data?.status !== 'applied') setError(screenRequestError(cause, '应用失败，请查看批次状态'));
      else await refreshPoints();
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setError('');
    try {
      onPreview(await restoreBindingImport(screenId, batch, request));
    } catch (cause) {
      setError(screenRequestError(cause, '无法生成回退预览'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box
      component="section"
      aria-label="绑定批次"
      sx={(theme) => ({
        m: 1.5, mb: 0, p: 1.5, flexShrink: 0, minWidth: 0,
        // The palette has no neutral feedback color, so an unread batch keeps the plain border.
        border: `1px solid ${theme.platform.border.default}`,
        borderLeft: `3px solid ${tone === 'neutral' || tone === 'disabled'
          ? theme.platform.border.default : theme.platform.feedback[tone].main}`,
        borderRadius: `${theme.platform.shape.control}px`,
        backgroundColor: theme.platform.surface.panel,
      })}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
          <Stack direction="row" alignItems="center" spacing={1.25} flexWrap="wrap" sx={{ minWidth: 0 }}>
            <PlatformTitle level="sm" component="h3">{batch ? '绑定批次' : '导入预览'}</PlatformTitle>
            {batch && (
              <PlatformText level="helper" component="span" sx={[configurationSecondaryTextSx, { overflowWrap: 'anywhere' }]}>
                {batch}
              </PlatformText>
            )}
            <PlatformText level="compact" component="span" sx={configurationSecondaryTextSx}>
              {status ? bindingStatus(status) : matching ? '待应用' : '查询批次状态'}
            </PlatformText>
            {diff && diff.length > 0 && (
              <PlatformText level="helper" component="span" sx={configurationSecondaryTextSx}>
                {`共 ${diff.length} 项（通过 ${passCount}${issueCount > 0 ? `，未通过 ${issueCount}` : ''}）`}
              </PlatformText>
            )}
          </Stack>
          <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
            {batch && (
              <Button size="small" disabled={busy || receipt.isFetching} onClick={() => void receipt.refetch()}>查询批次</Button>
            )}
            {status === 'applied' && (
              <Button size="small" variant="outlined" disabled={busy} onClick={() => void restore()}>预览回退</Button>
            )}
            {canApply && (
              <Button size="small" variant="contained" disableElevation disabled={busy} onClick={() => void apply()}>应用绑定</Button>
            )}
            <Button size="small" color="inherit" disabled={busy} onClick={onClose}>关闭</Button>
          </Stack>
        </Stack>
        {(receipt.isError || error) && (
          <Alert severity="error">{error || screenRequestError(receipt.error, '无法查询批次状态')}</Alert>
        )}
        {canApply && <Alert severity="warning">应用后共用此绑定的画面立即生效。</Alert>}
        {diff && <BindingDiffTable rows={diff} applied={status === 'applied'} />}
      </Stack>
    </Box>
  );
}
