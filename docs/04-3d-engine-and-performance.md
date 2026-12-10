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

## 4. 性能策略

| 手段 | 实现 |
| --- | --- |
| 静态阴影烘焙 | `renderer.shadowMap.autoUpdate = false`，仅在可见性/检视变化时 `needsUpdate = true` |
| 静态几何合批 | `mergePlantStaticMeshes` 按 `(zoneId, layer, material.uuid)` 合并；`mergeUnitStaticMeshes` 按子装配/管线/钢构/辅件分桶；`factory` 总览目标 `drawCalls <= 150`（E2E 断言） |
| 拾取 | 分区代理盒 + 单 `Raycaster`，排除预警环和 `noPick` 对象。拖动时暂停悬停拾取，释放后恢复。点击独立拾取 |
| 分辨率 | `pixelRatio <= 1.5` |
| 帧率 | 交互和聚焦动画按屏幕刷新节奏渲染；静置按连续的 30 FPS 时间点调度；页面不可见（`visibilitychange`）时暂停 |
| 渲染统计 | 3D 画布左下角显示 FPS。统计直接更新读数、浏览器诊断信息和驾驶舱的 `data-*` 属性 |
| 日志 | 渲染循环内无 `console.log` |
| 显存回收 | `disposeTwinResources()`：移除 canvas、`controls.dispose()`、释放几何/材质/纹理、`renderer.dispose()` + `forceContextLoss()`；`dispose()` 幂等 |
