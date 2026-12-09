# Process Early Warning System (`early-warning`)

> 所属独立仓库：`platform-early-warning`（挂载路径：`Platform.Modules/early-warning/`，默认分支：`main`）

**工艺过程智能预警系统（Process Early Warning System）** 是一款面向工业大屏驾驶舱的 **Vibe Coding（代码驱动）** 模块，定位为轻量、高性能、与平台原生 OPC 与预警能力深度集成的大屏展示与管理模块：

- **无低代码设计器、无外部资产树**：入口默认展示驾驶舱列表与基础管理页（`ScreenListPage`）；进入具体驾驶舱（`ScreenViewerPage`）后由大屏自包含空间导航、3D/2D 视图切换与分析面板。
- **全原生 Three.js 3D 数字孪生**：基于平台工作区 `three@^0.181.2` 模块化重构全厂 25 分区总图与水煤浆气化装置详图，零 `iframe`、零 `postMessage`、零外网 CDN。
- **分域可切换数据源与 OPC 故障隔离**：通过独立契约锁死 `opc` / `warning` / `agent` 三域接口，支持开发期全 Mock 验证与上线期真 OPC（`OPC.Gateway`）并行切换，且严格隔离单点质量与单 OPC Server 断线故障。

---

## 快速启动（独立开发与预览）

用户操作步骤及无完整后端时的模拟数据演示，请参阅 [模拟数据使用手册](docs/manual/mock-data-user-guide.md)。

在 Windows 上单独克隆本仓库后，安装 Node.js/npm 和 PowerShell 7，双击 `start-mock-demo.bat` 即可启动 Mock 演示。首次启动会从 npm 安装缺失的依赖，需连接配置的 npm 包源；不需要其他平台仓库或平台服务。结束时双击 `stop-mock-demo.bat`。

也可以分别安装依赖后手动启动：

```powershell
# 终端 1：启动 Node Mock 服务（http://127.0.0.1:8299）
cd mock-server
npm install --workspaces=false --legacy-peer-deps --ignore-scripts
node server.mjs

# 终端 2：启动独立模式前端（http://localhost:5199，默认三域指向 mock）
cd frontend
npm install --workspaces=false --legacy-peer-deps --ignore-scripts
npm run dev:standalone
```

---

## 常用构建与校验命令

以下命令均在 `Platform.Modules/early-warning/frontend` 目录下执行：

| 用途 | 命令 | 说明 |
| --- | --- | --- |
| TypeScript 类型检查 | `npm run typecheck` | 执行 `tsc --noEmit` 校验全量契约、组件与 3D 场景类型 |
| 独立克隆类型检查 | `npm run typecheck:standalone` | 校验演示代码；平台导航描述符需在完整工作区用 `typecheck` 校验 |
| 单元测试与静态不变量检查 | `npm test` | 运行 Vitest（`static-invariants`、`providers`、`challenger-probes`） |
| 端到端浏览器冒烟测试 | `npm run test:e2e` | 运行 Playwright `smoke.spec.ts`（需 `:8299` 与 `:5199` 联调） |
| 独立运行模式打包 | `npm run build:standalone` | 在完整平台工作区生成独立静态部署产物 |
| Module Federation 远程打包 | `npm run build` | 生成 MF 2.0 产物与 `dist/mf-manifest.json`（供 `shell` 挂载） |

---

## 设计文档索引

| 文档 | 内容摘要 |
| --- | --- |
| [01-architecture-overview.md](docs/01-architecture-overview.md) | 模块总体架构、目录结构、Figma 拆解组件化、CSS 作用域收敛、静态不变量与新大屏注册规范 |
| [02-data-contracts-and-opc-integration.md](docs/02-data-contracts-and-opc-integration.md) | 数据源契约（对齐 `OPC.Shared/TagValue.cs`）、分域切换、`points.ts` 原生绑定、500ms 双缓冲与故障隔离 |
| [03-mock-server-and-local-dev.md](docs/03-mock-server-and-local-dev.md) | Node ESM `mock-server` 架构、HTTP 与 SignalR WebSocket 接口表、Rsbuild 代理及故障注入测试指南 |
| [04-3d-engine-and-performance.md](docs/04-3d-engine-and-performance.md) | 原生 Three.js 场景拆解地图、`ITwinSceneController` 双向联动、P0 性能优化策略与显存生命周期管理 |
| [05-platform-infra-and-module-integration.md](docs/05-platform-infra-and-module-integration.md) | Rsbuild 2 + MF 2.0 构建集成、双 Chrome 策略、以及后续接入 `shell` / Gateway / 部署清单一览 |
| [06-data-source-inventory-and-platform-api-extension.md](docs/06-data-source-inventory-and-platform-api-extension.md) | 当前数据源清单、未接入的平台数据，以及接入平台 API 的契约扩展预案（待落地） |
