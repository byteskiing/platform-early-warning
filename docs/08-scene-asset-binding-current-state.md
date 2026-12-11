# 场景-资产绑定现状（Scene/Asset Binding）

记录驾驶舱三个空间层级与 Equipment 资产的实际对应关系，以及当前演示环境的绑定状态。绑定机制本身见[统一 OPC 参数绑定方案](07-unified-opc-parameter-bindings.md)。

## 1. 结论速览

| 空间层级 | 是否经过 asset 绑定 | 数据来源 |
| --- | --- | --- |
| 工厂总览（`factory`） | 否 | 前端/模板写死：全厂 25 分区 |
| 装置聚焦（`plant`） | 否 | 前端写死：气化装置 6 大工艺单元 |
| 单元聚焦（`unit`） | 否 | 前端写死：6 单元之一（默认「气化」） |
| 设备卡片 / 设备详情 | 是 | `SceneBinding`（场景键 → Equipment 资产） |

三个层级的切换是驾驶舱内部聚焦状态（`TwinFocusLevel = 'factory' | 'plant' | 'unit'`，见 `frontend/src/contracts/scene-controller.contract.ts`），由 `TwinSceneController.setFocus` 驱动，不查询 Equipment 资产树，也没有任何 scene→asset 绑定。当前每个层级只有一套写死的演示内容（气化装置一套）。

## 2. 写死的演示数据清单

| 内容 | 位置 |
| --- | --- |
| 6 大工艺单元（磨煤/制浆/气化/闪蒸/灰水/变换，id `coal/slurry/gas/flash/water/shift`） | `frontend/src/screens/coal-to-olefins/components/PlantAndUnitPanels.tsx` `GASIFICATION_UNITS` |
| 设备卡片展示名与所属单元映射（R1201、T1301、X1301 等 10 台设备） | `frontend/src/screens/coal-to-olefins/points.ts` `EQUIPMENT_PRESENTATION` |
| 全厂 25 分区（P1~P4 前缀场景键） | `backend/EarlyWarning.Domain/CoalToOlefinsTemplate.cs` `SceneKeys` |
| 画面模板场景与卡片（当前 10 个场景、26 张卡） | `templates/coal-to-olefins.json` |

模板声明的场景键共 10 个：`factory`、`gasification`、`R1201`、`T1301`、`X1301`、`V-01`、`M-01`、`V1303`、`V1403`、`R-02`。25 个分区键（`P1-铁路装卸` 等）与 6 个单元键（`coal` 等）在 `SceneKeys` 中声明但当前模板未引用。

## 3. 演示机实际绑定状态（2026-12-11）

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

- 已发布绑定（`BindingRevisions` 版本 1，草稿相同）仅 1 条：**`R1201` → 资产 286（气化炉单元-01），参数模板 1**。
- `Hazards` 绑定为空；隐患状态按场景资产归属解析时全部走「无场景资产」分支。

## 4. 运行时未绑定场景的表现

`runtime-config` 组装时（`backend/EarlyWarning.Application/CockpitQueries.cs`）：

- 场景未绑定 → 该场景全部参数记 `scene_unbound`，卡片显示 `--`；
- 场景已绑定但 Equipment 参数缺失/未绑 Tag → 对应 `parameter_missing` / `unbound` 等；
- Tag 不在场景资产的子树内 → `unauthorized`（`AssetCatalog.IsWithin` 按 `RootAssetId` 子树判定）。

因此当前演示机上，只有 `R1201` 场景的卡片有真实数据链路；`factory`、`gasification`、`T1301` 等场景的卡片均依赖 Mock 或显示 `--`。

## 5. 若要让层级跟随资产树

当前资产树只有一个 `unit` 型根（285），没有 factory/plant 级资产，`asset_node` 也没有工厂、厂区层级的节点。要让三级聚焦各有真实资产对应，需要先在 Equipment 侧补齐层级资产（工厂 → 装置 → 单元/设备），再按第 2 节的场景键逐个建立 `SceneBinding`。这属于数据与模板扩展，现有绑定模型（`ScreenBindings`/`SceneBinding`）无需改动。
