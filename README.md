# Process Early Warning System (`early-warning`)

> 所属独立仓库：`platform-early-warning`（挂载路径：`Platform.Modules/early-warning/`，默认分支：`main`）

**工艺过程智能预警系统（Process Early Warning System）** 是一款面向工业大屏驾驶舱的 **Vibe Coding（代码驱动）** 模块，定位为轻量、高性能、与平台原生 OPC 与预警能力深度集成的大屏展示与管理模块：

- **无低代码设计器、无外部资产树**：入口默认展示驾驶舱列表与基础管理页（`ScreenListPage`）；进入具体驾驶舱（`ScreenViewerPage`）后由大屏自包含空间导航、3D/2D 视图切换与分析面板。
- **全原生 Three.js 3D 数字孪生**：基于平台工作区 `three@^0.181.2` 模块化重构全厂 25 分区总图与水煤浆气化装置详图，零 `iframe`、零 `postMessage`、零外网 CDN。
- **现场数据与独立演示**：现场驾驶舱读取授权配置和 OPC 数据。独立 BAT 启动固定使用 Mock；配置了演示服务的 IIS 应用可在目录切换数据源。点位质量和服务器断线按各自影响范围处理。

---

## 快速启动（独立开发与预览）

用户操作步骤及无完整后端时的模拟数据演示，请参阅 [模拟数据使用手册](docs/manual/mock-data-user-guide.md)。

在 Windows 上单独克隆本仓库后，安装 Node.js/npm 和 PowerShell 7，双击 `start-mock-demo.bat` 即可启动 Mock 演示。首次启动会从 npm 安装缺失的依赖，需连接配置的 npm 包源；不需要其他平台仓库或平台服务。结束时双击 `stop-mock-demo.bat`。

---

## 常用构建与校验命令

以下命令均在 `Platform.Modules/early-warning/frontend` 目录下执行：

| 用途 | 命令 | 说明 |
| --- | --- | --- |
| TypeScript 类型检查 | `npm run typecheck` | 执行 `tsc --noEmit` 校验全量契约、组件与 3D 场景类型 |
| 独立克隆类型检查 | `npm run typecheck:standalone` | 在单仓校验前端类型 |
| 单元测试与静态不变量检查 | `npm test` | 运行 Vitest（`static-invariants`、`providers`、`challenger-probes`） |
| 端到端浏览器冒烟测试 | `npm run test:e2e` | 运行 Playwright `smoke.spec.ts`（需 `:8299` 与 `:5199` 联调） |
| IIS 静态部署产物 | `npm run build` | 在完整平台工作区构建独立 SPA |

---

## 设计文档索引

| 文档 | 内容摘要 |
| --- | --- |
| [01-architecture-overview.md](docs/01-architecture-overview.md) | 模块总体架构、目录结构、Figma 拆解组件化、CSS 作用域收敛、静态不变量与新大屏注册规范 |
| [02-data-contracts-and-opc-integration.md](docs/02-data-contracts-and-opc-integration.md) | 数据源契约（对齐 `OPC.Shared/TagValue.cs`）、分域切换、`points.ts` 原生绑定、500ms 双缓冲与故障隔离 |
| [03-mock-server-and-local-dev.md](docs/03-mock-server-and-local-dev.md) | Node ESM `mock-server` 架构、HTTP 与 SignalR WebSocket 接口表、Rsbuild 代理及故障注入测试指南 |
| [04-3d-engine-and-performance.md](docs/04-3d-engine-and-performance.md) | 原生 Three.js 场景拆解地图、`ITwinSceneController` 双向联动、P0 性能优化策略与显存生命周期管理 |
| [05-platform-infra-and-module-integration.md](docs/05-platform-infra-and-module-integration.md) | Shell 入口、IIS 部署、静默会话与数据源切换 |
| [06-data-source-inventory-and-platform-api-extension.md](docs/06-data-source-inventory-and-platform-api-extension.md) | 当前数据源清单、未接入的平台数据，以及接入平台 API 的契约扩展预案（待落地） |
| [07-unified-opc-parameter-bindings.md](docs/07-unified-opc-parameter-bindings.md) | 统一 OPC 参数绑定方案，涵盖前端声明、自动导表、Equipment 绑定和验收 |
| [SDD 规格目录](specs/README.md) | 按功能记录需求、实施计划、契约、任务和验收 |
