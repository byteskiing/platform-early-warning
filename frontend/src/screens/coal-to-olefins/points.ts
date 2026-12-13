import type { GasificationUnitId } from '../../contracts/scene-controller.contract';

export interface EquipmentPresentation {
  unitId: GasificationUnitId;
  name: string;
  media: string;
}

export function sceneDisplayName(sceneKey: string): string {
  if (sceneKey === 'factory') return '全厂';
  if (sceneKey === 'gasification') return '气化装置';
  return EQUIPMENT_PRESENTATION[sceneKey]?.name ?? sceneKey;
}

export const EQUIPMENT_PRESENTATION: Record<string, EquipmentPresentation> = {
  R1201: {
    unitId: 'gas',
    name: '水煤浆气化炉 R1201',
    media: '煤浆 / 氧气 / 粗合成气',
  },
  T1301: {
    unitId: 'gas',
    name: '合成气洗涤塔 T1301',
    media: '粗合成气 / 灰水',
  },
  X1301: {
    unitId: 'gas',
    name: '五级文丘里洗涤器 X1301',
    media: '激冷合成气 / 洗涤水',
  },
  V1207A: {
    unitId: 'gas',
    name: 'A列锁斗 V1207A',
    media: '黑水 / 炉渣',
  },
  V1207B: {
    unitId: 'gas',
    name: 'B列锁斗 V1207B',
    media: '黑水 / 炉渣',
  },
  'V-01': {
    unitId: 'slurry',
    name: '煤浆搅拌储槽 V-01',
    media: '水煤浆',
  },
  V1303: {
    unitId: 'flash',
    name: '高压闪蒸罐 V1303',
    media: '黑水 / 闪蒸汽',
  },
  V1305: {
    unitId: 'flash',
    name: '低压闪蒸罐 V1305',
    media: '低压黑水 / 蒸汽',
  },
  V1403: {
    unitId: 'water',
    name: '灰水澄清浓缩槽 V1403',
    media: '灰水 / 絮凝沉降',
  },
  V1309: {
    unitId: 'water',
    name: '灰水除氧缓冲槽 V1309',
    media: '灰水',
  },
  V1210: {
    unitId: 'gas',
    name: '氧气缓冲罐 V1210',
    media: '工艺氧气',
  },
  'M-01': {
    unitId: 'coal',
    name: '湿式棒磨机 M-01',
    media: '原煤 / 工艺水',
  },
  'R-02': {
    unitId: 'shift',
    name: '耐硫变换炉 R-02',
    media: '变换合成气',
  },
  'R-03': {
    unitId: 'shift',
    name: '二级变换炉 R-03',
    media: '变换合成气',
  },
};
