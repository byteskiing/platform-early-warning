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
  Console -->|"resetView / focusCameraPreset"| Ctrl
  Drawer -->|"setEquipmentInspection(equip, mode, clipZ)"| Ctrl
  Ctrl -->|"onMarkersProjected(coords)"| Markers
  Ctrl -->|"onPickEquipment / onSelectPlant / onSelectUnit"| Stage
  Ctrl -->|"onStatsUpdate (drawCalls, fps, paused, disposed)"| Stage
```

- 契约：`ITwinSceneController`（`mount`、`setFocus`、`setHoveredTarget`、`setHazardActive`、`setPaused`、`setLayerVisibility`、`setEquipmentInspection`、`focusCameraPreset`、`resetView`、`resize`、`getStats`、`dispose`）与 `TwinSceneCallbacks`。
- 标牌：控制器每次投影后回调 `onMarkersProjected`，`ModelAgentMarkers` 通过 `requestAnimationFrame` 直接写 DOM `translate3d`，不触发 React 状态更新；SVG 渐变 ID 使用 `useId()` 避免重复。
- `3D | 2D`：切 2D 时 `setPaused(true)` 停止渲染循环并显示 `Process2DMap`，切回恢复并重投影标牌。
- 设备拾取：`factory` 级拾取 25 分区代理盒；`plant` 级拾取气化设备；`unit` 级拾取 `R1201` / `T1301` / `X1301` 等并联动 `EquipmentOpcDrawer`；检视模式 `exterior` / `translucent` / `cutaway` / `interior`（剖切范围：`R1201` -12.5~-5.0、`T1301` -13.5~-9.5、`X1301` -8.6~-6.8）。
- 空间层级与分区隔离：气化分区包围盒向中心扩张至 z=1（锁斗/渣斗/冲洗水罐走廊归入气化单元，与 `ZONE-气化区` 地坪一致）。`unit` 层级按 `userData.eoZone` 隐藏其他分区，并通过 `applyUnitZoneClipping`（`renderer.localClippingEnabled` + 材质级 `clippingPlanes`）把超出分区包围盒的管线/流向锥在边界处截断（与气化炉连接的氧气管线保留进界段）；公共跨区管线（PIPE/FLOW）同样截断到分区棱柱内；设备/辅件/钢架/阀门按严格分区过滤（common 一律隐藏），仅地坪/道路/围栏等场景设施（`userData.eoSite`）保留，灯光不参与分区过滤。图层含独立"钢架"开关（`SceneLayerVisibility.steel`，`STEEL-MERGED` 分桶 + `userData.eoSteel` 标注，界区围栏/地坪除外），进入 `unit` 层级默认关闭，返回上层自动恢复。
- 三级聚焦渲染（`unitZoneIsolation.ts`）：
  - `factory`：渲染全厂总图（`plant` 场景，透视相机），点击 `P3-气化装置` 代理盒进入装置层级。
  - `plant`：渲染气化装置 3D 图（`unit` 场景全貌，正交相机 `UNIT_CAMERA_PRESETS.overview`），六分区（左上制浆、左下磨煤、中上气化、中下闪蒸、右上变换、右下灰水）全部可见；点击其他分区设备直接进入对应单元。
  - `unit`：按 `selectedUnit` 分区隔离——`assignUnitZones` 按六分区包围盒为场景顶级对象标注 `userData.eoZone`，`mergeUnitStaticMeshes` 将分区透传到合并网格（公共容器按分区拆桶），`applySubSceneVisibility` 隐藏其他分区（地坪/道路/界区围栏等 `common` 分区保留），相机聚焦 `UNIT_ZONE_CAMERAS[selectedUnit]`（气化分区呈现气化炉 R1201 与洗气塔 T1301）。
  - 单元分区内隐藏其他分区时，跨分区管线中归属其他分区的管段随之隐藏，`common` 分区的长输管线（如氧气线）保持可见。
- Hover 高亮（`sceneEmphasis.ts`，随 hover 目标变化即时切换）：`factory` 层 hover `P3-气化装置` 代理盒/标牌时 `PlantHighlightManager` 整体提亮气化装置设备群并压暗其余厂区（`MaterialVariantCache` 高亮/压暗变体 + 背面轮廓壳）；`plant` 层 hover 设备按其分区（`userData.eoZone`）对整个分区材质应用高亮克隆；`unit` 层 hover 按 `resolveUnitPickInfo` 的设备位号只高亮该设备（气化炉 R1201 / 洗气塔 T1301 / 锁斗等）。装置与单元层级的高亮规格与总图一致（`MaterialVariantCache` 高亮变体：冷白提亮 + 弱发光，无橙色自发光；白色背面轮廓壳 `0xeaf8ff`）。高亮克隆材质继承原材质的 `clippingPlanes`，分区隔离截断状态下不会导致超界管线重现。装置层级与单元层级的画布拾取统一走 `unit` 场景（装置层级 hover 返回分区 id、单元层级返回设备位号），标牌 hover 经 `setHoveredTarget` 走同一高亮调度 `applySceneEmphasis`。

## 4. 性能策略

| 手段 | 实现 |
| --- | --- |
| 静态阴影烘焙 | `renderer.shadowMap.autoUpdate = false`，仅在可见性/检视变化时 `needsUpdate = true` |
| 静态几何合批 | `mergePlantStaticMeshes` 按 `(zoneId, layer, material.uuid)` 合并；`mergeUnitStaticMeshes` 按子装配/管线/钢构/辅件分桶（容器桶额外按 `eoZone` 分区拆键）；`factory` 总览目标 `drawCalls <= 150`（E2E 断言） |
| 拾取 | 分区代理盒 + 单 `Raycaster`；预警环/`noPick` 对象排除（`HAZARD_NAME_RE`）；装置/单元层级射线穿透扫描（`scanUnitHits`，上限 12 次命中）：合并网格不可解析时继续取其后第一个可解析设备，装置层级首个命中网格回退 `eoZone` 触发分区高亮 |
| 分辨率 | `pixelRatio <= 1.5` |
| 帧率 | 交互/聚焦动画全速；静置按 `IDLE_FRAME_INTERVAL_MS = 34`（约 30fps）；页面不可见（`visibilitychange`）暂停 |
| 日志 | 渲染循环内无 `console.log` |
| 显存回收 | `disposeTwinResources()`：移除 canvas、`controls.dispose()`、释放几何/材质/纹理、`renderer.dispose()` + `forceContextLoss()`；`dispose()` 幂等 |
