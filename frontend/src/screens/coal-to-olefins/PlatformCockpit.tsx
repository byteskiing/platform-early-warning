import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Button, Stack, Typography } from '@mui/material';
import { EarlyWarningBrand } from '../../components/EarlyWarningBrand';
import { compositeDataProvider } from '../../providers/compositeDataProvider';
import type { RuntimeConfiguration, RuntimePoint } from '../../providers/generated/early-warning-api-client';
import { platformScreens, screenRequestError } from '../../providers/platformScreens';
import { useEarlyWarningStore } from '../../stores/earlyWarningStore';
import { CenterTwinStage } from './components/CenterTwinStage';
import { TrendChart } from './components/CockpitCharts';
import { KEY_POINTS } from './points';
import './styles/cockpit.css';

type BoundPoint = RuntimePoint & { pointKey: string; tagId: number };
const pointLabels = new Map(KEY_POINTS.map((point) => [point.pointKey, point.label]));
const hazardLabels: Record<string, string> = { active: '触发中', inactive: '未触发', disabled: '已停用' };
const updateSceneStats = () => undefined;

export default function PlatformCockpit({ screenId, runtime, onBack }: {
  screenId: string;
  runtime: RuntimeConfiguration;
  onBack: () => void;
}) {
  const focusLevel = useEarlyWarningStore((state) => state.focusLevel);
  const selectedUnit = useEarlyWarningStore((state) => state.selectedUnit);
  const viewMode = useEarlyWarningStore((state) => state.viewMode);
  const transportStatus = useEarlyWarningStore((state) => state.transportStatus);
  const setFocusLevel = useEarlyWarningStore((state) => state.setFocusLevel);
  const setSelectedUnit = useEarlyWarningStore((state) => state.setSelectedUnit);
  const setViewMode = useEarlyWarningStore((state) => state.setViewMode);
  const [selectedPointKey, setSelectedPointKey] = useState<string>();
  const [equipment, setEquipment] = useState<string | null>(null);

  const points = useMemo(() => (runtime.points ?? []).filter((point): point is BoundPoint =>
    Boolean(point.pointKey && point.tagId && point.tagId > 0)), [runtime.points]);
  const visiblePoints = equipment ? points.filter((point) => point.sceneKey === equipment) : points;
  const point = visiblePoints.find((item) => item.pointKey === selectedPointKey) ?? visiblePoints[0];
  const version = runtime.screen?.activeVersion ?? undefined;

  useEffect(() => {
    if (points.length === 0) return;
    useEarlyWarningStore.setState({ tagsById: {}, serverStatesById: {}, transportStatus: 'disconnected' });
    let stop: (() => Promise<void>) | undefined;
    let active = true;

    void compositeDataProvider.startOpcStream([], [...new Set(points.map((item) => item.tagId))])
      .then((dispose) => {
        if (active) stop = dispose;
        else void dispose();
      })
      .catch(() => {
        if (active) useEarlyWarningStore.getState().setTransportStatus('disconnected');
      });

    return () => {
      active = false;
      void stop?.();
    };
  }, [points]);

  const hazards = useQuery({
    queryKey: ['early-warning-hazards', screenId, version],
    queryFn: ({ signal }) => platformScreens().hazards(screenId, version, undefined, signal),
    enabled: version !== undefined,
    refetchInterval: 30_000,
    gcTime: 0,
    retry: false,
  });
  const history = useQuery({
    queryKey: ['early-warning-history', screenId, version, point?.pointKey],
    queryFn: ({ signal }) => {
      const to = new Date();
      return platformScreens().history(screenId, {
        pointKey: point!.pointKey,
        version,
        from: new Date(to.getTime() - 60 * 60 * 1000).toISOString(),
        to: to.toISOString(),
        sourcePreference: 'LivePreferred',
      }, signal);
    },
    enabled: version !== undefined && Boolean(point),
    gcTime: 0,
    retry: false,
  });
  const samples = history.data?.data?.series?.find((series) => series.tagId === point?.tagId)?.points ?? [];
  const values = samples.flatMap((sample) => typeof sample.value === 'number' && Number.isFinite(sample.value)
    && (sample.isGood ?? (sample.statusCode !== undefined && (sample.statusCode & 0xc000) === 0)) ? [sample.value] : []);

  return (
    <div className="ew-cockpit-root">
      <main className="app-shell">
        <header className="topbar">
          <EarlyWarningBrand />
          <Typography component="h1" variant="subtitle1" noWrap>{runtime.screen?.name}</Typography>
          <div className="top-actions">
            <span>现场数据</span>
            <Button onClick={onBack}>返回驾驶舱列表</Button>
          </div>
        </header>
        <div className="workspace">
          <aside className="left-panel panel">
            <Stack spacing={1} sx={{ p: 1.5 }}>
              <Typography component="h2" variant="subtitle1">实时点位</Typography>
              {points.length > 0 && (
                <Typography variant="caption" role="status">
                  {transportStatus === 'connected' ? '已连接' : transportStatus === 'reconnecting' ? '重连中' : '连接未就绪'}
                </Typography>
              )}
              {equipment && <Button onClick={() => setEquipment(null)}>查看全部点位</Button>}
              {(runtime.issues?.length ?? 0) > 0 && <Typography variant="body2">部分点位不可用</Typography>}
              {visiblePoints.length === 0 && (
                <Typography variant="body2">{version === undefined ? '尚无生效配置' : '暂无可读点位'}</Typography>
              )}
              {visiblePoints.map((entry) => (
                <PointRow
                  key={entry.pointKey}
                  point={entry}
                  selected={entry.pointKey === point?.pointKey}
                  onSelect={() => setSelectedPointKey(entry.pointKey)}
                />
              ))}
            </Stack>
          </aside>

          <CenterTwinStage
            focusLevel={focusLevel}
            viewMode={viewMode}
            selectedUnit={selectedUnit}
            selectedEquipCode={equipment}
            alertActive={false}
            onChangeLevel={setFocusLevel}
            onChangeViewMode={setViewMode}
            onSelectPlant={() => { setEquipment(null); setFocusLevel('plant'); }}
            onSelectUnit={(unit) => { setEquipment(null); setSelectedUnit(unit); setFocusLevel('unit'); }}
            onPickEquipment={(code, unit) => { setEquipment(code); setSelectedUnit(unit); }}
            onCloseEquipment={() => setEquipment(null)}
            onStatsChange={updateSceneStats}
          />

          <aside className="right-panel panel">
            <Stack spacing={1.5} sx={{ p: 1.5 }}>
              <Typography component="h2" variant="subtitle1">隐患状态</Typography>
              {hazards.isError ? (
                <Typography variant="body2">{screenRequestError(hazards.error, '无法读取隐患状态')}</Typography>
              ) : (
                <>
                  {(hazards.data?.issues?.length ?? 0) > 0 && <Typography variant="body2">部分隐患状态不可用</Typography>}
                  {hazards.data?.items?.map((item) => (
                    <Stack key={`${item.sceneKey}-${item.id}`} direction="row" justifyContent="space-between" gap={1}>
                      <Typography variant="body2">{item.name}</Typography>
                      <Typography variant="body2" color={item.status === 'active' ? 'error' : 'text.secondary'}>
                        {hazardLabels[item.status ?? ''] ?? '状态未知'}
                      </Typography>
                    </Stack>
                  ))}
                  {!hazards.data?.items?.length && (
                    <Typography variant="body2">{hazards.isFetching ? '正在读取隐患状态…' : '暂无可用隐患状态'}</Typography>
                  )}
                </>
              )}
              <Typography component="h2" variant="subtitle1">{point ? `${pointLabels.get(point.pointKey) ?? point.pointKey} · 近 1 小时` : '历史趋势'}</Typography>
              {history.isError ? (
                <Typography variant="body2">{screenRequestError(history.error, '无法读取历史趋势')}</Typography>
              ) : values.length >= 2 ? (
                <Box className="ew-panel">
                  <TrendChart data={values} grid className="text-brand" />
                  <Typography variant="caption">{values.length} 个有效采样点</Typography>
                </Box>
              ) : (
                <Typography variant="body2">{history.isFetching ? '正在读取历史趋势…' : '暂无足够的有效历史数据'}</Typography>
              )}
            </Stack>
          </aside>
        </div>
      </main>
    </div>
  );
}

function PointRow({ point, selected, onSelect }: { point: BoundPoint; selected: boolean; onSelect: () => void }) {
  const tag = useEarlyWarningStore((state) => state.tagsById[point.tagId]);
  // A server disconnect can change the quality of this point before its next value.
  const serverId = tag?.source?.serverId ?? point.serverId ?? 0;
  useEarlyWarningStore((state) => state.serverStatesById[serverId]);
  const connected = useEarlyWarningStore((state) => state.transportStatus === 'connected');
  const { isHealthy, reason } = useEarlyWarningStore.getState().resolveTagHealth(point.tagId, serverId);
  const label = pointLabels.get(point.pointKey) ?? point.pointKey;
  return (
    <Button variant={selected ? 'outlined' : 'text'} onClick={onSelect} aria-pressed={selected} sx={{ justifyContent: 'space-between' }}>
      <span>{label}</span>
      <span title={reason}>{connected && isHealthy && tag?.value != null ? `${tag.value} ${point.unit ?? ''}` : '—'}</span>
    </Button>
  );
}
