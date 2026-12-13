# 工艺过程智能预警系统

`platform-early-warning` 是独立仓库，在平台工作区位于 `Platform.Modules/early-warning/`。Shell 承载驾驶舱目录和数据配置：场景实例、参数与点位、质检发布、版本。全屏驾驶舱以 Three.js 展示工厂、装置和单元，按已发布的配置读取 OPC 数据和隐患。

## Dashboard 多页驾驶舱

平台工作区还提供[煤制烯烃 Dashboard 试点](../dashboard/docs/canvas-cockpit/README.md)。该入口的页面、导航、资产和测点由 Dashboard 维护。EW 提供 [TwinScene 独立调试与 MF2 入口](docs/05-platform-infra-and-module-integration.md#独立调试与嵌入三维)，以及[按看板查询隐患、历史和订阅变更](docs/06-data-source-inventory-and-platform-api-extension.md#dashboard-驾驶舱)的接口。只需调试模型时可直接打开独立调试页。

Dashboard 入口通过看板 ID 读取当前已发布的资产范围。原 EW 屏继续按屏 ID 和生效版本运行，原列表、旧链接和跨屏隐患汇总仍可使用。下方独立演示适用于原 EW 屏。

## 快速启动

在 Windows x64 上准备 Node.js 24、PowerShell 7 和支持 WebGL 的浏览器。只需克隆本仓库即可使用独立演示。

**启动和停止脚本都会尝试结束占用 5199 和 8299 端口的进程树。** 确认两个端口空闲后，双击 `start-mock-demo.bat`。浏览器会打开[煤制烯烃驾驶舱](http://127.0.0.1:5199/early-warning/screens/coal-to-olefins)。结束时双击 `stop-mock-demo.bat`。离线依赖、平台内模拟和故障注入见 [Mock 使用手册](docs/manual/mock-data-user-guide.md)。

## 文档导航

| 任务 | 文档 |
| --- | --- |
| 了解模块边界，开发驾驶舱 | [模块架构](docs/01-architecture-overview.md) · [三维场景与性能](docs/04-3d-engine-and-performance.md) |
| 接入 Shell 和后端服务 | [平台入口与会话](docs/05-platform-infra-and-module-integration.md) · [数据源与后端接口](docs/06-data-source-inventory-and-platform-api-extension.md) |
| 离线设计新驾驶舱、人工填表和 AI 辅助 | [标准设计包](design/coal-to-olefins/README.md) · [设计输入单](design/coal-to-olefins/INPUT.md) · [0802 设计质检](design/coal-to-olefins/validation/设计质检报告.md) |
| 建站、发布场景、换绑点位和回退 | [场景与 OPC 参数绑定](docs/07-unified-opc-parameter-bindings.md) · [多设备建站](specs/003-code-driven-scenes/quickstart.md) · [0802 样板](resource/0802-demo/README.md) |
| 核对业务需求与验收范围 | [规格目录](specs/README.md) |

## 常用构建与校验命令

以下命令在 `frontend/` 目录执行。后端构建与客户端生成见[开发与接入](docs/06-data-source-inventory-and-platform-api-extension.md#开发与接入)。

| 用途 | 命令 |
| --- | --- |
| 平台工作区类型检查 | `npm run typecheck` |
| 独立克隆类型检查 | `npm run typecheck:standalone` |
| 前端单元测试与 Mock Server 测试 | `npm test` |
| [独立克隆回归测试](docs/manual/mock-data-user-guide.md#独立克隆回归测试) | `npm run test:standalone` |
| 平台页面与集成测试 | `npm run test:platform` |
| 平台工作区 Playwright 调试 | `npm run test:e2e` |
| 构建 MF2 目录及独立 SPA | `npm run build` |
