import type { Ref } from 'react';
import type { ITwinSceneController, TwinFocusLevel } from './scene-controller.contract';

// The standalone build must work outside the platform workspace.
export type TwinSceneApi = Pick<ITwinSceneController, 'resetView' | 'focusCameraPreset' | 'setLayerVisibility'>;

export interface TwinSceneInputs {
  level?: TwinFocusLevel;
  plantId?: string;
  unitId?: string;
  equipmentId?: string;
  hazardEquipmentIds?: string[];
  hazardCounts?: Record<string, number>;
}

export type TwinSceneEvent =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'plantSelected'; plantId: string }
  | { type: 'unitSelected'; unitId: string }
  | { type: 'equipmentPicked'; equipmentId: string; unitId: string };

export interface TwinSceneProps {
  active: boolean;
  inputs: TwinSceneInputs;
  onEvent?: (event: TwinSceneEvent) => void;
  ref?: Ref<TwinSceneApi>;
}
