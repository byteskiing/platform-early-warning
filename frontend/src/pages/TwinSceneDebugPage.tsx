import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box, Button, Divider, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import type { TwinSceneApi, TwinSceneEvent, TwinSceneInputs } from '../contracts/twin-embed.contract';
import TwinScene from '../screens/coal-to-olefins/components/TwinScene';
import { EQUIPMENT_PRESENTATION } from '../screens/coal-to-olefins/points';
import { GASIFICATION_UNITS } from '../screens/coal-to-olefins/units';

/** Standalone-only host. Uses the same controlled component as the federation entry. */
export default function TwinSceneDebugPage() {
  const [query, navigate] = useSearchParams();
  const [active, setActive] = useState(true);
  const [compact, setCompact] = useState(false);
  const [warning, setWarning] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [events, setEvents] = useState<TwinSceneEvent[]>([]);
  const api = useRef<TwinSceneApi>(null);
  const unit = GASIFICATION_UNITS.find((item) => item.id === query.get('unit'));
  const level = unit ? 'unit' : query.get('level') === 'plant' ? 'plant' : 'factory';
  const equipment = Object.entries(EQUIPMENT_PRESENTATION).filter(([, item]) => item.unitId === unit?.id);
  const selected = query.get('equipment');
  const equipmentId = equipment.find(([id]) => id === selected)?.[0];
  const inputs: TwinSceneInputs = {
    level, plantId: level === 'factory' ? undefined : 'gasification', unitId: unit?.id, equipmentId,
    hazardEquipmentIds: warning ? [equipmentId ?? equipment[0]?.[0] ?? 'V1303'] : [],
  };
  const focus = (target: string) => navigate(
    target === 'factory' ? {} : target === 'plant' ? { level: 'plant' } : { unit: target },
  );
  const receive = (event: TwinSceneEvent) => {
    setEvents((items) => [event, ...items].slice(0, 12));
    if (event.type === 'plantSelected') focus('plant');
    if (event.type === 'unitSelected') focus(event.unitId);
    if (event.type === 'equipmentPicked') navigate({ unit: event.unitId, equipment: event.equipmentId });
  };
  return (
    <Stack component="main" direction={{ xs: 'column', md: 'row' }} sx={{ height: 1, overflow: 'auto' }}>
      <Box sx={{
        flex: '1 1 auto', minHeight: 320, minWidth: 0, display: 'grid', placeItems: 'center',
        background: 'radial-gradient(ellipse at center, #284158, #0a1726 82%)',
      }}>
        <Box sx={{ width: compact ? '65%' : 1, height: compact ? '65%' : 1, minWidth: 0, minHeight: 0 }}>
          <TwinScene key={generation} ref={api} inputs={inputs} active={active} onEvent={receive} />
        </Box>
      </Box>
      <Stack spacing={2} sx={{ width: { md: 310 }, flexShrink: 0, p: 2, bgcolor: 'background.paper', overflow: { md: 'auto' } }}>
        <Typography component="h1" variant="h6">三维场景调试</Typography>
        <TextField select label="视图" size="small" value={unit?.id ?? level} onChange={(event) => focus(event.target.value)}>
          <MenuItem value="factory">全厂总览</MenuItem>
          <MenuItem value="plant">气化装置</MenuItem>
          {GASIFICATION_UNITS.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}单元</MenuItem>)}
        </TextField>
        {unit && (
          <TextField select label="设备" size="small" value={equipmentId ?? ''} onChange={(event) => {
            if (event.target.value) navigate({ unit: unit.id, equipment: event.target.value });
            else focus(unit.id);
          }}>
            <MenuItem value="">清除选择</MenuItem>
            {equipment.map(([id, item]) => <MenuItem key={id} value={id}>{item.name}</MenuItem>)}
          </TextField>
        )}
        <FormControlLabel control={<Switch checked={warning} onChange={(_, next) => setWarning(next)} />} label="模拟隐患" />
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setActive(!active)}>{active ? '暂停' : '继续'}</Button>
          <Button onClick={() => setCompact(!compact)}>{compact ? '展开' : '缩小'}</Button>
          <Button onClick={() => api.current?.resetView()} disabled={!active}>复位</Button>
          <Button onClick={() => setGeneration((id) => id + 1)}>重载</Button>
        </Stack>
        <Divider />
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="subtitle1">场景事件</Typography>
          <Button size="small" onClick={() => setEvents([])}>清空</Button>
        </Stack>
        <Stack role="log" spacing={1}>
          {events.map((event, index) => (
            <Typography key={index} component="code" variant="body2" sx={{ overflowWrap: 'anywhere', color: 'text.secondary' }}>
              {JSON.stringify(event)}
            </Typography>
          ))}
        </Stack>
      </Stack>
    </Stack>
  );
}
