export const GATEWAY_INSTANCE_ID = '7b4b7a12-4c28-4d62-9b1f-3a8e6c120001';

export const SEED_SERVERS = [
  {
    serverId: 1,
    serverName: 'CTO-Gasifier-OPCUA-01',
    isConnected: true,
    errorMessage: null,
  },
  {
    serverId: 2,
    serverName: 'CTO-Utilities-OPCDA-02',
    isConnected: true,
    errorMessage: null,
  },
];

export const SEED_KEY_POINTS = [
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
    jitter: 0.15,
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
    jitter: 1.8,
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
    jitter: 0.04,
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
    jitter: 0.4,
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
    jitter: 0.15,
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
    jitter: 0.08,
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
    jitter: 0.06,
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
    jitter: 320,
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
    jitter: 0.3,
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
    jitter: 0.25,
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
    jitter: 0.03,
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
    jitter: 0.25,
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
    jitter: 0.8,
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
    jitter: 1.4,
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
    jitter: 0.2,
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
    jitter: 0.15,
  },
];

export const ACTIVE_OXYGEN_WARNING = {
  id: 'warn-iw-20250618-003',
  code: 'IW-20250618-003',
  severity: 'P1',
  title: '氧煤比偏高',
  status: 'active',
  unitId: 'gas',
  unitName: '气化单元',
  equipCode: 'R1201',
  time: '14:28:36',
  durationSec: 212,
  summary: '煤浆浓度降至 59.2%，氧气阀位未同步回调，氧煤比升至 422.0 Nm³/m³（高限 412.0）。',
  riskStatement: '气化炉氧化气氛过强，炉温超限，耐火材料损伤风险增加',
  causes: ['氧气流量偏高', '煤浆浓度由 60.0% 降至 59.2%'],
  consequences: [
    { text: '严重时引发联锁停车', severity: '严重', likelihood: '低' },
    { text: '烧嘴头部过热损坏', severity: '严重', likelihood: '中' },
    { text: '耐火砖侵蚀加快，缩短检修周期', severity: '较重', likelihood: '高' },
    { text: '灰渣流动性异常，可能局部结渣', severity: '较重', likelihood: '中' },
    { text: '气化炉炉膛温度升高', severity: '一般', likelihood: '高' },
    { text: 'CO有效气下降，CO₂升高', severity: '一般', likelihood: '高' },
    { text: '气化炉压差波动增加', severity: '一般', likelihood: '中' },
  ],
  actions: [
    '核查氧气流量、煤浆流量及煤浆浓度数据',
    '校验氧气流量计和煤浆流量计',
    '检查氧气调节阀开度与反馈是否一致',
    '检查煤浆泵运行状态及出口压力，调整至设计值',
    '将氧煤比逐步调至设计值',
    '重点监视炉温、烧嘴壁温和合成气成分',
    '若炉温持续高于设计上限，应按操作规程降负荷运行',
  ],
};

export const HISTORICAL_WARNINGS = [
  {
    id: 'history-1',
    code: 'IW-20250618-002',
    severity: 'P2',
    title: '洗气塔塔板堵塞',
    status: 'recovered',
    unitId: 'gas',
    unitName: '气化单元',
    equipCode: 'R1201',
    time: '09:15',
    durationSec: 420,
    summary: '洗气塔塔板局部堵塞导致压差上升，清理后已恢复。',
    riskStatement: '洗气效果下降与塔压差升高风险',
    causes: ['灰水固含量偏高'],
    consequences: [{ text: '洗气塔压差波动', severity: '一般', likelihood: '中' }],
    actions: ['加强灰水排放并核查塔板压差'],
  },
  {
    id: 'history-2',
    code: 'IW-20250618-001',
    severity: 'P1',
    title: '洗气塔顶水气量过高',
    status: 'recovered',
    unitId: 'gas',
    unitName: '气化单元',
    equipCode: 'R1201',
    time: '08:58',
    durationSec: 360,
    summary: '洗气塔顶合成气带水量偏高，调整洗涤水量后已恢复正常。',
    riskStatement: '下游变换系统带水风险增加',
    causes: ['洗涤水量偏大'],
    consequences: [{ text: '下游变换催化剂受潮', severity: '较重', likelihood: '中' }],
    actions: ['降低洗涤水量并核查分离效果'],
  },
  {
    id: 'history-3',
    code: 'IW-20250618-000',
    severity: 'P2',
    title: '洗气塔顶干板、漏液',
    status: 'recovered',
    unitId: 'gas',
    unitName: '气化单元',
    equipCode: 'R1201',
    time: '08:20',
    durationSec: 540,
    summary: '洗气塔顶出现干板与漏液现象，调整气液负荷后已恢复。',
    riskStatement: '塔板效率下降风险',
    causes: ['气液负荷波动'],
    consequences: [{ text: '洗涤效率下降', severity: '较重', likelihood: '中' }],
    actions: ['稳定气液负荷并监视塔板压差'],
  },
  {
    id: 'history-4',
    code: 'IW-20250617-019',
    severity: 'P3',
    title: '高压煤浆泵性能退化',
    status: 'recovered',
    unitId: 'slurry',
    unitName: '制浆单元',
    equipCode: 'V-01',
    time: '07:48',
    durationSec: 280,
    summary: '高压煤浆泵出口流量偏离设计曲线，切换备用泵后已恢复。',
    riskStatement: '煤浆进料稳定性下降风险',
    causes: ['泵体磨损'],
    consequences: [{ text: '氧煤比波动', severity: '一般', likelihood: '低' }],
    actions: ['安排检修并切换备用泵'],
  },
  {
    id: 'history-5',
    code: 'IW-20250617-018',
    severity: 'P2',
    title: '碳转化率异常',
    status: 'recovered',
    unitId: 'gas',
    unitName: '气化单元',
    equipCode: 'R1201',
    time: '07:16',
    durationSec: 310,
    summary: '碳转化率短时偏离目标值，调整氧煤比后回稳。',
    riskStatement: '有效气产率下降风险',
    causes: ['氧煤比短时偏离'],
    consequences: [{ text: '有效气产量下降', severity: '一般', likelihood: '中' }],
    actions: ['校核氧煤比并监视炉温'],
  },
];

export function createScreenStore() {
  const initial = [
    {
      id: 'coal-to-olefins',
      templateKey: 'coal-to-olefins',
      name: '煤制烯烃全厂工艺智能预警驾驶舱',
      description: '煤制烯烃全厂及水煤浆气化装置工艺数字孪生与智能预警协同驾驶舱',
      plantName: '煤制烯烃示范基地',
      status: 'active',
      zoneCount: 25,
      unitCount: 6,
      updatedAt: '2025-06-18T14:32:08.000Z',
    },
  ];
  let screens = initial.map((item) => ({ ...item }));

  return {
    list() {
      return screens.map((item) => ({ ...item }));
    },
    create(input) {
      const id =
        input?.id && !screens.some((s) => s.id === input.id)
          ? String(input.id)
          : `screen-${Date.now().toString(36)}`;
      const created = {
        id,
        templateKey: input?.templateKey || 'coal-to-olefins',
        name: String(input?.name || '新建工艺预警驾驶舱').trim(),
        description: String(input?.description || '煤制烯烃工艺智能预警孪生驾驶舱').trim(),
        plantName: String(input?.plantName || '煤制烯烃示范基地').trim(),
        status: input?.status === 'standby' ? 'standby' : 'active',
        zoneCount: Number(input?.zoneCount) || 25,
        unitCount: Number(input?.unitCount) || 6,
        updatedAt: new Date().toISOString(),
      };
      screens = [created, ...screens];
      return { ...created };
    },
    update(id, patch) {
      const idx = screens.findIndex((s) => s.id === id);
      if (idx === -1) return null;
      const current = screens[idx];
      const next = {
        ...current,
        name: patch?.name !== undefined ? String(patch.name).trim() || current.name : current.name,
        description:
          patch?.description !== undefined ? String(patch.description).trim() : current.description,
        plantName:
          patch?.plantName !== undefined ? String(patch.plantName).trim() || current.plantName : current.plantName,
        status: patch?.status === 'standby' || patch?.status === 'active' ? patch.status : current.status,
        updatedAt: new Date().toISOString(),
      };
      screens[idx] = next;
      return { ...next };
    },
    remove(id) {
      const idx = screens.findIndex((s) => s.id === id);
      if (idx === -1) return false;
      screens = screens.filter((s) => s.id !== id);
      if (screens.length === 0) {
        screens = initial.map((item) => ({ ...item }));
      }
      return true;
    },
  };
}

export function buildAgentRun(level, unitId, warningActive) {
  const now = Date.now();
  if (level === 'factory') {
    return {
      status: warningActive ? 'working' : 'working',
      label: warningActive ? '隐患播报：气化单元氧煤比偏高' : '正在智能监测隐患',
      detail: '全厂 9 个专业智能体协同扫描中',
      startedAt: now,
      steps: [
        { id: 'gas', label: '气化单元智能体正在验证氧煤比分析路径', durationMs: 500 },
        { id: 'air', label: '空气压缩智能体正在获取异常分析路径', durationMs: 600 },
        { id: 'cryo', label: '深冷分离智能体已进入工况诊断过程', durationMs: 750 },
        { id: 'rawgas', label: '原料气预处理智能体正在调取专家分析链路', durationMs: 820 },
        { id: 'acid', label: '酸性气体吸收智能体正在验证风险推演依据', durationMs: 900 },
        { id: 'sulfur', label: '硫磺回收智能体正在核验跨装置关联证据', durationMs: 950 },
        { id: 'methanol', label: '甲醇合成智能体正在验证诊断推理依据', durationMs: 1020 },
        { id: 'mto', label: 'MTO反应智能体正在生成协同处置策略', durationMs: 1100 },
        { id: 'ethylene', label: '乙烯分离智能体正在验证最终决策依据', durationMs: 1200 },
      ],
    };
  }
  if (level === 'plant') {
    return {
      status: 'working',
      label: warningActive ? '隐患播报：气化单元氧煤比偏高' : '气化装置 6 单元协同巡检',
      detail: `当前聚焦单元：${unitId}`,
      startedAt: now,
      steps: [
        { id: 'gas', label: '气化智能体已进入氧煤比异常诊断过程', durationMs: 700 },
        { id: 'coal', label: '磨煤智能体正在获取关联分析路径', durationMs: 750 },
        { id: 'slurry', label: '制浆智能体正在调取工艺专家分析链路', durationMs: 800 },
        { id: 'flash', label: '闪蒸智能体正在验证风险推演依据', durationMs: 850 },
        { id: 'water', label: '灰水智能体正在核验跨单元关联证据', durationMs: 900 },
        { id: 'shift', label: '变换智能体正在验证处置决策依据', durationMs: 950 },
      ],
    };
  }
  return {
    status: warningActive ? 'done' : 'working',
    label: warningActive ? '已完成氧煤比异常根因与后果推演' : '单元工艺指标实时监测中',
    detail: `聚焦单元：${unitId}`,
    startedAt: now,
    steps: [
      { id: 'risk', label: '潜在风险识别完成', detail: '炉温超限与耐火材料损伤风险', durationMs: 1000 },
      { id: 'cause', label: '发生原因分析完成', detail: '氧气流量偏高', durationMs: 1000 },
      { id: 'effect', label: '可能后果推演完成', detail: '完成 7 项后果排序', durationMs: 1000 },
      { id: 'action', label: '行动建议生成完成', detail: '生成 7 项处置建议', durationMs: 1000 },
    ],
  };
}

export function buildAgentQaResponse(prompt, unitId, warningActive, oxygenRatioValue) {
  const ratioStr = oxygenRatioValue != null ? String(oxygenRatioValue) : warningActive ? '422.0' : '411.8';
  let answer;
  if (/原因|为什么/.test(prompt)) {
    answer =
      '主要原因是煤浆浓度由 60.0% 降至 59.2%，煤量同步下降，而氧气阀位反馈保持不变，导致氧煤比持续越过 412.0 Nm³/m³ 高限。';
  } else if (/怎么|建议|处置/.test(prompt)) {
    answer =
      '建议先核验氧气与煤浆流量计，再检查煤浆泵出口压力；确认仪表可信后，将氧煤比逐步调回设计值，并重点监视炉温与烧嘴壁温。';
  } else if (/影响|风险|后果/.test(prompt)) {
    answer =
      '当前最直接的影响是炉温继续上升与耐火砖侵蚀加快。若偏高趋势持续，可能出现烧嘴过热、局部结渣及联锁停车。';
  } else {
    answer = `已结合 ${unitId} 单元 36 个实时变量分析：当前需优先关注氧煤比（${ratioStr} Nm³/m³）、煤浆浓度和气化炉温度的联动变化。`;
  }

  return {
    answer,
    metrics: [
      { label: '煤浆浓度', value: '59.2', unit: '%' },
      { label: '氧煤比', value: ratioStr, unit: 'Nm³/m³' },
    ],
    trendBars: [
      { primary: 42, secondary: 22 },
      { primary: 56, secondary: 28 },
      { primary: 49, secondary: 24 },
      { primary: 73, secondary: 45 },
      { primary: 67, secondary: 39 },
      { primary: warningActive ? 86 : 58, secondary: warningActive ? 58 : 30 },
    ],
  };
}
