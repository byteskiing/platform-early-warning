import type { KeyPointConfig, TagValueDto } from '@/contracts/data-source.contract';
import type { GasificationUnitId } from '@/contracts/scene-controller.contract';

export interface ZoneAssetMapping {
  assetId: number;
  assetCode: string;
  displayName: string;
  plantAnchorId?: string;
}

export interface EquipAssetMapping {
  assetId: number;
  assetCode: string;
  unitId: GasificationUnitId;
  name: string;
  media: string;
  tagIds: number[];
}

export const ZONE_TO_ASSET: Record<string, ZoneAssetMapping> = {
  'P1-铁路装卸': { assetId: 101, assetCode: 'CTO-P1-RAIL-UNLOAD', displayName: '铁路装卸区' },
  'P1-球罐区': { assetId: 102, assetCode: 'CTO-P1-SPHERE-TANK', displayName: '烯烃/液氨球罐区' },
  'P1-大甲醇罐区': { assetId: 103, assetCode: 'CTO-P1-MEOH-LARGE', displayName: '大甲醇罐区' },
  'P1-污水': { assetId: 104, assetCode: 'CTO-P1-WASTEWATER', displayName: '污水处理站' },
  'P2-PP': { assetId: 201, assetCode: 'CTO-P2-PP', displayName: '聚丙烯装置' },
  'P2-PE': { assetId: 202, assetCode: 'CTO-P2-PE', displayName: '聚乙烯装置' },
  'P2-MTO分离': { assetId: 203, assetCode: 'CTO-P2-MTO-SEP', displayName: 'MTO及烯烃分离', plantAnchorId: 'synthesis' },
  'P2-小甲醇罐区': { assetId: 204, assetCode: 'CTO-P2-MEOH-SMALL', displayName: '小甲醇罐区' },
  'P2-硫回收': { assetId: 205, assetCode: 'CTO-P2-SULFUR', displayName: '硫回收装置', plantAnchorId: 'sulfur' },
  'P3-卸煤站': { assetId: 300, assetCode: 'CTO-P3-COAL-UNLOAD', displayName: '卸煤站' },
  'P3-煤': { assetId: 301, assetCode: 'CTO-P3-COAL-STORAGE', displayName: '封闭煤仓' },
  'P3-气化装置': { assetId: 302, assetCode: 'CTO-P3-GASIFICATION', displayName: '气化装置', plantAnchorId: 'gasification' },
  'P3-净化T1': { assetId: 303, assetCode: 'CTO-P3-PURIFY-T1', displayName: '净化T1装置', plantAnchorId: 'purification' },
  'P3-净化T2': { assetId: 304, assetCode: 'CTO-P3-PURIFY-T2', displayName: '净化T2装置', plantAnchorId: 'purification' },
  'P3-甲醇合成': { assetId: 305, assetCode: 'CTO-P3-MEOH-SYN', displayName: '甲醇合成装置', plantAnchorId: 'synthesis' },
  'P3-精馏': { assetId: 306, assetCode: 'CTO-P3-DISTILLATION', displayName: '甲醇精馏区' },
  'P3-PSA': { assetId: 307, assetCode: 'CTO-P3-PSA', displayName: 'PSA变压吸附区' },
  'P3-火炬': { assetId: 308, assetCode: 'CTO-P3-FLARE', displayName: '火炬系统' },
  'P4-水池空冷': { assetId: 401, assetCode: 'CTO-P4-WATER-COOL', displayName: '循环水池及空冷岛' },
  'P4-锅炉': { assetId: 402, assetCode: 'CTO-P4-BOILER', displayName: '动力锅炉区' },
  'P4-空分': { assetId: 403, assetCode: 'CTO-P4-ASU', displayName: '空分装置', plantAnchorId: 'air' },
  'P4-CCR': { assetId: 404, assetCode: 'CTO-P4-CCR', displayName: '中央控制室' },
  'P4-化验': { assetId: 405, assetCode: 'CTO-P4-LAB', displayName: '分析化验室' },
  'P4-变电站': { assetId: 406, assetCode: 'CTO-P4-SUBSTATION', displayName: '总变电站' },
  'P4-消防': { assetId: 407, assetCode: 'CTO-P4-FIRE', displayName: '消防站' },
};

export const EQUIP_TO_ASSET: Record<string, EquipAssetMapping> = {
  R1201: {
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    unitId: 'gas',
    name: '水煤浆气化炉 R1201',
    media: '煤浆 / 氧气 / 粗合成气',
    tagIds: [1001, 1002, 1003, 1004, 1005, 1007],
  },
  T1301: {
    assetId: 3022,
    assetCode: 'CTO-P3-T1301',
    unitId: 'gas',
    name: '合成气洗涤塔 T1301',
    media: '粗合成气 / 灰水',
    tagIds: [1008, 1009],
  },
  X1301: {
    assetId: 3023,
    assetCode: 'CTO-P3-X1301',
    unitId: 'gas',
    name: '五级文丘里洗涤器 X1301',
    media: '激冷合成气 / 洗涤水',
    tagIds: [1010],
  },
  V1207A: {
    assetId: 3024,
    assetCode: 'CTO-P3-V1207A',
    unitId: 'gas',
    name: 'A列锁斗 V1207A',
    media: '黑水 / 炉渣',
    tagIds: [1004],
  },
  V1207B: {
    assetId: 3024,
    assetCode: 'CTO-P3-V1207B',
    unitId: 'gas',
    name: 'B列锁斗 V1207B',
    media: '黑水 / 炉渣',
    tagIds: [1004],
  },
  'V-01': {
    assetId: 3025,
    assetCode: 'CTO-P3-V01',
    unitId: 'slurry',
    name: '煤浆搅拌储槽 V-01',
    media: '水煤浆',
    tagIds: [1006],
  },
  V1303: {
    assetId: 3026,
    assetCode: 'CTO-P3-V1303',
    unitId: 'flash',
    name: '高压闪蒸罐 V1303',
    media: '黑水 / 闪蒸汽',
    tagIds: [2001],
  },
  V1305: {
    assetId: 3026,
    assetCode: 'CTO-P3-V1305',
    unitId: 'flash',
    name: '低压闪蒸罐 V1305',
    media: '低压黑水 / 蒸汽',
    tagIds: [2001],
  },
  V1403: {
    assetId: 3027,
    assetCode: 'CTO-P3-V1403',
    unitId: 'water',
    name: '灰水澄清浓缩槽 V1403',
    media: '灰水 / 絮凝沉降',
    tagIds: [2002],
  },
  V1309: {
    assetId: 3027,
    assetCode: 'CTO-P3-V1309',
    unitId: 'water',
    name: '灰水除氧缓冲槽 V1309',
    media: '灰水',
    tagIds: [2002],
  },
  V1210: {
    assetId: 3021,
    assetCode: 'CTO-P3-V1210',
    unitId: 'gas',
    name: '氧气缓冲罐 V1210',
    media: '工艺氧气',
    tagIds: [1001, 1003],
  },
  'M-01': {
    assetId: 3029,
    assetCode: 'CTO-P3-M01',
    unitId: 'coal',
    name: '湿式棒磨机 M-01',
    media: '原煤 / 工艺水',
    tagIds: [2004],
  },
  'R-02': {
    assetId: 3028,
    assetCode: 'CTO-P3-R02',
    unitId: 'shift',
    name: '耐硫变换炉 R-02',
    media: '变换合成气',
    tagIds: [2003],
  },
  'R-03': {
    assetId: 3028,
    assetCode: 'CTO-P3-R03',
    unitId: 'shift',
    name: '二级变换炉 R-03',
    media: '变换合成气',
    tagIds: [2003],
  },
};

export const KEY_POINTS: KeyPointConfig[] = [
  {
    tagId: 1001,
    pointKey: 'OXYGEN_COAL_RATIO',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.OxygenCoalRatio',
    label: '氧煤比',
    unit: 'Nm³/m³',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 411.8,
    lowLimit: 405.0,
    highLimit: 412.0,
  },
  {
    tagId: 1002,
    pointKey: 'GASIFIER_TEMP',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.FurnaceTemp',
    label: '气化炉温度',
    unit: '°C',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 1348.0,
    lowLimit: 1300.0,
    highLimit: 1380.0,
  },
  {
    tagId: 1003,
    pointKey: 'GASIFIER_PRESSURE',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.Pressure',
    label: '气化炉压力',
    unit: 'MPa(G)',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 7.5,
    lowLimit: 6.8,
    highLimit: 8.2,
  },
  {
    tagId: 1004,
    pointKey: 'QUENCH_LEVEL',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.QuenchLevel',
    label: '激冷室液位',
    unit: '%',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 62.4,
    lowLimit: 45.0,
    highLimit: 78.0,
  },
  {
    tagId: 1005,
    pointKey: 'BURNER_COOLING_FLOW',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.BurnerCoolingFlow',
    label: '烧嘴冷却水流量',
    unit: 'm³/h',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 23.0,
    lowLimit: 20.0,
    highLimit: 28.0,
  },
  {
    tagId: 1006,
    pointKey: 'SLURRY_CONC',
    address: 'ns=2;s=CTO.P3.Slurry.V01.SlurryConcentration',
    label: '煤浆浓度',
    unit: '%',
    equipCode: 'V-01',
    unitId: 'slurry',
    assetId: 3025,
    assetCode: 'CTO-P3-V01',
    serverId: 1,
    nominal: 59.2,
    lowLimit: 59.5,
    highLimit: 60.5,
  },
  {
    tagId: 1007,
    pointKey: 'CARBON_CONVERSION',
    address: 'ns=2;s=CTO.P3.Gasification.R1201.CarbonConversion',
    label: '碳转化率',
    unit: '%',
    equipCode: 'R1201',
    unitId: 'gas',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 98.3,
    lowLimit: 98.0,
    highLimit: 99.8,
  },
  {
    tagId: 1008,
    pointKey: 'SYNGAS_OUTPUT',
    address: 'ns=2;s=CTO.P3.Gasification.T1301.SyngasFlow',
    label: '有效气产量',
    unit: 'Nm³/h',
    equipCode: 'T1301',
    unitId: 'gas',
    assetId: 3022,
    assetCode: 'CTO-P3-T1301',
    serverId: 1,
    nominal: 159800,
    lowLimit: 140000,
    highLimit: 185000,
  },
  {
    tagId: 1009,
    pointKey: 'SCRUBBER_LEVEL',
    address: 'ns=2;s=CTO.P3.Gasification.T1301.Level',
    label: '洗气塔液位',
    unit: '%',
    equipCode: 'T1301',
    unitId: 'gas',
    assetId: 3022,
    assetCode: 'CTO-P3-T1301',
    serverId: 1,
    nominal: 54.0,
    lowLimit: 40.0,
    highLimit: 75.0,
  },
  {
    tagId: 1010,
    pointKey: 'VENTURI_DP',
    address: 'ns=2;s=CTO.P3.Gasification.X1301.DifferentialPressure',
    label: '文丘里压差',
    unit: 'kPa',
    equipCode: 'X1301',
    unitId: 'gas',
    assetId: 3023,
    assetCode: 'CTO-P3-X1301',
    serverId: 1,
    nominal: 42.5,
    lowLimit: 32.0,
    highLimit: 55.0,
  },
  {
    tagId: 2001,
    pointKey: 'FLASH_HP_PRESSURE',
    address: 'DA://CTO/P3/Flash/V1303.HP_Pressure',
    label: '高压闪蒸压力',
    unit: 'MPa',
    equipCode: 'V1303',
    unitId: 'flash',
    assetId: 3026,
    assetCode: 'CTO-P3-V1303',
    serverId: 2,
    nominal: 3.8,
    lowLimit: 3.2,
    highLimit: 4.5,
  },
  {
    tagId: 2002,
    pointKey: 'CLARIFIER_TURBIDITY',
    address: 'DA://CTO/P3/Water/V1403.ClarifierTurbidity',
    label: '澄清槽浊度',
    unit: 'mg/L',
    equipCode: 'V1403',
    unitId: 'water',
    assetId: 3027,
    assetCode: 'CTO-P3-V1403',
    serverId: 2,
    nominal: 18.5,
    lowLimit: 5.0,
    highLimit: 35.0,
  },
  {
    tagId: 2003,
    pointKey: 'SHIFT_BED_TEMP',
    address: 'DA://CTO/P3/Shift/R02.BedTemp',
    label: '变换炉床层温度',
    unit: '°C',
    equipCode: 'R-02',
    unitId: 'shift',
    assetId: 3028,
    assetCode: 'CTO-P3-R02',
    serverId: 2,
    nominal: 318.0,
    lowLimit: 280.0,
    highLimit: 360.0,
  },
  {
    tagId: 2004,
    pointKey: 'MILL_LOAD_CURRENT',
    address: 'DA://CTO/P3/Coal/M01.LoadCurrent',
    label: '球磨机电流',
    unit: 'A',
    equipCode: 'M-01',
    unitId: 'coal',
    assetId: 3029,
    assetCode: 'CTO-P3-M01',
    serverId: 2,
    nominal: 284.0,
    lowLimit: 220.0,
    highLimit: 330.0,
  },
  {
    tagId: 3001,
    pointKey: 'FACTORY_TOTAL_LOAD',
    address: 'DA://CTO/Factory.TotalLoadPct',
    label: '全厂综合负荷',
    unit: '%',
    equipCode: 'FACTORY',
    unitId: 'gas',
    assetId: 300,
    assetCode: 'CTO-FACTORY',
    serverId: 2,
    nominal: 78.6,
    lowLimit: 60.0,
    highLimit: 100.0,
  },
  {
    tagId: 3002,
    pointKey: 'FACTORY_HEALTH_INDEX',
    address: 'DA://CTO/Factory.HealthIndex',
    label: '全厂健康指数',
    unit: '%',
    equipCode: 'FACTORY',
    unitId: 'gas',
    assetId: 300,
    assetCode: 'CTO-FACTORY',
    serverId: 2,
    nominal: 87.0,
    lowLimit: 70.0,
    highLimit: 100.0,
  },
];

export const keyPointsByTagId = new Map<number, KeyPointConfig>(
  KEY_POINTS.map((point) => [point.tagId, point]),
);

export function resolveTagServerId(tag: Pick<TagValueDto, 'tagId' | 'source'>): number {
  return tag.source?.serverId ?? keyPointsByTagId.get(tag.tagId)?.serverId ?? 0;
}

export interface PointsOverrideConfig {
  zones?: Record<string, ZoneAssetMapping>;
  equipment?: Record<string, EquipAssetMapping>;
  keyPoints?: Array<Partial<KeyPointConfig> & { tagId: number }>;
}

export interface ResolvedPointsConfig {
  zones: Record<string, ZoneAssetMapping>;
  equipment: Record<string, EquipAssetMapping>;
  keyPoints: KeyPointConfig[];
}

export function resolvePointsConfig(
  overrideJson?: string | PointsOverrideConfig | null,
): ResolvedPointsConfig {
  let parsed: PointsOverrideConfig | null = null;

  if (typeof overrideJson === 'string' && overrideJson.trim().length > 0) {
    try {
      parsed = JSON.parse(overrideJson) as PointsOverrideConfig;
    } catch {
      parsed = null;
    }
  } else if (overrideJson && typeof overrideJson === 'object') {
    parsed = overrideJson;
  } else if (typeof window !== 'undefined') {
    const winOverride = (window as Window & { __EW_POINTS_OVERRIDE__?: PointsOverrideConfig })
      .__EW_POINTS_OVERRIDE__;
    if (winOverride && typeof winOverride === 'object') {
      parsed = winOverride;
    } else {
      try {
        const stored = window.localStorage?.getItem('ew:points-override');
        if (stored) {
          parsed = JSON.parse(stored) as PointsOverrideConfig;
        }
      } catch {
        parsed = null;
      }
    }
  }

  const zones: Record<string, ZoneAssetMapping> = {
    ...ZONE_TO_ASSET,
    ...(parsed?.zones ?? {}),
  };

  const equipment: Record<string, EquipAssetMapping> = {
    ...EQUIP_TO_ASSET,
    ...(parsed?.equipment ?? {}),
  };

  const keyPointOverrides = new Map(
    (parsed?.keyPoints ?? []).map((item) => [item.tagId, item]),
  );

  const keyPoints = KEY_POINTS.map((point) => {
    const override = keyPointOverrides.get(point.tagId);
    return override ? { ...point, ...override } : point;
  });

  return { zones, equipment, keyPoints };
}
