import { useCallback, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { ArrowBackOutlined, DownloadOutlined, UndoOutlined, UploadOutlined } from '@mui/icons-material';
import type { BindingImportPreview, BindingImportReceipt } from '../providers/generated/early-warning-api-client';
import {
  applyBindingImport,
  downloadBindingTemplate,
  getBindingImport,
  previewBindingImport,
  restoreBindingImport,
  screenRequestError,
} from '../providers/platformScreens';
import { useQueryClient } from '@tanstack/react-query';

const STATUS_LABELS: Record<string, string> = {
  bound: '已绑定',
  unbound: '未绑定',
  scene_unbound: '场景未配置',
  parameter_missing: '目录参数缺失',
  tag_missing: '点位已删除',
  tag_inactive: '点位已停用',
  unavailable: '上游不可用',
};

const ISSUE_LABELS: Record<string, string> = {
  unknown_or_stale_reference: '行引用已过期，请重新下载模板',
  duplicate_reference: '重复行',
  tag_not_found_or_ambiguous: 'Tag 名称不存在或不唯一',
  tag_out_of_scope: 'Tag 超出画面资产范围',
  tag_not_readable: '点位不可读',
  data_type_mismatch: '数据类型不兼容',
  engineering_unit_mismatch: '工程单位不匹配',
  unauthorized: '无权限修改该行',
  template_item_missing: '参数模板项缺失',
  asset_not_found: '资产不存在',
  tag_inactive: '点位已停用',
  changed_since_apply: '该行在应用后已被再次修改',
  no_binding_change: '模板无待应用变更',
};

function issueLabel(code?: string | null): string {
  return code ? ISSUE_LABELS[code] ?? code : '';
}

/**
 * OPC parameter binding console: download the generated workbook, preview a
 * filled upload, apply the staged Equipment batch, query receipts and build
 * reverse previews. The page shows the current resolved point status next to
 * the import workflow.
 */
export default function OpcBindingsPage() {
  const { screenId = '' } = useParams<{ screenId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const [preview, setPreview] = useState<BindingImportPreview | null>(null);
  const [receipt, setReceipt] = useState<BindingImportReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownload = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await downloadBindingTemplate(screenId);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'opc-parameter-bindings.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(screenRequestError(e, '无法下载点位模板'));
    } finally {
      setBusy(false);
    }
  }, [screenId]);

  const handlePreview = useCallback(async (file: File) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setReceipt(null);
    try {
      const result = await previewBindingImport(screenId, file);
      setPreview(result);
      if (result.batchId) {
        setNotice(`预览已生成批次 ${result.batchId.slice(0, 8)}…，运行绑定保持不变，确认后应用。`);
      }
    } catch (e) {
      setError(screenRequestError(e, '无法解析上传的工作簿'));
    } finally {
      setBusy(false);
    }
  }, [screenId]);

  const handleApply = useCallback(async (batchId: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await applyBindingImport(screenId, batchId);
      setReceipt(result);
      setPreview(null);
      setNotice(result.status === 'applied'
        ? `批次已应用（版本 ${result.appliedAt ?? ''}）。画面配置将在下一次刷新切到新绑定。`
        : `批次状态：${result.status}`);
      // An applied batch must reach the running screen immediately.
      await queryClient.invalidateQueries({ queryKey: ['early-warning-runtime', screenId] });
    } catch (e) {
      setError(screenRequestError(e, '应用批次被拒绝，当前绑定保持不变'));
    } finally {
      setBusy(false);
    }
  }, [screenId, queryClient]);

  const handleQueryBatch = useCallback(async () => {
    if (!receipt && !preview?.batchId) return;
    setBusy(true);
    setError(null);
    try {
      const batchId = receipt?.batchId ?? preview!.batchId!;
      const result = await getBindingImport(screenId, batchId);
      setReceipt(result);
      setNotice(`批次状态：${result.status}`);
    } catch (e) {
      setError(screenRequestError(e, '无法查询批次状态'));
    } finally {
      setBusy(false);
    }
  }, [screenId, receipt, preview]);

  const handleRestorePreview = useCallback(async () => {
    const batchId = receipt?.batchId ?? preview?.batchId;
    if (!batchId) return;
    setBusy(true);
    setError(null);
    try {
      const result = await restoreBindingImport(screenId, batchId);
      setPreview(result);
      setReceipt(null);
      setNotice(result.batchId
        ? '已生成逆向预览，确认后应用即可回退。'
        : '逆向预览存在问题行，请逐行核对。');
    } catch (e) {
      setError(screenRequestError(e, '无法生成回退预览'));
    } finally {
      setBusy(false);
    }
  }, [screenId, receipt, preview]);

  const rows = preview?.rows ?? receipt?.rows ?? [];
  const hasActiveBatch = Boolean(preview?.batchId ?? receipt?.batchId);

  return (
    <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Stack direction="row" spacing={1} alignItems="center">
          <Button startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/early-warning/screens/${screenId}`)}>
            返回驾驶舱
          </Button>
          <Typography variant="h6">OPC 参数绑定</Typography>
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button startIcon={<DownloadOutlined />} disabled={busy} onClick={handleDownload}>下载模板</Button>
          <Button
            component="label"
            startIcon={busy ? <CircularProgress size={14} /> : <UploadOutlined />}
            disabled={busy}
          >
            上传预览
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handlePreview(file);
                event.target.value = '';
              }}
            />
          </Button>
          {preview?.batchId && (
            <Button variant="contained" disabled={busy} onClick={() => void handleApply(preview.batchId!)}>
              应用绑定
            </Button>
          )}
          {hasActiveBatch && (
            <>
              <Button disabled={busy} onClick={() => void handleQueryBatch()}>查询批次</Button>
              <Button startIcon={<UndoOutlined />} disabled={busy} onClick={() => void handleRestorePreview()}>
                预览回退
              </Button>
            </>
          )}
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="info">{notice}</Alert>}
      {!preview && !receipt && (
        <Alert severity="info">
          下载模板后按行填写 Tag 列（资产下唯一名称或 id:编号），上传预览确认差异后应用。
          空白保留当前绑定；应用前运行绑定保持不变。
        </Alert>
      )}

      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell>行</TableCell>
              <TableCell>场景</TableCell>
              <TableCell>资产路径</TableCell>
              <TableCell>参数</TableCell>
              <TableCell>名称</TableCell>
              <TableCell>单位</TableCell>
              <TableCell>状态</TableCell>
              <TableCell>当前 Tag</TableCell>
              <TableCell>目标 Tag</TableCell>
              <TableCell>问题</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={`${row.referenceKey}-${index}`}>
                <TableCell>{row.row || index + 1}</TableCell>
                <TableCell>{row.scenes}</TableCell>
                <TableCell>{row.assetPath}</TableCell>
                <TableCell>{row.parameterKey}</TableCell>
                <TableCell>{row.label}</TableCell>
                <TableCell>{row.unit}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={STATUS_LABELS[row.status ?? ''] ?? row.status ?? '—'}
                    color={row.status === 'bound' ? 'success' : row.issueCode ? 'error' : 'default'}
                    variant="outlined"
                  />
                </TableCell>
                <TableCell>{row.currentTagName ?? row.currentTagId ?? '—'}</TableCell>
                <TableCell>{row.targetTagName ?? row.targetTagId ?? '—'}</TableCell>
                <TableCell>{issueLabel(row.issueCode)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} align="center">
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    尚无预览结果。
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}
