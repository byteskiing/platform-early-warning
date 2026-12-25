import { useImperativeHandle, useRef, useState } from 'react';
import type { ProjectedMarkerCoord } from '../../../contracts/scene-controller.contract';
import type { TwinSceneEvent, TwinSceneProps } from '../../../contracts/twin-embed.contract';
import { EQUIPMENT_PRESENTATION } from '../points';
import { FACTORY_PLANTS, GASIFICATION_UNITS } from '../units';
import { isMarkerInBounds } from './markerProjection';
import { useTwinViewport } from './useTwinViewport';
import '../styles/twin-scene.css';

function position(node: HTMLElement, coord?: ProjectedMarkerCoord) {
  if (!isMarkerInBounds(coord)) {
    node.hidden = true;
    return;
  }
  node.hidden = false;
  node.style.setProperty('--ew-anchor-x', `${coord.xRatio * 100}%`);
  node.style.setProperty('--ew-anchor-y', `${coord.yRatio * 100}%`);
}

/** Controlled scene. Only host inputs can change navigation. All marker projection stays local. */
export default function TwinScene({ active, inputs, onEvent, ref }: TwinSceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const projected = useRef<ProjectedMarkerCoord[]>([]);
  const [failure, setFailure] = useState('');
  const [showHazards, setShowHazards] = useState(true);
  const [showEquipment, setShowEquipment] = useState(true);
  const { level = 'factory', plantId, unitId, equipmentId, hazardEquipmentIds, hazardCounts } = inputs;
  const unit = GASIFICATION_UNITS.find((item) => item.id === unitId);
  const inputError = level !== 'factory' && plantId && plantId !== 'gasification'
    ? '三维场景中未找到所选装置'
    : level === 'unit' && !unit ? '请选择有效的单元' : '';
  const enabled = active && !inputError && !failure;
  const equipmentCounts = new Map<string, number>();
  if (showHazards) {
    for (const [id, count] of Object.entries(hazardCounts ?? {})) {
      if (Number.isFinite(count) && count > 0) equipmentCounts.set(id, Math.floor(count));
    }
    for (const id of hazardEquipmentIds ?? []) {
      if (!equipmentCounts.has(id)) equipmentCounts.set(id, 1);
    }
  }
  const warnings = new Set(equipmentCounts.keys());
  const viewport = useTwinViewport(host, {
    active: enabled,
    level,
    unitId: level === 'unit' ? unit?.id : undefined,
    // Embedded host supplies hazard equipment ids; the cockpit binds plant + gas unit instead.
    hazardActive: warnings.has('R1201'),
    projectEquipment: true,
    onMarkersProjected(coords) {
      projected.current = coords;
      for (const coord of coords) {
        const node = buttons.current.get(coord.id);
        if (node) position(node, coord);
      }
    },
    onReady: () => onEvent?.({ type: 'ready' }),
    onRenderError() {
      const message = '无法显示三维场景，请检查 WebGL 支持并重新加载';
      setFailure(message);
      onEvent?.({ type: 'error', message });
    },
    onSelectPlant(id) {
      if (id === 'gasification') onEvent?.({ type: 'plantSelected', plantId: id });
    },
    onSelectUnit: (id) => onEvent?.({ type: 'unitSelected', unitId: id }),
    onPickEquipment: (event) => onEvent?.({
      type: 'equipmentPicked', equipmentId: event.equipCode, unitId: event.unitId,
    }),
  });

  useImperativeHandle(ref, () => ({
    resetView() { viewport.current?.controller?.resetView(); },
    focusCameraPreset(preset) {
      // Named presets refer to the gasification unit. Commands cannot change the host's unit.
      if (level === 'unit' && unit?.id === 'gas') viewport.current?.controller?.focusCameraPreset(preset);
      else if (preset === 'overview') viewport.current?.controller?.resetView();
    },
    setLayerVisibility(layer, visible) {
      const controller = viewport.current?.controller;
      if (!controller) return;
      controller.setLayerVisibility(layer, visible);
      if (layer === 'hazard') setShowHazards(visible);
      if (layer === 'equipment') setShowEquipment(visible);
    },
  }), [level, unit]);

  const marker = (id: string, label: string, intent: TwinSceneEvent | null, hazardCount: number) => {
    const warning = hazardCount > 0;
    return (
      <button
        type="button"
        key={id}
        ref={(node) => {
          if (node) {
            buttons.current.set(id, node);
            position(node, projected.current.find((coord) => coord.id === id));
          } else buttons.current.delete(id);
        }}
        className="ew-twin-marker"
        disabled={!intent}
        aria-label={warning ? `${label}，有 ${hazardCount} 条隐患` : label}
        data-hazard={warning}
        data-hazard-count={warning ? hazardCount : undefined}
        data-selected={equipmentId === id}
        onPointerEnter={() => intent && viewport.current?.controller?.setHoveredTarget(id === 'plant-gasification' ? 'gasification' : id)}
        onPointerLeave={() => viewport.current?.controller?.setHoveredTarget(null)}
        onClick={() => intent && onEvent?.(intent)}
      >{label}</button>
    );
  };

  const unitCounts = new Map<string, number>();
  let plantCount = 0;
  for (const [id, count] of equipmentCounts) {
    const unitKey = EQUIPMENT_PRESENTATION[id]?.unitId;
    if (!unitKey) continue;
    unitCounts.set(unitKey, (unitCounts.get(unitKey) ?? 0) + count);
    plantCount += count;
  }
  return (
    <div className="ew-twin-scene" inert={!enabled} aria-label="煤制烯烃三维场景">
      <div className="ew-twin-renderer" ref={host} />
      {(inputError || failure) ? <div role="alert">{inputError || failure}</div> : (
        level === 'factory' ? FACTORY_PLANTS.map(({ id, name }) =>
          marker(`plant-${id}`, name, id === 'gasification' ? { type: 'plantSelected', plantId: id } : null,
            id === 'gasification' ? plantCount : 0))
        : level === 'plant' ? GASIFICATION_UNITS.map(({ id, name }) =>
          marker(id, name, { type: 'unitSelected', unitId: id }, unitCounts.get(id) ?? 0))
        : showEquipment && Object.entries(EQUIPMENT_PRESENTATION)
          .filter(([id, item]) => item.unitId === unit?.id && (id === equipmentId || warnings.has(id)))
          .map(([id, item]) => marker(id, id, {
            type: 'equipmentPicked', equipmentId: id, unitId: item.unitId,
          }, equipmentCounts.get(id) ?? 0))
      )}
    </div>
  );
}
