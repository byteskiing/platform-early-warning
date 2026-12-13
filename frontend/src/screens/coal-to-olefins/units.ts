import type { GasificationUnitId } from '../../contracts/scene-controller.contract';

export const FACTORY_PLANTS = [
  { id: 'air', name: '空分装置' },
  { id: 'synthesis', name: '合成装置' },
  { id: 'gasification', name: '气化装置' },
  { id: 'sulfur', name: '硫回收装置' },
  { id: 'purification', name: '净化装置' },
] as const;

export interface UnitMetaItem {
  id: GasificationUnitId;
  name: string;
  description: string;
}

export const GASIFICATION_UNITS: UnitMetaItem[] = [
  {
    id: 'coal',
    name: '磨煤',
    description: '负责原煤破碎、磨制与粉煤输送，保障后续制浆系统的连续稳定供料。',
  },
  {
    id: 'slurry',
    name: '制浆',
    description: '负责煤浆配制、浓度调节与储存输送，是气化炉进料质量的关键环节。',
  },
  {
    id: 'gas',
    name: '气化',
    description: '负责气化炉本体、激冷与排渣系统的温度、压力和进口监测与预警，是气化装置的核心单元。',
  },
  {
    id: 'flash',
    name: '闪蒸',
    description: '负责高温黑水闪蒸降压与热量回收，维持系统水平衡与能耗稳定。',
  },
  {
    id: 'water',
    name: '灰水',
    description: '负责灰水收集、沉降与循环利用，保障系统水质及排放合规。',
  },
  {
    id: 'shift',
    name: '变换',
    description: '负责合成气一氧化碳变换反应与温度控制，调节氢碳比满足下游需求。',
  },
];
