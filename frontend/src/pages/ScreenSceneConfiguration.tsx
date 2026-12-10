import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Button, CircularProgress, Paper, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Typography,
} from '@mui/material';
import { platformBindings, screenRequestError } from '../providers/platformScreens';
import type { BindingDraft, ImportRequirement, SceneBinding } from '../providers/generated/early-warning-api-client';
import { SceneMappingRow } from './SceneMappingRow';

interface ScreenSceneConfigurationProps {
  screenId: string;
  highlightScene?: string;
  unmappedOnly?: boolean;
  requirements?: ImportRequirement[];
  onPublished: (sceneKey?: string) => void | Promise<void>;
  onViewPoints?: (sceneKey: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onPublishingChange?: (publishing: boolean) => void;
  onShowAllScenes?: () => void;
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

export function ScreenSceneConfiguration(props: ScreenSceneConfigurationProps) {
  return <SceneConfigurationForm key={props.screenId} {...props} />;
}

interface SceneEdits {
  base: BindingDraft;
  scenes: SceneBinding[];
  changed: Set<string>;
  saved?: boolean;
}

function SceneConfigurationForm({
  screenId, highlightScene, unmappedOnly, requirements, onPublished, onViewPoints, onDirtyChange, onPublishingChange, onShowAllScenes,
}: ScreenSceneConfigurationProps) {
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
  const [edits, setEdits] = useState(() => queryClient.getQueryData<SceneEdits>(['early-warning-scene-edits', screenId]));
  const [editingScene, setEditingScene] = useState<string | undefined>(highlightScene);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string>();
  const catalogOpened = useRef(false);
  const mounted = useRef(true);
  const dirty = Boolean(edits);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { setEditingScene(highlightScene); }, [highlightScene]);
  useEffect(() => {
    const key = ['early-warning-scene-edits', screenId];
    if (edits) queryClient.setQueryData(key, edits);
    else queryClient.removeQueries({ queryKey: key, exact: true });
  }, [edits, queryClient, screenId]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => { onPublishingChange?.(publishing); }, [publishing, onPublishingChange]);
  useEffect(() => () => onPublishingChange?.(false), [onPublishingChange]);
  useEffect(() => {
    function refreshCatalog() {
      if (!catalogOpened.current || document.visibilityState === 'hidden') return;
      catalogOpened.current = false;
      void queryClient.invalidateQueries({ queryKey: ['early-warning-template-coverage', screenId] });
      void queryClient.invalidateQueries({ queryKey: ['early-warning-scene-configuration', screenId] });
      void queryClient.invalidateQueries({ queryKey: ['early-warning-binding-requirements', screenId] });
    }
    window.addEventListener('focus', refreshCatalog);
    document.addEventListener('visibilitychange', refreshCatalog);
    return () => {
      window.removeEventListener('focus', refreshCatalog);
      document.removeEventListener('visibilitychange', refreshCatalog);
    };
  }, [screenId, queryClient]);

  if (!configuration.data) {
    if (configuration.isError) return (
      <Alert severity="error" action={<Button onClick={() => void configuration.refetch()}>重试</Button>}>
        {screenRequestError(configuration.error, '无法读取场景映射')}
      </Alert>
    );
    return <Stack direction="row" alignItems="center" spacing={1.5} sx={{ py: 3 }}>
      <CircularProgress size={20} aria-label="正在读取场景映射" />
      <Typography variant="body2">正在读取场景映射…</Typography>
    </Stack>;
  }

  const { draft, options } = configuration.data;
  const existing = (edits?.base ?? draft).bindings?.scenes ?? [];
  const selected = edits?.scenes ?? existing;
  const scenes = options.scenes ?? [];
  const unmapped = new Set(requirements?.filter((row) => row.status === 'scene_unbound').flatMap((row) => row.sceneKeys ?? []));
  const visible = unmappedOnly ? scenes.filter((key) => requirements?.length
    ? unmapped.has(key) : !existing.some((row) => row.sceneKey === key && row.assetId && row.parameterTemplateId)) : scenes;
  const autoEdit = !existing.length || unmappedOnly;
  const mapped = selected.filter((row) => row.assetId && row.parameterTemplateId).length;

  function update(sceneKey: string, assetId: number | null, parameterTemplateId: number | null) {
    setError(undefined);
    setEdits((current) => {
      const base = current?.base ?? draft;
      const scenes = (current?.scenes ?? base.bindings?.scenes ?? []).filter((row) => row.sceneKey !== sceneKey);
      if (assetId !== null) scenes.push({ sceneKey, assetId, parameterTemplateId });
      const changed = new Set(current?.changed);
      const original = base.bindings?.scenes?.find((row) => row.sceneKey === sceneKey);
      if ((original?.assetId ?? null) === assetId && (original?.parameterTemplateId ?? null) === parameterTemplateId) {
        changed.delete(sceneKey);
      } else {
        changed.add(sceneKey);
      }
      return changed.size ? { base, scenes, changed } : undefined;
    });
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (publishing) return;
    if (!selected.length || selected.some((row) => !row.parameterTemplateId)) {
      setError('请至少配置一个场景，并为每个已选资产选择参数模板');
      return;
    }
    setPublishing(true);
    setError(undefined);
    try {
      const client = platformBindings();
      const base = edits?.base ?? draft;
      const saved = edits && !edits.saved ? await client.draftPUT(screenId, {
        draftId: base.draftId, bindings: { scenes: selected, hazards: base.bindings?.hazards ?? [] },
      }) : base;
      queryClient.setQueryData(configKey, { draft: saved, options });
      // Keep the saved revision for a retry if publication fails after the draft was accepted.
      if (edits) {
        const accepted = { ...edits, base: saved, saved: true };
        queryClient.setQueryData(['early-warning-scene-edits', screenId], accepted);
        if (mounted.current) setEdits(accepted);
      }
      await client.apply(screenId, { draftId: saved.draftId });
      const target = edits?.changed.size === 1 ? Array.from(edits.changed)[0] : highlightScene;
      queryClient.removeQueries({ queryKey: ['early-warning-scene-edits', screenId], exact: true });
      if (mounted.current) {
        setEdits(undefined);
        onDirtyChange?.(false);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['early-warning-runtime', screenId] }),
        queryClient.invalidateQueries({ queryKey: configKey }),
        queryClient.invalidateQueries({ queryKey: ['early-warning-binding-requirements', screenId], refetchType: mounted.current ? 'none' : 'active' }),
      ]);
      if (mounted.current) await onPublished(selected.some((row) => row.sceneKey === target) ? target : undefined);
    } catch (failure) {
      setError(screenRequestError(failure, '无法发布场景映射', '当前账号没有维护场景的权限', SCENE_ISSUES));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Stack component="form" onSubmit={publish} spacing={2} aria-label="场景映射">
      {error && <Alert severity="error" action={<Button size="small" color="inherit" onClick={() => {
        setEdits(undefined); setError(undefined); void configuration.refetch();
      }}>{dirty ? '放弃修改并重新读取' : '重新读取'}</Button>}>{error}</Alert>}
      {configuration.isError && <Alert severity="error" action={<Button onClick={() => void configuration.refetch()}>重试</Button>}>
        {screenRequestError(configuration.error, '场景配置刷新失败')}
      </Alert>}
      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}
          sx={{ px: 2, py: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" alignItems="baseline" spacing={1.5}>
            <Typography component="h2" variant="subtitle1">{unmappedOnly ? '待映射场景' : '场景与资产映射'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {unmappedOnly ? visible.length + ' 个场景' : '已映射 ' + mapped + ' / ' + scenes.length}
            </Typography>
            {unmappedOnly && onShowAllScenes && <Button size="small" onClick={onShowAllScenes}>全部场景</Button>}
          </Stack>
          <Stack direction="row" spacing={1}>
            {(dirty || editingScene) && <Button size="small" disabled={publishing}
              onClick={() => { setEdits(undefined); setEditingScene(undefined); setError(undefined); }}>
              取消修改
            </Button>}
            {(dirty || autoEdit || editingScene) && <Button type="submit" size="small" variant="contained"
              disabled={publishing || !selected.length}>
              保存并发布
            </Button>}
          </Stack>
        </Stack>
        <TableContainer role="region" aria-label="场景映射表" tabIndex={0} sx={{ maxHeight: '70vh' }}>
          <Table size="small" stickyHeader sx={{ minWidth: 890, '& thead th': { whiteSpace: 'nowrap', bgcolor: 'background.paper' } }}>
            <TableHead>
              <TableRow>
                <TableCell scope="col">场景</TableCell>
                <TableCell scope="col" sx={{ width: '24%' }}>实际资产</TableCell>
                <TableCell scope="col" sx={{ width: '23%' }}>参数模板</TableCell>
                <TableCell scope="col">模板覆盖</TableCell>
                <TableCell scope="col">已绑定 / 已覆盖</TableCell>
                <TableCell scope="col" align="right">操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((sceneKey) => <SceneMappingRow key={sceneKey} screenId={screenId} sceneKey={sceneKey}
                binding={selected.find((row) => row.sceneKey === sceneKey)}
                assets={options.assets ?? []} templates={options.templates ?? []}
                requirements={requirements?.filter((row) => row.sceneKeys?.includes(sceneKey)) ?? []}
                editing={Boolean(autoEdit || editingScene === sceneKey || edits?.changed.has(sceneKey))}
                highlighted={sceneKey === highlightScene} publishing={publishing} dirty={dirty}
                onUpdate={(assetId, templateId) => update(sceneKey, assetId, templateId)}
                onEdit={() => setEditingScene(sceneKey)}
                onViewPoints={onViewPoints && (() => onViewPoints(sceneKey))}
                onOpenCatalog={() => { catalogOpened.current = true; }}
              />)}
              {!visible.length && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                {unmappedOnly ? '全部场景均已映射' : '当前驾驶舱暂无场景'}
              </TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Stack>
  );
}
