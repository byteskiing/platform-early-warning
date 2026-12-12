import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Autocomplete, Box, Button, MenuItem, Stack, TableCell, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import type {
  AssetChoice, EquipmentParameterTemplate, ImportRequirement, SceneBinding, SceneDirectoryEntry,
} from '../providers/generated/early-warning-api-client';
import { platformBindings, screenRequestError } from '../providers/platformScreens';
import { equipmentParameterTemplateUrl } from '../providers/runtimeConfig';
import { sceneDisplayName } from '../screens/coal-to-olefins/points';
import { publishedCoverage, selectedTemplateCoverage, uniqueCompleteTemplate } from './sceneCoverage';

interface Props {
  screenId: string;
  request?: typeof fetch;
  sceneKey: string;
  binding?: SceneBinding;
  instance?: SceneDirectoryEntry;
  assets: AssetChoice[];
  templates: EquipmentParameterTemplate[];
  requirements: ImportRequirement[];
  editing: boolean;
  highlighted: boolean;
  publishing: boolean;
  dirty: boolean;
  onUpdate: (assetId: number | null, templateId: number | null) => void;
  onEdit: () => void;
  onViewPoints?: () => void;
  onOpenCatalog: () => void;
  onCommission?: () => void;
  commissionDisabled?: boolean;
}

export function SceneMappingRow({
  screenId, request, sceneKey, binding, instance, assets, templates, requirements, editing: requested, highlighted, publishing, dirty,
  onUpdate, onEdit, onViewPoints, onOpenCatalog, onCommission, commissionDisabled,
}: Props) {
  const editable = !instance || Boolean(binding?.assetId && binding.parameterTemplateId);
  const editing = requested && editable;
  const asset = assets.find((option) => option.id === binding?.assetId);
  const selected = templates.find((option) => option.id === binding?.parameterTemplateId);
  const compatible = templates.filter((item) => !item.targetAssetNodeTypeCode ||
    item.targetAssetNodeTypeCode.toLowerCase() === asset?.assetNodeTypeCode?.toLowerCase());
  const published = publishedCoverage(requirements, binding?.assetId, binding?.parameterTemplateId);
  const coverage = useQuery({
    queryKey: ['early-warning-template-coverage', screenId, sceneKey, asset?.id],
    queryFn: ({ signal }) => platformBindings(request).coverage(screenId, sceneKey, asset!.id!, signal),
    enabled: Boolean(asset?.id && editing),
    retry: false,
    refetchOnWindowFocus: 'always',
  });
  const [suggestFor, setSuggestFor] = useState<number>();
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [highlighted]);
  useEffect(() => {
    if (!editing || publishing || !suggestFor || suggestFor !== asset?.id || binding?.parameterTemplateId ||
      !coverage.data || coverage.isFetching || coverage.isError) return;
    const id = uniqueCompleteTemplate(coverage.data);
    if (id && compatible.some((option) => option.id === id)) {
      setSuggestFor(undefined);
      onUpdate(suggestFor, id);
    }
  }, [editing, publishing, suggestFor, asset?.id, binding?.parameterTemplateId, coverage.data, coverage.isFetching,
    coverage.isError, compatible, onUpdate]);

  const matches = coverage.isError ? [] : coverage.data?.templates ?? [];
  const required = coverage.data?.requiredParameterKeys;
  const match = matches.find((item) => item.templateId === selected?.id);
  const stats = editing ? selectedTemplateCoverage(required, match) : published;
  const accessDenied = ['access_denied', 'unauthorized'].includes(match?.error ?? '') ||
    (!editing && requirements.some((row) => row.status === 'unauthorized'));
  const total = required?.length ?? (requirements.length || undefined);
  const name = instance?.displayName ?? sceneDisplayName(sceneKey);
  const displayAsset = (item: AssetChoice) => [item.name, item.path !== item.name && item.path].filter(Boolean).join(' · ');

  return (
    <TableRow ref={rowRef} selected={highlighted}>
      <TableCell component="th" scope="row" sx={{ position: 'sticky', insetInlineStart: 0, zIndex: 1, bgcolor: 'background.paper' }}>
        <Typography variant="body2" fontWeight={500}>{name}</Typography>
        {!name.includes(sceneKey) && <Typography variant="caption" color="text.secondary">{sceneKey}{instance?.inService === false && ' · 未投用'}</Typography>}
      </TableCell>
      <TableCell>
        {editing && !instance ? (
          <Autocomplete
            size="small" options={assets} value={asset ?? null} disabled={publishing}
            getOptionLabel={displayAsset} getOptionKey={(item) => item.id!}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_, next) => { setSuggestFor(next?.id); onUpdate(next?.id ?? null, null); }}
            renderInput={(params) => <TextField {...params} label={sceneKey + ' 资产'} />}
          />
        ) : asset ? displayAsset(asset) : '待映射'}
      </TableCell>
      <TableCell>
        {editing && asset?.id ? (
          <TextField
            select fullWidth size="small" label={sceneKey + ' 参数模板'} disabled={publishing}
            value={compatible.some((item) => item.id === selected?.id) ? selected?.id : ''}
            onChange={(event) => { setSuggestFor(undefined); onUpdate(asset.id!, Number(event.target.value)); }}
          >
            {!compatible.length && <MenuItem value="" disabled>无可用模板</MenuItem>}
            {compatible.map((item) => {
              const candidate = selectedTemplateCoverage(required, matches.find((entry) => entry.templateId === item.id));
              return <MenuItem value={item.id} key={item.id}>
                {item.name}{candidate ? ' · 覆盖 ' + candidate.covered + '/' + candidate.total :
                  coverage.isFetching ? ' · 读取中' : ' · 覆盖情况不可用'}
              </MenuItem>;
            })}
          </TextField>
        ) : selected?.name ?? (asset && !instance ? '待选模板' : '—')}
        {editing && asset && !compatible.length && (
          <Button component="a" size="small" target="_blank" rel="noopener noreferrer"
            href={equipmentParameterTemplateUrl()} onClick={onOpenCatalog}>
            新建参数模板
          </Button>
        )}
      </TableCell>
      <TableCell>
        {instance && (!instance.inService || !binding?.parameterTemplateId) && !editing ? '—' : stats ? (
          <>
            <Typography variant="body2">{stats.covered} / {stats.total}</Typography>
            {stats.missing.length > 0 && (
              <Box component="details" open={highlighted || undefined} sx={{ mt: 0.25 }}>
                <Box component="summary" sx={{ cursor: 'pointer', color: 'primary.main' }}>
                  查看 {stats.missing.length} 个缺项
                </Box>
                <Box component="ul" sx={{ my: 0.5, pl: 2, overflowWrap: 'anywhere' }}>
                  {stats.missing.map((key) => <li key={key}>{key}</li>)}
                </Box>
                {selected?.id && <Button component="a" href={equipmentParameterTemplateUrl(selected.id)}
                  size="small" target="_blank" rel="noopener noreferrer" onClick={onOpenCatalog}>
                  去设备管理补参数
                </Button>}
              </Box>
            )}
          </>
        ) : editing && coverage.isError ? (
          <Stack alignItems="flex-start">
            <Typography variant="caption" color="error.main">{screenRequestError(coverage.error, '覆盖情况读取失败')}</Typography>
            <Button size="small" onClick={() => void coverage.refetch()}>重试</Button>
          </Stack>
        ) : accessDenied ? '无权读取覆盖情况'
          : match?.error || (!editing && binding && !published) ? '覆盖情况不可用'
          : selected && coverage.isFetching ? '正在读取…'
          : total !== undefined ? '需要 ' + total + ' 项' : '—'}
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{stats?.bound != null ? stats.bound + ' / ' + stats.covered : '—'}</TableCell>
      <TableCell align="right">
        <Stack alignItems="flex-end">
          {instance && onCommission && (
            <Tooltip title={commissionDisabled ? '先保存或放弃资产/模板修改，再配置投用' : ''}>
              <span>
                <Button size="small" disabled={commissionDisabled || publishing} onClick={onCommission}>投用与参数</Button>
              </span>
            </Tooltip>
          )}
          {!editing && editable && <Button size="small" disabled={publishing} onClick={onEdit}>
            {stats?.missing.length ? '更换模板' : binding ? '编辑映射' : '配置场景'}
          </Button>}
          {onViewPoints && instance?.inService !== false && binding?.assetId && binding.parameterTemplateId && (
            <Button size="small" disabled={publishing || dirty} onClick={onViewPoints}>查看点位</Button>
          )}
        </Stack>
      </TableCell>
    </TableRow>
  );
}
