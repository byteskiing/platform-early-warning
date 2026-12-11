# 场景-资产绑定现状（Scene/Asset Binding）

记录驾驶舱三个空间层级与 Equipment 资产的实际对应关系，以及当前演示环境的绑定状态。绑定机制本身见[统一 OPC 参数绑定方案](07-unified-opc-parameter-bindings.md)。

## 2. 写死的演示数据清单

| 内容 | 位置 |
| --- | --- |
| 6 大工艺单元（磨煤/制浆/气化/闪蒸/灰水/变换，id `coal/slurry/gas/flash/water/shift`） | `frontend/src/screens/coal-to-olefins/components/PlantAndUnitPanels.tsx` `GASIFICATION_UNITS` |
| 设备卡片展示名与所属单元映射（R1201、T1301、X1301 等 10 台设备） | `frontend/src/screens/coal-to-olefins/points.ts` `EQUIPMENT_PRESENTATION` |
| 全厂 25 分区（P1~P4 前缀场景键） | `backend/EarlyWarning.Domain/CoalToOlefinsTemplate.cs` `SceneKeys` |
| 画面模板场景与卡片（当前 10 个场景、26 张卡） | `templates/coal-to-olefins.json` |

模板声明的场景键共 10 个：`factory`、`gasification`、`R1201`、`T1301`、`X1301`、`V-01`、`M-01`、`V1303`、`V1403`、`R-02`。25 个分区键（`P1-铁路装卸` 等）与 6 个单元键（`coal` 等）在 `SceneKeys` 中声明但当前模板未引用。

## 1. 结论速览

| 空间层级 | 是否经过 asset 绑定 | 数据来源 |
| --- | --- | --- |
| 工厂总览（`factory`） | 部分（卡片数据走 `factory` 场景） | 层级切换写死；数据走场景绑定 |
| 装置聚焦（`plant`） | 部分（卡片数据走 `gasification` 场景） | 层级切换写死；数据走场景绑定 |
| 单元聚焦（`unit`） | 部分（卡片数据走单元场景，如 `R1201`） | 层级切换写死；数据走场景绑定 |
| 设备卡片 / 设备详情 | 是 | `SceneBinding`（场景键 → Equipment 资产） |

三个层级的切换是驾驶舱内部聚焦状态（`TwinFocusLevel = 'factory' | 'plant' | 'unit'`，见 `frontend/src/contracts/scene-controller.contract.ts`），由 `TwinSceneController.setFocus` 驱动，不查询 Equipment 资产树。每个层级内展示的数值卡片通过运行配置解析到对应场景的 Equipment 绑定。

## 2. 写死的演示数据清单

| 内容 | 位置 |
| --- | --- |
| 6 大工艺单元（磨煤/制浆/气化/闪蒸/灰水/变换，id `coal/slurry/gas/flash/water/shift`） | `frontend/src/screens/coal-to-olefins/components/PlantAndUnitPanels.tsx` `GASIFICATION_UNITS` |
| 设备卡片展示名与所属单元映射（R1201、T1301、X1301 等 10 台设备） | `frontend/src/screens/coal-to-olefins/points.ts` `EQUIPMENT_PRESENTATION` |
| 全厂 25 分区（P1~P4 前缀场景键） | `backend/EarlyWarning.Domain/CoalToOlefinsTemplate.cs` `SceneKeys` |
| 画面模板场景与卡片 | `templates/coal-to-olefins.json` |

模板声明的场景键共 10 个：`factory`、`gasification`、`R1201`、`T1301`、`X1301`、`V-01`、`M-01`、`V1303`、`V1403`、`R-02`。25 个分区键（`P1-铁路装卸` 等）与 6 个单元键（`coal` 等）在 `SceneKeys` 中声明但当前模板未引用。

画面模板在 2026-12-11 的 6 参数改造中调整了 `unit-parameters` 区：保留氧煤比（+新增预测）、气化炉温度、煤浆浓度、碳转化率、有效气产量六项；移除气化炉压力、激冷室液位、烧嘴冷却水流量、洗气塔液位四张卡（对应真实点仍在库中，无卡片消费）。

## 3. 演示机实际绑定状态（2026-12-11 晚，6 参数面板改造后）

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
  - **真实 DCS 点**（876/728/614 等，来自 [气化装置OPC点位映射表](../resource/气化装置OPC点位映射表.xlsx) 的 OPC 标签列，Subscription，地址如 `TT701103/AI1/PV.CV`）：OPC 服务器启动后推送真实值。
  - **通讯验证演示点**（1018/1019，Computed，地址 `computed://…`）：2026-12-10 首次联调的占位点，`BURNER_COOLING_FLOW` 的卡片已随 6 参数改造移除，绑定项闲置。
  - **映射补齐仿真点**（1036-1045，Computed）：Excel 中标注「待增加/demo无模型」的 9 个参数 + 氧煤比预测，按映射表标称值建点。Computed 表达式 `[OX_COAL_R1]*0+<标称值>` 依赖 tag 876 跳变触发求值，输出恒定演示值并保持 Good 质量与实时时间戳；依赖点未 tick 时不出值（不虚构）。

- Computed 点必须钉 `opc_server_id=5`（与资产继承值一致）：`ManagedOpcService.ProjectTags` 对无 server 的 tag 投影继承资产绑定的 server，而参数解析路径读原始 `OpcServerId`，两路不一致会让历史查询稳定判 `binding_conflict`（409）。
- 直插 SQL 数据不会触发 Equipment 投影版本更新，OPC 网关按 `projection_version`（`id=1`）的 ETag 判断快照是否变化，必须手工 `UPDATE projection_version SET version=version+1`（等价 `BumpProjectionVersionAsync`）后网关才会拾取新 tag。
- `Hazards` 绑定为空；隐患状态按场景资产归属解析时全部走「无场景资产」分支。

## 4. 运行时未绑定场景的表现

`runtime-config` 组装时（`backend/EarlyWarning.Application/CockpitQueries.cs`）：

- 场景未绑定 → 该场景全部参数记 `scene_unbound`，卡片显示 `--`；
- 场景已绑定但 Equipment 参数缺失/未绑 Tag → 对应 `parameter_missing` / `unbound` 等；
- Tag 不在场景资产的子树内 → `unauthorized`（`AssetCatalog.IsWithin` 按 `RootAssetId` 子树判定）。

2026-12-11 晚状态：`factory`、`gasification`、`R1201`、`T1301`、`V-01`、`X1301`、`V1303`、`V1403`、`R-02`、`M-01` 十个场景已全部解析到绑定（仅 `M-01`/`R-02` 等通过模板 1 的共享键），模板 1 覆盖的 14 个键全部 `bound`，无 `scene_unbound`/`unauthorized` 残留。实时值依赖 OPC 服务器在线：真实点等 DVINST 推送，Computed 点等依赖 tag 触发求值；服务器离线时面板显示「等待读数」。

## 5. 落库与维护脚本

- [align-gasification-unit-points.sql](../resource/align-gasification-unit-points.sql)：场景绑定上移到 285、真实点绑定项、发布绑定版本 2。
- [seed-remaining-overview-points.sql](../resource/seed-remaining-overview-points.sql)：补齐 10 个仿真 tag、模板键、绑定项、Computed 表达式与投影版本 bump，含编码修复步骤。

两份脚本幂等，可重复执行；改 Equipment 侧数据后必须跑第 6 步的投影版本 bump，否则网关不拾取。

## 6. 若要让层级跟随资产树

当前资产树只有一个 `unit` 型根（285），没有 factory/plant 级资产，`asset_node` 也没有工厂、厂区层级的节点。要让三级聚焦各有真实资产对应，需要先在 Equipment 侧补齐层级资产（工厂 → 装置 → 单元/设备），再按第 2 节的场景键逐个建立 `SceneBinding`。这属于数据与模板扩展，现有绑定模型（`ScreenBindings`/`SceneBinding`）无需改动。
