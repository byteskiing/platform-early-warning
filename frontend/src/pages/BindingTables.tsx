import { Box, Button, Checkbox, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import type { Ref } from 'react';
import type { BindingImportRow, ImportRequirement } from '../providers/generated/early-warning-api-client';
import { sceneDisplayName } from '../screens/coal-to-olefins/points';

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const STATUS: Record<string, string> = {
  subscription_required: '点位需支持订阅',
  bound: '已绑定', unbound: '待绑 Tag', scene_unbound: '场景未映射', parameter_missing: '模板缺参数',
  tag_missing: '点位已删除', tag_inactive: '点位已停用', unavailable: '上游不可用', unauthorized: '无权限',
  previewed: '待应用', applied: '已应用', conflict: '版本冲突', expired: '已过期', restore_preview: '回退预览', rejected: '未通过',
};
export function bindingStatus(code: string | undefined | null) {
  return STATUS[code ?? ''] ?? code ?? '—';
}

export function bindingStatusColor(code: string | undefined | null): string {
  switch (code) {
    case 'bound':
    case 'applied':
      return 'success.main';
    case 'previewed':
    case 'restore_preview':
      return 'primary.main';
    case 'scene_unbound':
    case 'parameter_missing':
    case 'conflict':
    case 'expired':
      return 'warning.main';
    case 'tag_missing':
    case 'tag_inactive':
    case 'subscription_required':
    case 'unavailable':
    case 'unauthorized':
    case 'rejected':
      return 'error.main';
    default:
      return 'text.secondary';
  }
}

const ISSUES: Record<string, string> = {
  subscription_required: '请选择支持订阅的点位',
  unknown_or_stale_reference: '行引用已过期，请重新导出点位表', duplicate_reference: '重复行', wrong_section: '请在指定的主工作表填写 Tag',
  tag_not_found_or_ambiguous: 'Tag 名称不存在或不唯一', tag_out_of_scope: 'Tag 超出资产范围',
  tag_not_readable: '点位不可读', data_type_mismatch: '数据类型不兼容', engineering_unit_mismatch: '工程单位不匹配',
  unauthorized: '无权修改该行', template_item_missing: '参数模板项缺失', asset_not_found: '资产不存在',
  tag_inactive: '点位已停用', changed_since_apply: '该行在应用后已再次修改',
  no_binding_change: '当前绑定无变更', invalid_tag_reference: '无效的 Tag ID',
};

const headerCellSx = (theme: Theme) => ({
  bgcolor: (theme as { platform?: { surface?: { panelSubtle?: string } } }).platform?.surface?.panelSubtle ?? theme.palette.action.hover,
  color: 'text.secondary',
  fontSize: '0.75rem',
  fontWeight: 500,
  whiteSpace: 'nowrap',
  borderBottom: '1px solid',
  borderColor: 'divider',
  py: 1,
});

function StatusCell({ code }: { code?: string | null }) {
  const color = bindingStatusColor(code);
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, color, whiteSpace: 'nowrap' }}>
      <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor', flexShrink: 0 }} />
      {bindingStatus(code)}
    </Box>
  );
}

export function BindingRequirementsTable({
  scrollRef, rows, sectionNames, disabled, hasFilters, selectedKeys = [], onToggleSelect, onToggleSelectAll,
  onClearFilters, onConfigureScene, onEdit,
}: {
  rows: ImportRequirement[];
  scrollRef: Ref<HTMLDivElement>;
  sectionNames: Record<string, string>;
  disabled: boolean;
  hasFilters?: boolean;
  selectedKeys?: readonly string[];
  onToggleSelect?: (referenceKey: string) => void;
  onToggleSelectAll?: (referenceKeys: string[], checked: boolean) => void;
  onClearFilters?: () => void;
  onConfigureScene?: (sceneKey?: string) => void;
  onEdit: (row: ImportRequirement) => void;
}) {
  const selectedSet = new Set(selectedKeys);
  const selectableKeys = rows.map((row) => row.referenceKey).filter((key): key is string => Boolean(key));
  const selectedVisibleCount = selectableKeys.filter((key) => selectedSet.has(key)).length;
  const allVisibleSelected = selectableKeys.length > 0 && selectedVisibleCount === selectableKeys.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  return (
    <TableContainer
      ref={scrollRef}
      tabIndex={0}
      role="region"
      aria-label="当前点位绑定"
      sx={{ flex: 1, minHeight: 120, overflow: 'auto' }}
    >
      <Table size="small" stickyHeader aria-label="当前点位绑定" sx={{ minWidth: 960 }}>
        <TableHead>
          <TableRow>
            <TableCell padding="checkbox" scope="col" sx={(theme) => ({ ...headerCellSx(theme), width: 42 })}>
              <Checkbox
                size="small"
                checked={allVisibleSelected}
                indeterminate={someVisibleSelected}
                disabled={disabled || selectableKeys.length === 0 || !onToggleSelectAll}
                onChange={(_, checked) => onToggleSelectAll?.(selectableKeys, checked)}
                inputProps={{ 'aria-label': '全选本页可导出点位' }}
              />
            </TableCell>
            <TableCell scope="col" sx={headerCellSx}>参数</TableCell>
            <TableCell scope="col" sx={headerCellSx}>使用分区</TableCell>
            <TableCell scope="col" sx={headerCellSx}>场景 / 资产</TableCell>
            <TableCell scope="col" sx={headerCellSx}>单位</TableCell>
            <TableCell scope="col" sx={headerCellSx}>当前 Tag</TableCell>
            <TableCell scope="col" sx={headerCellSx}>状态</TableCell>
            <TableCell scope="col" align="right" sx={headerCellSx}>操作</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const hasDistinctLabel = Boolean(row.label && row.label !== row.parameterKey);
            const firstSceneKey = row.sceneKeys?.[0];
            const tagDisplay = row.currentTagName || row.currentTagId;
            const editLabel = row.currentTagId ? '更换 Tag' : '绑定 Tag';
            const selectable = Boolean(row.referenceKey);
            const isSelected = Boolean(row.referenceKey && selectedSet.has(row.referenceKey));
            return (
              <TableRow
                key={row.referenceKey || [row.sceneKeys?.join(','), row.parameterKey].join(':')}
                hover
                selected={isSelected}
                sx={{ '&:last-child td, &:last-child th': { borderBottom: 0 } }}
              >
                <TableCell padding="checkbox" sx={{ py: 0.5 }}>
                  {selectable ? (
                    <Checkbox
                      size="small"
                      checked={isSelected}
                      disabled={disabled || !onToggleSelect}
                      onChange={() => row.referenceKey && onToggleSelect?.(row.referenceKey)}
                      inputProps={{ 'aria-label': '选择点位 ' + (row.label || row.parameterKey) }}
                    />
                  ) : (
                    <Tooltip title={`${bindingStatus(row.status)}，无法单独导出此项`}>
                      <span>
                        <Checkbox
                          size="small"
                          disabled
                          checked={false}
                          inputProps={{ 'aria-label': '不可选择 ' + (row.label || row.parameterKey) }}
                        />
                      </span>
                    </Tooltip>
                  )}
                </TableCell>
                <TableCell component="th" scope="row" sx={{ py: 1 }}>
                  <Typography
                    variant="body2"
                    sx={{ fontFamily: hasDistinctLabel ? 'inherit' : MONO_FONT, color: 'text.primary' }}
                  >
                    {row.label || row.parameterKey}
                  </Typography>
                  {hasDistinctLabel && row.parameterKey && (
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ fontFamily: MONO_FONT }}>
                      {row.parameterKey}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={{ color: 'text.secondary', py: 1 }}>
                  {(row.usedSections?.length ? row.usedSections : [row.section]).map((key) => sectionNames[key] || key).join('、')}
                </TableCell>
                <TableCell sx={{ py: 1 }}>
                  <Typography variant="body2" sx={{ fontFamily: MONO_FONT, overflowWrap: 'anywhere' }}>
                    {row.sceneLabel || row.sceneKeys?.map(sceneDisplayName).join('、') || '—'}
                  </Typography>
                  {row.assetPath && (
                    <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {row.assetPath}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap', color: row.unit ? 'text.primary' : 'text.secondary', py: 1 }}>
                  {row.unit || '—'}
                </TableCell>
                <TableCell sx={{ py: 1 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      fontFamily: tagDisplay ? MONO_FONT : 'inherit',
                      fontSize: tagDisplay ? '0.8125rem' : undefined,
                      color: tagDisplay ? 'primary.main' : 'text.secondary',
                    }}
                  >
                    {tagDisplay || '—'}
                  </Typography>
                </TableCell>
                <TableCell sx={{ py: 1 }}>
                  <StatusCell code={row.status} />
                </TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap', py: 1 }}>
                  {row.referenceKey ? (
                    <Button
                      size="small"
                      disabled={disabled}
                      onClick={() => onEdit(row)}
                      aria-label={editLabel + ' ' + (row.label || row.parameterKey)}
                    >
                      {editLabel}
                    </Button>
                  ) : row.status === 'scene_unbound' && onConfigureScene ? (
                    <Button
                      size="small"
                      color="warning"
                      disabled={disabled}
                      onClick={() => onConfigureScene(firstSceneKey)}
                      aria-label={'映射场景 ' + (firstSceneKey || row.parameterKey)}
                    >
                      映射场景
                    </Button>
                  ) : row.status === 'parameter_missing' && onConfigureScene ? (
                    <Button
                      size="small"
                      disabled={disabled}
                      onClick={() => onConfigureScene(firstSceneKey)}
                      aria-label={'查看模板缺项 ' + (firstSceneKey || '') + ' ' + row.parameterKey}
                    >
                      查看模板缺项
                    </Button>
                  ) : (
                    <Typography variant="caption" color="text.secondary">—</Typography>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={8} sx={{ py: 5, textAlign: 'center', borderBottom: 0 }}>
                <Stack spacing={1} alignItems="center">
                  <Typography variant="body2" color="text.secondary">没有匹配的点位</Typography>
                  {hasFilters && onClearFilters && (
                    <Button size="small" onClick={onClearFilters}>重置筛选</Button>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function BindingDiffTable({ rows }: { rows: BindingImportRow[] }) {
  if (!rows.length) return <Typography variant="body2" color="text.secondary">当前绑定无变更</Typography>;
  return (
    <TableContainer tabIndex={0} role="region" aria-label="批次差异" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
      <Table size="small" aria-label="批次差异">
        <TableHead>
          <TableRow>
            <TableCell scope="col" sx={headerCellSx}>位置</TableCell>
            <TableCell scope="col" sx={headerCellSx}>参数</TableCell>
            <TableCell scope="col" sx={headerCellSx}>场景 / 资产</TableCell>
            <TableCell scope="col" sx={headerCellSx}>原 Tag</TableCell>
            <TableCell scope="col" sx={headerCellSx}>目标 Tag</TableCell>
            <TableCell scope="col" sx={headerCellSx}>校验结果</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index} hover sx={{ '&:last-child td, &:last-child th': { borderBottom: 0 } }}>
              <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                {[row.sheet, row.row ? '第 ' + row.row + ' 行' : null].filter(Boolean).join(' · ') || '—'}
              </TableCell>
              <TableCell component="th" scope="row">{row.label || row.parameterKey || '—'}</TableCell>
              <TableCell sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem', overflowWrap: 'anywhere' }}>
                {row.scenes || '—'}
                {row.assetPath && (
                  <Typography variant="caption" color="text.secondary" display="block">{row.assetPath}</Typography>
                )}
              </TableCell>
              <TableCell sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem', color: 'text.secondary' }}>
                {row.currentTagName || row.currentTagId || '—'}
              </TableCell>
              <TableCell sx={{ fontFamily: MONO_FONT, fontSize: '0.8125rem', color: 'primary.main' }}>
                {row.targetTagName || row.targetTagId || '—'}
              </TableCell>
              <TableCell sx={{ color: row.issueCode ? 'error.main' : 'success.main', whiteSpace: 'nowrap' }}>
                {row.issueCode ? ISSUES[row.issueCode] ?? row.issueCode : '通过'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
