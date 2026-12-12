# 演示机绑定核对记录（2026-12-11）

本页保留当时核对的原始数据和配置说明。文中“本机”指当时记录所用的机器。环境、数据库和屏幕版本均可能与[当前本机样板](0802.md)不同，不据此判断当前运行状态。

`EarlyWarningDb`（本机 `.`，库按安装器规则 `InitialCatalog=EarlyWarningDb`）：

- 屏幕 `018a566b-413c-446f-b6cc-ec7433cff1e2`（煤制烯烃全厂工艺智能预警驾驶舱），`RootAssetId = 285`。
- EquipmentDb 中资产 **285 = `0802-GASIFICATION`（0802气化装置）**，`unit` 型，是当前唯一接入的装置级资产；其下 6 个 `equipment` 子资产：

| 资产 ID | 代码 | 名称 |
| --- | --- | --- |
| 286 | GASIFIER-01 | 气化炉单元-01 |
| 287 | PUMP-P101 | 循环泵 P101 |
| 288 | PUMP-P1018 | 锅炉水循环泵 |
| 289 | FIC-101 | 流量控制 FIC101 |
| 290 | TIC-101 | 温度仪 TIC101 |
| 298 | PUMP-01 | — |

- 资产 285 通过 `asset_opc_binding` 绑定 **OPC 服务器 5（DVINST，DA，10.4.0.6）**；服务器 5 连接正常（采集约 507 点）。
- **已发布绑定版本 2**（版本 1 为 2026-12-10 的初始验证绑定，仅 `R1201→286`）。版本 2 的场景绑定：

| 场景键 | 资产 ID | 资产 | 参数模板 |
| --- | --- | --- | --- |
| `R1201` | **285** | 0802气化装置（自 286 上移，见下） | 1 |
| `T1301` | **285** | 0802气化装置 | 1 |
| `V-01` | **285** | 0802气化装置 | 1 |

  场景统一绑到 285 的原因：Excel 点位映射表里的真实 OPC 点（`OX_COAL_R1`、`TT701103_AI1`、`FT701115_AI1` 等）全部挂在资产 285 名下，而运行时授权要求 tag 位于场景绑定资产的子树内（`AssetCatalog.IsWithin`）。原绑定 `R1201→286` 时这些点全部判 `unauthorized`。

- 参数模板 1（`0802 OPC 通讯验证`）现有 15 个参数键。绑定明细（`parameter_binding` id 1，资产 285）：

| 参数键 | 名称 | OPC tag | Tag 名 | 采集方式 | 服务器 | 界面位置 |
| --- | --- | --- | --- | --- | --- | --- |
| `GASIFIER_TEMP` | 气化炉温度 | 728 | `TT701103_AI1` | Subscription | 5 | 单元参数行 1 |
| `BURNER_COOLING_FLOW` | 流量卡通讯验证 | 1018 | `EW_Comm_Flow` | Computed | — | 无卡片（历史遗留） |
| `OXYGEN_COAL_RATIO` | 氧煤比 | 876 | `OX_COAL_R1` | Subscription | 5 | 单元主卡 |
| `OXYGEN_COAL_RATIO_FORECAST` | 氧煤比预测 | 1036 | `EW_OXYGEN_COAL_RATIO_FORECAST` | Computed | 5 | 单元主卡预测值 |
| `CARBON_CONVERSION` | 碳转化率 | 1037 | `EW_CARBON_CONVERSION` | Computed | 5 | 单元参数行 3 |
| `SLURRY_CONC` | 煤浆浓度 | 1038 | `EW_SLURRY_CONC` | Computed | 5 | 单元参数行 2 |
| `SYNGAS_OUTPUT` | 有效气产量 | 614 | `FT701115_AI1` | Subscription | 5 | 单元参数行 4 |
| `VENTURI_DP` | 文丘里压差 | 1039 | `EW_VENTURI_DP` | Computed | 5 | 设备详情（X1301） |
| `FLASH_HP_PRESSURE` | 高压闪蒸压力 | 1040 | `EW_FLASH_HP_PRESSURE` | Computed | 5 | 设备详情（V1303） |
| `CLARIFIER_TURBIDITY` | 澄清槽浊度 | 1041 | `EW_CLARIFIER_TURBIDITY` | Computed | 5 | 设备详情（V1403） |
| `SHIFT_BED_TEMP` | 变换炉床层温度 | 1042 | `EW_SHIFT_BED_TEMP` | Computed | 5 | 设备详情（R-02） |
| `MILL_LOAD_CURRENT` | 球磨机电流 | 1043 | `EW_MILL_LOAD_CURRENT` | Computed | 5 | 装置运行面板 |
| `FACTORY_TOTAL_LOAD` | 全厂综合负荷 | 1044 | `EW_FACTORY_TOTAL_LOAD` | Computed | 5 | 工厂总览 |
| `FACTORY_HEALTH_INDEX` | 全厂健康指数 | 1045 | `EW_FACTORY_HEALTH_INDEX` | Computed | 5 | 工厂总览 |

- 三类 tag 来源：
  - **DCS 采集映射**（876/728/614 等）见[演示对照脚本](../../../resource/align-gasification-unit-points.sql#L57)。实际运行需要另行验证连通、质量与时间戳。
  - **通讯验证演示点**（1018/1019，Computed，地址 `computed://…`）：2026-12-10 首次联调的占位点，`BURNER_COOLING_FLOW` 的卡片已随 6 参数改造移除，绑定项闲置。
  - **映射补齐仿真点**（1036-1045，Computed）：Excel 中标注「待增加/demo无模型」的 9 个参数 + 氧煤比预测，按映射表标称值建点。Computed 表达式 `[OX_COAL_R1]*0+<标称值>` 依赖 tag 876 跳变触发求值，输出恒定演示值并保持 Good 质量与实时时间戳；依赖点未 tick 时不出值（不虚构）。

- 演示记录中的服务器 5 是该环境取值。参数解析和 Tag 投影使用的服务器口径可能不一致，需要核对[历史复验](../../../backend/EarlyWarning.Application/CockpitQueries.cs)与设备侧的有效来源。不能把固定服务器编号作为通用配置要求。
- 隐患按[已发布场景的准确资产集合](../../../backend/EarlyWarning.Application/HazardProjection.cs)读取。存量 `Hazards` 字段为空不能证明没有隐患。



演示机记录称当时 10 个场景均已解析、模板 1 的 14 个键已绑定，未报告 `scene_unbound` 或 `unauthorized`。这份记录无法证明当前模板的全部 21 项场景参数组合均已接入。

历史操作依据为[三项采集映射](../../../resource/align-gasification-unit-points.sql)和[模拟点补齐](../../../resource/seed-remaining-overview-points.sql)。均含特定环境的写入，仅供追溯。
