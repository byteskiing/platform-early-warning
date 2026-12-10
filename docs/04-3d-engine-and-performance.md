# 04 · 原生 3D 引擎与性能

## 1. 来源与重构

- 源：开发者 A 的 `coal_to_olefins_plant_v15_merged.html`（v24 全厂总图 + 内嵌 v8 气化装置详图，Three.js r128 UMD）与 Figma 原型 `gasification-twin.html` 的三级聚焦/高亮/预警环交互。
- 结果：拆分为 `frontend/src/screens/coal-to-olefins/scene/` 下 ESM 模块，统一使用 `three@^0.181.2`（`outputColorSpace = SRGBColorSpace`，`three/examples/jsm` 的 `OrbitControls` 与 `mergeGeometries`），无外网 CDN、无 `iframe`。

## 2. 模块地图

| 目录 | 文件 |
| --- | --- |
| `scene/` | `TwinSceneController.ts`（控制器入口） |
| `scene/core/` | `geometryHelpers`、`structureHelpers`、`materials`、`mergeOptimizer`、`plantHighlight`、`sceneLoopAndCameras`、`sceneMarkers`、`scenePicking`、`sceneStateSync` |
| `scene/plant/` | `plantGroundAndPads`、`plantRow1Storage`、`plantRow2Downstream`、`plantRow3Core`、`plantRow3PurifyAndMethanol`、`plantRow4Utilities`、`plantPipesAndFlows`、`plantZoneRegistry`（25 分区、`EO_UNITS`、`EO_PLANT_ANCHORS`、分区代理盒） |
| `scene/units/gasification/` | `gasificationMaterials`、`gasifierAndBurner`、`scrubberAndVenturi`、`coalFlashShiftWater`、`gasificationAuxSystems`、`gasificationPipes`、`gasificationPipesAndParticles`（相机预设、标牌锚点、剖视状态、流向粒子） |

## 3. React ↔ 3D 联动

```mermaid
flowchart LR
  Stage["CenterTwinStage (React)"]
  Ctrl["createTwinSceneController()"]
  Markers["ModelAgentMarkers"]
  Drawer["EquipmentOpcDrawer"]
  Console["StageConsoleOverlay"]

  Stage -->|"mount / setFocus / setHazardActive / setPaused / setLayerVisibility"| Ctrl
  Console -->|"onChangeLevel"| Stage
  Stage -->|"selectedEquipCode"| Drawer
  Ctrl -->|"onMarkersProjected(coords)"| Markers
  Ctrl -->|"onPickEquipment / onSelectPlant / onSelectUnit"| Stage
  Ctrl -->|"onStatsUpdate (drawCalls, fps, paused, disposed)"| Stage
```

- 契约：`ITwinSceneController`（`mount`、`setFocus`、`setHoveredTarget`、`setHazardActive`、`setPaused`、`setLayerVisibility`、`setEquipmentInspection`、`focusCameraPreset`、`resetView`、`resize`、`getStats`、`dispose`）与 `TwinSceneCallbacks`。
- 总览和装置层级显示标牌。控制器投影后调用 `onMarkersProjected`，`ModelAgentMarkers` 通过 `requestAnimationFrame` 更新 DOM 的 `translate3d`。SVG 渐变 ID 由 `useId()` 生成。
- 各层级默认显示三维场景，空间层级面板用于切换总览、装置和单元。内部将 `viewMode` 设为 `2d` 时，`setPaused(true)` 暂停 WebGL 并显示 `Process2DMap`。切回三维时恢复渲染并重新投影标牌。
- `factory` 层级拾取 25 个分区代理盒，`plant` 层级根据拾取的设备进入对应分区。`unit` 层级点击 `R1201`、`T1301`、`X1301` 等设备时打开 `EquipmentOpcDrawer`，显示实时参数。
- 气化分区包围盒向中心扩张至 z=1，锁斗、渣斗和冲洗水罐走廊划入气化单元，与 `ZONE-气化区` 地坪一致。`unit` 层级按 `userData.eoZone` 隐藏其他分区，并通过 `applyUnitZoneClipping`（`renderer.localClippingEnabled` + 材质级 `clippingPlanes`）把超出分区包围盒的管线及流向锥截断。地坪、道路和围栏等场景设施（`userData.eoSite`）保留。
- 三级聚焦渲染（`unitZoneIsolation.ts`）：
  - `factory`：渲染全厂总图（`plant` 场景，透视相机），点击 `P3-气化装置` 代理盒进入装置层级。
  - `plant`：渲染气化装置 3D 图（`unit` 场景全貌，正交相机 `UNIT_CAMERA_PRESETS.overview`），六分区（左上制浆、左下磨煤、中上气化、中下闪蒸、右上变换、右下灰水）全部可见；点击其他分区设备直接进入对应单元。
  - `unit`：按 `selectedUnit` 分区隔离——`assignUnitZones` 按六分区包围盒为场景顶级对象标注 `userData.eoZone`，`mergeUnitStaticMeshes` 将分区透传到合并网格（公共容器按分区拆桶），`applySubSceneVisibility` 隐藏其他分区（地坪/道路/界区围栏等 `common` 分区保留），相机聚焦 `UNIT_ZONE_CAMERAS[selectedUnit]`（气化分区呈现气化炉 R1201 与洗气塔 T1301）。
  - 公共跨区管线（如氧气线）及其流向锥仅显示位于当前分区棱柱内的部分。
- Hover 高亮（`sceneEmphasis.ts`，随 hover 目标变化即时切换）：`factory` 层 hover `P3-气化装置` 代理盒/标牌时 `PlantHighlightManager` 整体提亮气化装置设备群并压暗其余厂区（`MaterialVariantCache` 高亮/压暗变体 + 背面轮廓壳）；`plant` 层 hover 设备按其分区（`userData.eoZone`）对整个分区材质应用高亮克隆；`unit` 层 hover 按 `resolveUnitPickInfo` 的设备位号只高亮该设备（气化炉 R1201 / 洗气塔 T1301 / 锁斗等）。装置与单元层级的高亮规格与总图一致（`MaterialVariantCache` 高亮变体：冷白提亮 + 弱发光，无橙色自发光；白色背面轮廓壳 `0xeaf8ff`）。高亮克隆材质继承原材质的 `clippingPlanes`，分区隔离截断状态下不会导致超界管线重现。装置层级与单元层级的画布拾取统一走 `unit` 场景（装置层级 hover 返回分区 id、单元层级返回设备位号），标牌 hover 经 `setHoveredTarget` 走同一高亮调度 `applySceneEmphasis`。

## 4. 性能策略

| 手段 | 实现 |
| --- | --- |
| 静态阴影烘焙 | `renderer.shadowMap.autoUpdate = false`，仅在可见性/检视变化时 `needsUpdate = true` |
| 静态几何合批 | `mergePlantStaticMeshes` 按 `(zoneId, layer, material.uuid)` 合并；`mergeUnitStaticMeshes` 按子装配/管线/钢构/辅件分桶（容器桶额外按 `eoZone` 分区拆键）；`factory` 总览目标 `drawCalls <= 150`（E2E 断言） |
| 拾取 | 分区代理盒 + 单 `Raycaster`；预警环/`noPick` 对象排除（`HAZARD_NAME_RE`）；装置/单元层级射线穿透扫描（`scanUnitHits`，上限 12 次命中）：合并网格不可解析时继续取其后第一个可解析设备，装置层级首个命中网格回退 `eoZone` 触发分区高亮 |
| 分辨率 | `pixelRatio <= 1.5` |
| 帧率 | 交互和聚焦动画按屏幕刷新节奏渲染；静置按连续的 30 FPS 时间点调度；页面不可见（`visibilitychange`）时暂停 |
| 渲染统计 | 3D 画布左下角显示 FPS。统计直接更新读数、浏览器诊断信息和驾驶舱的 `data-*` 属性 |
| 日志 | 渲染循环内无 `console.log` |
| 显存回收 | `disposeTwinResources()`：移除 canvas、`controls.dispose()`、释放几何/材质/纹理、`renderer.dispose()` + `forceContextLoss()`；`dispose()` 幂等 |
