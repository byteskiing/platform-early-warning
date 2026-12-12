# 工艺预警驾驶舱架构

工艺预警模块管理驾驶舱目录、场景实例、点位配置与发布版本。现场和模拟共用[煤制烯烃驾驶舱](../frontend/src/screens/coal-to-olefins/CoalToOlefinsScreen.tsx)。用户从目录打开驾驶舱后，在全屏页面内从工厂总览进入装置、单元和设备。

## 从配置到画面

```mermaid
flowchart LR
    List["Shell 驾驶舱目录与数据配置"] --> API["EarlyWarning.Api"]
    Template["画面、场景类型与位置声明"] --> API
    API -->|"驾驶舱、草稿与版本"| DB["SQL Server"]
    API -->|"资产、参数目录与绑定批次"| Equipment
    API -->|"隐患与事件历史"| FA["Float Assistant"]
    API -->|"趋势"| OPC["OPC Gateway"]
    Viewer["现场驾驶舱"] -->|"运行配置、历史、隐患与通知"| API
    Viewer -->|"实时订阅"| OPC
    Demo["模拟驾驶舱"] --> Mock["本机 Mock Server"]
```

| 任务 | 入口 |
| --- | --- |
| 打开目录、配置页面或独立驾驶舱，排查登录和权限 | [平台路由与会话](05-platform-infra-and-module-integration.md) |
| 建立场景、换绑 Tag、导入点位表或回退 | [场景与 OPC 参数绑定](07-unified-opc-parameter-bindings.md) |
| 查询运行配置、排查点位质量或隐患刷新、生成客户端 | [数据源与后端接口](06-data-source-inventory-and-platform-api-extension.md) |
| 调整模型拾取、聚焦、渲染与资源释放 | [三维场景](04-3d-engine-and-performance.md) |
| 独立演示、准备离线依赖或模拟故障 | [Mock 使用手册](manual/mock-data-user-guide.md) |

## 开发驾驶舱

- **画面入口**　将组件放在 `frontend/src/screens/<screen-key>/`，实现 `RegisteredScreenProps`，在[注册表](../frontend/src/screens/registry.ts)按 `templateKey` 懒加载注册。[详情页](../frontend/src/pages/ScreenViewerPage.tsx)和[服务端模板目录](../backend/EarlyWarning.Application/ScreenTemplateCatalog.cs)当前都加载煤制烯烃模板。其他模板需要同时接入这两个入口。
- **业务参数**　开发者维护[卡片](../templates/coal-to-olefins.json)、[类型与参数](../templates/coal-to-olefins.scenes.json)和[模型位置](../templates/coal-to-olefins.positions.json)。同型设备共用类型，自动化工程师按[建站流程](../specs/003-code-driven-scenes/quickstart.md)配置每台设备的实例、资产、点位和投用范围。
- **组件数据**　[运行配置](../frontend/src/providers/screenRuntime.ts)把卡片、点位和问题交给 [Store](../frontend/src/stores/earlyWarningStore.ts)。组件按场景和参数读数，模型通过 `ITwinSceneController` 传递拾取与聚焦事件。模拟数据和故障逻辑集中在 [mock-server](../mock-server/)。
- **样式与依赖**　空间层级统一用 `factory`、`plant`、`unit`。煤制烯烃的 `cockpit.css` 规则限定在 `.ew-cockpit-root` 下，禁用全局覆盖和 `backdrop-filter`。`scene/` 单文件最多 450 行，`components/` 下 TSX 最多 350 行。独立入口只依赖本仓库及 npm 包，使用本地资产。具体检查见[静态约束测试](../frontend/tests/unit/static-invariants.test.ts)。

[构建与验证命令](../README.md#常用构建与校验命令) · [模块规格](../specs/README.md)
