export type TwinFocusLevel = 'factory' | 'plant' | 'unit';
export type TwinViewMode = '3d' | '2d';
export type GasificationUnitId = 'coal' | 'slurry' | 'gas' | 'flash' | 'water' | 'shift';
export type EquipmentInspectionMode = 'exterior' | 'translucent' | 'cutaway' | 'interior';

export interface ProjectedMarkerCoord {
  id: string;        // 'plant-gasification', 'gas', 'coal', etc.
  xRatio: number;    // 0..1 viewport normalized X
  yRatio: number;    // 0..1 viewport normalized Y
  visible: boolean;
}

export interface PickedEquipmentEvent {
  equipCode: string; // e.g. 'R1201', 'T1301', 'X1301', 'V1207A', 'V1303', 'V1403', 'M-01', 'V-01'
  meshName: string;
  unitId: GasificationUnitId;
  screenX: number;
  screenY: number;
}

export interface SceneTelemetryStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  fps: number;
  paused: boolean;
  disposed: boolean;
}

export interface SceneLayerVisibility {
  equipment: boolean;
  pipeline: boolean;
  steel: boolean;
  pads: boolean;
  flow: boolean;
  hazard: boolean;
}

export interface TwinSceneCallbacks {
  projectEquipment?: boolean;
  onRenderError?: (error: unknown) => void;
  onMarkersProjected?: (coords: ProjectedMarkerCoord[]) => void;
  onPickEquipment?: (event: PickedEquipmentEvent) => void;
  onSelectPlant?: (plantId: string) => void;
  onSelectUnit?: (unitId: GasificationUnitId) => void;
  onHoverTarget?: (targetId: string | null) => void;
  onStatsUpdate?: (stats: SceneTelemetryStats) => void;
}

export interface ITwinSceneController {
  mount(container: HTMLElement): void;
  setFocus(level: TwinFocusLevel, unitId?: GasificationUnitId): void;
  setHoveredTarget(targetId: string | null): void;
  setHazardActive(active: boolean): void;
  setPaused(paused: boolean): void;
  setLayerVisibility(layer: keyof SceneLayerVisibility, visible: boolean): void;
  setEquipmentInspection(equipCode: 'R1201' | 'T1301' | 'X1301', mode: EquipmentInspectionMode, clipZ?: number): void;
  focusCameraPreset(preset: 'overview' | 'gasifier' | 'scrubber' | 'lockpot' | 'rack' | 'burner' | 'chillerInterior' | 'scrubberInterior' | 'venturi'): void;
  resetView(): void;
  resize(): void;
  getStats(): SceneTelemetryStats;
  dispose(): void;
}

/** Canonical factory exported by scene/TwinSceneController.ts (M2 <-> M3 boundary) */
export type CreateTwinSceneController = (callbacks: TwinSceneCallbacks) => ITwinSceneController;
