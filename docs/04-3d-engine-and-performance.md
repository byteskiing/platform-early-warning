# 煤制烯烃驾驶舱的三维场景

[CenterTwinStage](../frontend/src/screens/coal-to-olefins/components/CenterTwinStage.tsx) 挂载 [Three.js 控制器](../frontend/src/screens/coal-to-olefins/scene/TwinSceneController.ts)，通过 [ITwinSceneController](../frontend/src/contracts/scene-controller.contract.ts) 设置聚焦层级、悬停目标、预警高亮和图层。控制器向 React 回传分区选择、设备拾取、标牌坐标和渲染统计。

挂载时一次准备两套场景，避免首次切页时同步构建模型。工厂总图独立，装置和单元共用一套几何体。首次进入单元且启用设备标牌时才计算设备锚点。同一控制器内切回已访问层级时复用场景，卸载时统一释放。

从工厂总图进入时，首帧先绘制工厂总图，下一帧在同一 WebGL 上下文将装置总览裁剪到一个逻辑像素预热，避免双场景着色器编译与阴影贴图集中在首帧触发 GPU 超时。从装置或单元直接进入时跳过预热。

## 聚焦与拾取

| 层级 | 画面 | 交互 |
| --- | --- | --- |
| `factory` 工厂 | 透视相机展示全厂总图 | 射线命中[分区代理盒](../frontend/src/screens/coal-to-olefins/scene/plant/plantZoneRegistry.ts)。选择 `P3-气化装置` 进入装置，其余分区在总图中聚焦 |
| `plant` 装置 | 正交相机展示制浆、磨煤、气化、闪蒸、变换和灰水六个单元 | 悬停高亮分区，点击任意设备下钻进入该单元局部视图；参数抽屉只在单元层级打开 |
| `unit` 单元 | 按 `selectedUnit` 切换相机并隔离分区 | 悬停高亮单台设备，点击后打开[设备参数抽屉](../frontend/src/screens/coal-to-olefins/components/EquipmentOpcDrawer.tsx) |

- [分区隔离](../frontend/src/screens/coal-to-olefins/scene/units/gasification/unitZoneIsolation.ts)按包围盒标记 `eoZone`。合并网格时保留分区信息。进入单元后保留道路、地坪等公共设施，跨区管线和流向标记按当前分区裁剪。[高亮材质](../frontend/src/screens/coal-to-olefins/scene/core/sceneEmphasis.ts)继承裁剪面。
- [射线拾取](../frontend/src/screens/coal-to-olefins/scene/core/scenePicking.ts)排除预警环和 `noPick` 对象。装置和单元视图最多检查 12 个命中，跳过无法识别设备的合并网格。装置悬停优先使用首个命中的分区。
- 参数抽屉通过 `modelScenes` 定位[已投用实例](07-unified-opc-parameter-bindings.md)，只展示对应实例的参数、实时值和单位。缺值或质量异常时显示 `--`，悬停可查看原因。抽屉不请求历史数据。

## 渲染与释放

[渲染循环](../frontend/src/screens/coal-to-olefins/scene/core/sceneLoopAndCameras.ts)把像素比限制在 1.5 以内并按 WebGL `MAX_RENDERBUFFER_SIZE`（最高 3840px）约束画布缓冲尺寸。交互和聚焦动画跟随浏览器刷新，静置时按 30 帧/秒调度。控制器投影标牌坐标，[标牌组件](../frontend/src/screens/coal-to-olefins/components/ModelAgentMarkers.tsx)按帧更新位置。静态几何按分区、图层和材质合并，[浏览器冒烟测试](../frontend/tests/e2e/smoke.spec.ts)要求全厂总览 `0 < drawCalls ≤ 150`。

页面隐藏、内部视图切至 `2d` 或收到 `webglcontextlost` 时暂停 WebGL，恢复可见或触发 `webglcontextrestored` 后继续渲染；上下文超时未恢复时释放资源并提示切换至二维画面。卸载时 `dispose()` 停止动画循环、解绑事件，通过 [disposeTwinResources](../frontend/src/screens/coal-to-olefins/scene/core/sceneStateSync.ts) 移除画布，释放控制器、几何、材质、纹理和 WebGL 上下文。重复调用不会再次释放。
