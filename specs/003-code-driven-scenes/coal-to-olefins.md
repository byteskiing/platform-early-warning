# 煤制烯烃驾驶舱的场景和参数归属

[规格 003](spec.md) · [本机核验记录](validation/0802.md) · [建站和复核](../../resource/0802-demo/README.md)

## 从画面到现场

| 维护对象 | 代码与数据 | 规则 |
| --- | --- | --- |
| 可复用的声明 | [类型与需求](../../templates/coal-to-olefins.scenes.json)、[画面声明](../../templates/coal-to-olefins.json) | 20 类工艺对象，其中 15 类有参数。卡片只使用语义键。类型号和屏内短号独立 |
| 画面位置 | [布局](../../templates/coal-to-olefins.positions.json)、[场景目录](../../backend/EarlyWarning.Application/SceneTypeCatalog.cs) | 10 个原有位置和 12 个补充位置。保留 3D 模型原有拾取键。业务配置按 `anchorKey` 选位 |
| 实例与设备 | [现场清单](../../resource/0802-demo/installation.json)、[实例规划](../../backend/EarlyWarning.Application/ScenePlanning.cs) | 本机 0802 按清单选择实际业务资产、父实例、模板、采集范围和投用状态。每台设备有独立资产 |
| 绑定与质检 | [点位解析](../../backend/EarlyWarning.Application/ScenePointResolver.cs)、[投用检查](../../backend/EarlyWarning.Application/BindingManagement.Scenes.cs)、[Equipment 来源校验](../../../equipment/backend/Equipment.Infrastructure/Services/ParameterCatalogService.Points.cs) | 对每个已投用实例展开必需点和选中的可选点，按设备计划另算覆盖率 |
| 运行画面 | [卡片](../../frontend/src/screens/coal-to-olefins/components/LeftOperationsPanel.tsx)、[抽屉](../../frontend/src/screens/coal-to-olefins/components/EquipmentOpcDrawer.tsx)、[隐患定位](../../frontend/src/screens/coal-to-olefins/hazardSelection.ts) | 模型位置只解析为当前范围内的授权实例。切换单元时更新主指标及历史。未绑定的设备不使用邻近设备的数据 |

## 参数清点

31 个不同的业务参数在画面中使用 34 次。下表每类参数只列一次。同类多个设备按实例分别绑定。计量单位来自当前模板，工艺口径仍需现场确认。

| 类型 | 业务参数键 | 名称和单位 | 引用数 | 0802 清单来源 |
| --- | --- | --- | ---: | --- |
| 1 全厂 | `FACTORY_TOTAL_LOAD` | 全厂综合负荷（%） | 2 | 演示样本 |
| 1 全厂 | `FACTORY_HEALTH_INDEX` | 全厂健康指数（%） | 1 | 演示样本 |
| 1 全厂 | `WITNESS_TOTAL` | 预警平台监控点数（个） | 1 | 清单外 |
| 10 气化装置 | `PLANT_TOTAL_LOAD` | 装置负荷（%） | 1 | 待确认 |
| 10 气化装置 | `PLANT_HEALTH_INDEX` | 装置健康指数（%） | 1 | 待确认 |
| 10 气化装置 | `PLANT_GSF_STATE` | 装置运行状态（状态码） | 1 | 清单外 |
| 10 气化装置 | `PLANT_GSF_GAS_T` | 有效气产量（Nm³/h） | 1 | 清单外 |
| 10 气化装置 | `PLANT_GSF_OXG_T` | 氧气消耗量（Nm³/h） | 1 | 清单外 |
| 10 气化装置 | `PLANT_GSF_SLY_T` | 煤浆处理量（m³/h） | 1 | 清单外 |
| 10 气化装置 | `PLANT_GSF_CCVTR` | 碳转化率（%） | 1 | 清单外 |
| 10 气化装置 | `RAW_COAL_CONSUMPTION` | 装置耗煤量（t/h） | 1 | 清单外 |
| 20 磨煤单元 | `UNIT_COAL_HEALTH_INDEX` | 磨煤单元健康指数（%） | 1 | 待确认 |
| 21 制浆单元 | `UNIT_SLURRY_HEALTH_INDEX` | 制浆单元健康指数（%） | 1 | 待确认 |
| 22 气化单元 | `UNIT_GAS_HEALTH_INDEX` | 气化单元健康指数（%） | 1 | 待确认 |
| 23 闪蒸单元 | `UNIT_FLASH_HEALTH_INDEX` | 闪蒸单元健康指数（%） | 1 | 待确认 |
| 24 灰水单元 | `UNIT_WATER_HEALTH_INDEX` | 灰水单元健康指数（%） | 1 | 待确认 |
| 25 变换单元 | `UNIT_SHIFT_HEALTH_INDEX` | 变换单元健康指数（%） | 1 | 待确认 |
| 101 气化炉 | `GASIFIER_TEMP` | 气化炉温度（°C） | 3 | Tag 728 · TT701103_AI1 |
| 101 气化炉 | `OXYGEN_COAL_RATIO` | 氧煤比（Nm³/m³） | 1 | Tag 876 · OX_COAL_R1 |
| 101 气化炉 | `OXYGEN_COAL_RATIO_FORECAST` | 氧煤比预测（Nm³/m³） | 1 | 演示样本 |
| 101 气化炉 | `CARBON_CONVERSION` | 碳转化率（%） | 1 | 演示样本 |
| 101 气化炉 | `SLURRY_CONC` | 煤浆浓度（%） | 1 | 演示样本 |
| 101 气化炉 | `GASIFIER_PRESSURE` | 气化炉压力（MPa） | 1 | 清单外 |
| 101 气化炉 | `QUENCH_CHAMBER_LEVEL` | 激冷室液位（%） | 1 | 清单外 |
| 101 气化炉 | `BURNER_COOLING_FLOW` | 烧嘴冷却水流量（m³/h） | 1 | 清单外 |
| 102 合成气洗涤塔 | `SYNGAS_OUTPUT` | 有效气产量（Nm³/h） | 1 | Tag 614 · FT701115_AI1 |
| 103 文丘里洗涤器 | `VENTURI_DP` | 文丘里压差（kPa） | 1 | 演示样本 |
| 107 高压闪蒸罐 | `FLASH_HP_PRESSURE` | 高压闪蒸压力（MPa） | 1 | 演示样本 |
| 109 灰水澄清浓缩槽 | `CLARIFIER_TURBIDITY` | 澄清槽浊度（mg/L） | 1 | 演示样本 |
| 111 磨机 | `MILL_LOAD_CURRENT` | 球磨机电流（A） | 1 | 演示样本 |
| 112 变换炉 | `SHIFT_BED_TEMP` | 变换炉床层温度（°C） | 1 | 演示样本 |

[采集映射依据](../../resource/align-gasification-unit-points.sql#L57)列出 3 项。[历史演示数据](../../resource/seed-remaining-overview-points.sql#L18)列出 10 项常量。两份历史脚本只用于追溯，不能用来建站。0802 清单另有 8 项待确认，当前模板还有 10 项未列入清单。原有 3 个采集点不足以发布当前实例计划，气化炉还需核实并绑定煤浆浓度、压力、激冷室液位和烧嘴冷却水流量。6 个单元健康指数分别归各自单元，统计口径未签认前不启用。氧煤比预测和碳转化率需要独立的计算来源，供浆关系、磨机类别、合成气计量边界和浊度单位应由工艺人员核实。演示值不能作为现场验收值。

## 设备与空间对象清点

首批 `S0011` 为全厂，`S0012` 为装置，`S0013–S0018` 分别为磨煤、制浆、气化、闪蒸、灰水、变换。此处短号仅用于本机样板。现场位号出现在本机实例的显示名称和既有图形中，不能据此解析参数。

| 实例 | 所属单元 | 类型号与类型键 | 本机显示名称 | 配置状态 |
| --- | --- | --- | --- | --- |
| S0019 | 气化单元 | 101 · `gasifier` | 水煤浆气化炉 R1201 | 已投用 |
| S0020 | 气化单元 | 102 · `syngas-scrubber` | 合成气洗涤塔 T1301 | 已投用 |
| S0021 | 气化单元 | 103 · `venturi-scrubber` | 五级文丘里洗涤器 X1301 | 未投用，缺独立来源 |
| S0022 | 气化单元 | 104 · `lock-hopper` | A 列锁斗 V1207A | 未投用，无直接参数 |
| S0023 | 气化单元 | 104 · `lock-hopper` | B 列锁斗 V1207B | 未投用，无直接参数 |
| S0024 | 气化单元 | 105 · `oxygen-buffer-tank` | 氧气缓冲罐 V1210 | 未投用，无直接参数 |
| S0025 | 制浆单元 | 106 · `slurry-tank` | 煤浆搅拌储槽 V-01 | 未投用，缺独立来源 |
| S0026 | 磨煤单元 | 111 · `mill` | 湿式棒磨机 M-01 | 未投用，缺独立来源 |
| S0027 | 闪蒸单元 | 107 · `high-pressure-flash-tank` | 高压闪蒸罐 V1303 | 未投用，缺独立来源 |
| S0028 | 闪蒸单元 | 108 · `low-pressure-flash-tank` | 低压闪蒸罐 V1305 | 未投用，无直接参数 |
| S0029 | 灰水单元 | 109 · `clarifier` | 灰水澄清浓缩槽 V1403 | 未投用，缺独立来源 |
| S0030 | 灰水单元 | 110 · `deaeration-buffer-tank` | 灰水除氧缓冲槽 V1309 | 未投用，无直接参数 |
| S0031 | 变换单元 | 112 · `shift-reactor` | 耐硫变换炉 R-02 | 未投用，缺独立来源 |
| S0032 | 变换单元 | 112 · `shift-reactor` | 二级变换炉 R-03 | 未投用，缺独立来源 |

没有直接参数的设备可在业务确认后仅用于资产和隐患展示。两台锁斗与两台变换炉分别复用各自类型，独立占位。八类有参数的设备共用八个设备族模板。设备模板由自动化工程师维护，模板 ID 由目标 Equipment 分配。

## 当前范围与待办

- 资产 285 是本机授权根和集中采集节点。设备参数绑定分别落到自己的业务资产，隐患按业务资产投影。全厂与六个单元作为分组，未配置汇总点。第二套实际装置需要能覆盖双方的授权根，参见[多装置示例](quickstart.md)。
- 前端复用既有大屏、2D 和 3D 位置。任意多套装置的交互导航、设备抽屉的趋势入口和现场限值维护仍待实施。画面既有的氧煤比显示阈值、参考带及指针仅为显示逻辑，不作为现场工艺验收或正式隐患判据。
- 使用[历史复验](../../backend/EarlyWarning.Application/CockpitQueries.cs)检查单点修订和读取范围。现场逐点核对实际值、质量、趋势及异常恢复，区分未投用、未绑定和运行故障。
