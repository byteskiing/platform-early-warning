import {
  Box, Button, Checkbox, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip,
} from '@mui/material';
import type { SystemStyleObject } from '@mui/system';
import type { Theme } from '@mui/material/styles';
import type { Ref } from 'react';
import {
  PlatformStatusIndicator, PlatformText, type PlatformStatusTone,
} from '@designer-common/mui-theme';
import type { BindingImportRow, ImportRequirement } from '../../providers/generated/early-warning-api-client';
import { configurationSecondaryTextSx, configurationTableSx } from './ConfigurationLayout';

/** A Tag name is the navigable identifier of a binding row. */
const linkTextSx = (theme: Theme): SystemStyleObject<Theme> => ({ color: theme.platform.brand.primary.main });

const STATUS: Record<string, string> = {
  subscription_required: '点位需支持订阅',
  bound: '已绑定', unbound: '待绑 Tag', scene_unbound: '未指定资产或模板', parameter_missing: '模板缺参数',
  tag_missing: '点位已删除', tag_inactive: '点位已停用', unavailable: '上游不可用', unauthorized: '无权限',
  engineering_unit_mismatch: '工程单位不一致', data_type_mismatch: '数据类型不匹配',
  duplicate_equipment_measurement: '多个设备共用测点',
  previewed: '待应用', applied: '已应用', conflict: '版本冲突', expired: '已过期', restore_preview: '回退预览', rejected: '未通过',
};

export function bindingStatus(code: string | undefined | null) {
  return STATUS[code ?? ''] ?? code ?? '—';
}

const TONES: Record<string, PlatformStatusTone> = {
  bound: 'success', applied: 'success',
  previewed: 'info', restore_preview: 'info',
  unbound: 'warning', scene_unbound: 'warning', parameter_missing: 'warning', conflict: 'warning', expired: 'warning',
  tag_missing: 'error', tag_inactive: 'error', subscription_required: 'error', unavailable: 'error', unauthorized: 'error',
  rejected: 'error', engineering_unit_mismatch: 'error', data_type_mismatch: 'error', duplicate_equipment_measurement: 'error',
};

export function bindingStatusTone(code: string | undefined | null): PlatformStatusTone {
  return TONES[code ?? ''] ?? 'neutral';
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

function StatusCell({ code }: { code?: string | null }) {
  return <PlatformStatusIndicator status={bindingStatusTone(code)} variant="dot" size="small" label={bindingStatus(code)} />;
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
      <Table size="small" stickyHeader aria-label="当前点位绑定" sx={[configurationTableSx, { minWidth: 960 }]}>
        <TableHead>
          <TableRow>
            <TableCell padding="checkbox" scope="col" sx={{ width: 42 }}>
              <Checkbox
                size="small"
                checked={allVisibleSelected}
                indeterminate={someVisibleSelected}
                disabled={disabled || selectableKeys.length === 0 || !onToggleSelectAll}
                onChange={(_, checked) => onToggleSelectAll?.(selectableKeys, checked)}
                inputProps={{ 'aria-label': '全选本页可导出点位' }}
              />
            </TableCell>
            <TableCell scope="col">参数</TableCell>
            <TableCell scope="col">使用分区</TableCell>
            <TableCell scope="col">实例 / 资产</TableCell>
            <TableCell scope="col">单位</TableCell>
            <TableCell scope="col">当前 Tag</TableCell>
            <TableCell scope="col">状态</TableCell>
            <TableCell scope="col" align="right">操作</TableCell>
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
            const configure = row.status === 'scene_unbound' || row.status === 'parameter_missing';
            return (
              <TableRow
                key={row.referenceKey || [row.sceneKeys?.join(','), row.parameterKey].join(':')}
                hover
                selected={isSelected}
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
                <TableCell component="th" scope="row">
                  <PlatformText level="compact" component="div">{row.label || row.parameterKey}</PlatformText>
                  {hasDistinctLabel && row.parameterKey && (
                    <PlatformText level="helper" component="div">{row.parameterKey}</PlatformText>
                  )}
                </TableCell>
                <TableCell>
                  <PlatformText level="compact" component="div" sx={configurationSecondaryTextSx}>
                    {(row.usedSections?.length ? row.usedSections : [row.section]).map((key) => sectionNames[key ?? ''] || key).join('、')}
                  </PlatformText>
                </TableCell>
                <TableCell>
                  <PlatformText level="compact" component="div" sx={{ overflowWrap: 'anywhere' }}>
                    {row.sceneLabel || row.sceneKeys?.join('、') || '—'}
                  </PlatformText>
                  {row.assetPath && <PlatformText level="helper" component="div" sx={{ overflowWrap: 'anywhere' }}>{row.assetPath}</PlatformText>}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.unit || '—'}</TableCell>
                <TableCell>
                  <PlatformText level="compact" component="div" sx={tagDisplay ? linkTextSx : configurationSecondaryTextSx}>
                    {tagDisplay || '—'}
                  </PlatformText>
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}><StatusCell code={row.status} /></TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {row.referenceKey ? (
                    <Button size="small" disabled={disabled} onClick={() => onEdit(row)} aria-label={editLabel + ' ' + (row.label || row.parameterKey)}>
                      {editLabel}
                    </Button>
                  ) : configure && onConfigureScene ? (
                    <Button
                      size="small" disabled={disabled} onClick={() => onConfigureScene(firstSceneKey)}
                      aria-label={(row.status === 'scene_unbound' ? '配置实例 ' : '查看模板 ') + (firstSceneKey || row.parameterKey)}
                    >
                      {row.status === 'scene_unbound' ? '配置实例' : '查看模板'}
                    </Button>
                  ) : (
                    <PlatformText level="compact" component="span">—</PlatformText>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={8} sx={{ py: 5, textAlign: 'center', borderBottom: 0 }}>
                <Stack spacing={1} alignItems="center">
                  <PlatformText level="compact">没有匹配的点位</PlatformText>
                  {hasFilters && onClearFilters && <Button size="small" onClick={onClearFilters}>重置筛选</Button>}
                </Stack>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** Rows of a batch. Rows without an issue are "待应用" while the batch is staged and "已应用" in its receipt. */
export function BindingDiffTable({ rows, applied = true }: { rows: BindingImportRow[]; applied?: boolean }) {
  if (!rows.length) return <PlatformText level="compact">当前绑定无变更</PlatformText>;
  return (
    <TableContainer
      tabIndex={0} role="region" aria-label="批次差异"
      sx={(theme) => ({ border: `1px solid ${theme.platform.border.default}`, borderRadius: `${theme.platform.shape.card}px` })}
    >
      <Table size="small" aria-label="批次差异" sx={[configurationTableSx, { minWidth: 640 }]}>
        <TableHead>
          <TableRow>
            <TableCell scope="col">位置</TableCell>
            <TableCell scope="col">参数</TableCell>
            <TableCell scope="col">实例 / 资产</TableCell>
            <TableCell scope="col">原 Tag</TableCell>
            <TableCell scope="col">目标 Tag</TableCell>
            <TableCell scope="col">校验结果</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {[row.sheet, row.row ? `第 ${row.row} 行` : null].filter(Boolean).join(' · ') || '—'}
              </TableCell>
              <TableCell component="th" scope="row">{row.label || row.parameterKey || '—'}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {row.scenes || '—'}
                {row.assetPath && <PlatformText level="helper" component="div">{row.assetPath}</PlatformText>}
              </TableCell>
              <TableCell>{row.currentTagName || row.currentTagId || '—'}</TableCell>
              <TableCell sx={linkTextSx}>{row.targetTagName || row.targetTagId || '—'}</TableCell>
              <TableCell>
                <StatusCell code={row.issueCode ? 'rejected' : applied ? 'applied' : 'previewed'} />
                {row.issueCode && <PlatformText level="helper" component="div">{ISSUES[row.issueCode] ?? row.issueCode}</PlatformText>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
