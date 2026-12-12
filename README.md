# Process Early Warning System (`early-warning`)

> 所属独立仓库：`platform-early-warning`（挂载路径：`Platform.Modules/early-warning/`，默认分支：`main`）

**工艺过程智能预警系统（Process Early Warning System）** 是一款面向工业大屏驾驶舱的 **Vibe Coding（代码驱动）** 模块，定位为轻量、高性能、与平台原生 OPC 与预警能力深度集成的大屏展示与管理模块：

- **无低代码设计器、无外部资产树**：入口默认展示驾驶舱列表与基础管理页（`ScreenListPage`）；进入具体驾驶舱（`ScreenViewerPage`）后由大屏自包含空间导航、3D/2D 视图切换与分析面板。
- **全原生 Three.js 3D 数字孪生**：基于平台工作区 `three@^0.181.2` 模块化重构全厂 25 分区总图与水煤浆气化装置详图，零 `iframe`、零 `postMessage`、零外网 CDN。
- **现场数据与独立演示**：现场驾驶舱读取授权配置和 OPC 数据。独立 BAT 启动使用完整 Mock。平台开发可为指定未绑定点启用模拟值和历史。点位质量和服务器断线按各自影响范围处理。

---

## 快速启动（独立开发与预览）

开发驾驶舱前端只需克隆 `platform-early-warning`。无需平台根仓库权限、Shell、登录服务或现场 OPC。

1. 在 Windows x64 上准备 Node.js 24（含 npm）、PowerShell 7 和 Edge 或 Chrome。
2. 双击仓库根目录的 `start-mock-demo.bat`。首次启动会按锁文件自动安装依赖，离线环境见[模拟数据使用手册](docs/manual/mock-data-user-guide.md)。
3. 浏览器会直接打开[煤制烯烃驾驶舱](http://127.0.0.1:5199/early-warning/screens/coal-to-olefins)。确认顶部显示 **Mock 演示** 和 **系统运行中**，即可修改 `frontend/src/screens/coal-to-olefins/` 下的前端代码。
4. 结束时双击 `stop-mock-demo.bat`。

---

## 常用构建与校验命令

以下命令均在 `Platform.Modules/early-warning/frontend` 目录下执行：

| 用途 | 命令 | 说明 |
| --- | --- | --- |
| TypeScript 类型检查 | `npm run typecheck` | 执行 `tsc --noEmit` 校验全量契约、组件与 3D 场景类型 |
| 独立克隆类型检查 | `npm run typecheck:standalone` | 在单仓校验前端类型 |
| 单仓测试 | `npm test` | 运行前端 Vitest 和 Mock Server 测试 |
| 独立克隆启动测试 | `npm run test:standalone` | 在临时克隆中调用 BAT，验证驾驶舱直达、实时负荷、历史趋势和预警。先停止本机演示，或[指定备用端口](docs/manual/mock-data-user-guide.md#独立克隆回归测试) |
| 平台构建契约检查 | `npm run test:platform` | 在完整平台工作区运行 |
| 端到端浏览器冒烟测试 | `npm run test:e2e` | 运行 Playwright `smoke.spec.ts`（需 `:8299` 与 `:5199` 联调） |
| IIS 静态部署产物 | `npm run build` | 在完整平台工作区构建 MF2 驾驶舱列表及独立 SPA |

---

## 设计文档索引

新驾驶舱和多套同型装置见 [003 代码驱动的驾驶舱与多实例场景](specs/003-code-driven-scenes/spec.md)。开发者维护类型、业务参数和画面代码，自动化工程师按[多设备建站流程](specs/003-code-driven-scenes/quickstart.md)建立资产、模板、实例、点位和投用清单。

[0802 Demo 操作手册](resource/0802-demo/README.md)记录本机样板的准备、检查、发布和回退。原大屏布局与模型沿用。22 个实例覆盖 14 台设备，首批投用气化炉和洗涤塔。平台配置启用 3 个有采集依据的点，独立 Mock 展示 21 项。[核验记录](specs/003-code-driven-scenes/validation/0802.md)区分了绑定通过和现场实测。

| 文档 | 内容摘要 |
| --- | --- |
| [01-architecture-overview.md](docs/01-architecture-overview.md) | 模块总体架构、目录结构、Figma 拆解组件化、CSS 作用域收敛、静态不变量与新大屏注册规范 |
| [02-data-contracts-and-opc-integration.md](docs/02-data-contracts-and-opc-integration.md) | 数据源契约（对齐 `OPC.Shared/TagValue.cs`）、逐点来源、模型位置与实例选择、500ms 双缓冲与故障隔离 |
| [03-mock-server-and-local-dev.md](docs/03-mock-server-and-local-dev.md) | Node ESM `mock-server` 架构、HTTP 与 SignalR WebSocket 接口表、Rsbuild 代理及故障注入测试指南 |
| [04-3d-engine-and-performance.md](docs/04-3d-engine-and-performance.md) | 原生 Three.js 场景拆解地图、`ITwinSceneController` 双向联动、P0 性能优化策略与显存生命周期管理 |
| [05-platform-infra-and-module-integration.md](docs/05-platform-infra-and-module-integration.md) | Shell 入口、IIS 部署、静默会话与数据源切换 |
| [06-data-source-inventory-and-platform-api-extension.md](docs/06-data-source-inventory-and-platform-api-extension.md) | 当前数据源清单、未接入的平台数据，以及接入平台 API 的契约扩展预案（待落地） |
| [07-unified-opc-parameter-bindings.md](docs/07-unified-opc-parameter-bindings.md) | 统一 OPC 参数绑定方案，涵盖前端声明、自动导表、Equipment 绑定和验收 |
| [08-scene-asset-binding-current-state.md](docs/08-scene-asset-binding-current-state.md) | 场景、业务资产、采集归属和设备投用状态 |
| [SDD 规格目录](specs/README.md) | 按功能记录需求、实施计划、契约、任务和验收 |
