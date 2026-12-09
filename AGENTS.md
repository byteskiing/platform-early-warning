# Early Warning 模块协作指引

## 仓库范围

- `platform-early-warning` 是独立 Git 仓库，默认分支为 `main`。在平台工作区中，先阅读根目录 `AGENTS.md`，再进入 `Platform.Modules/early-warning` 检查 Git 状态、搜索和修改模块文件。
- `frontend/` 维护工艺预警驾驶舱列表、驾驶舱页面和 Three.js 数字孪生。`mock-server/` 提供本地演示和测试所需的 HTTP、SignalR 与故障注入能力。Shell、网关、工作区登记和部署配置由平台根仓库维护。

## 驾驶舱和平台集成

- 新驾驶舱放在 `frontend/src/screens/<screen-key>/`，实现 `RegisteredScreenProps`，在 `frontend/src/screens/registry.ts` 中以 `templateKey` 懒加载注册。保留 `/early-warning` 列表入口和 `/early-warning/screens/:screenId` 详情入口。参见 [模块架构](docs/01-architecture-overview.md)。
- 保持 `earlyWarning` 联邦名及 `./Routes`、`./Navigation` 导出契约。平台模式通过 `frontend/rsbuild.config.mjs` 使用共享配置和单例依赖，独立演示通过 `frontend/rsbuild.standalone.config.mjs` 运行。模块代码通过公开的共享入口集成，避免直接引用 Shell 源码。参见 [平台集成](docs/05-platform-infra-and-module-integration.md)。
- 空间层级使用 `factory`、`plant`、`unit`。维持原生 Three.js 场景和本地资产，3D 与 React 通过 `ITwinSceneController` 交互。切到 2D 时暂停渲染，离开页面时停止渲染循环并释放 WebGL 资源，保持 `dispose()` 幂等。参见 [3D 引擎与性能](docs/04-3d-engine-and-performance.md)。
- 煤制烯烃驾驶舱的 `cockpit.css` 样式限定在 `.ew-cockpit-root`，避免全局样式和 `backdrop-filter`。该驾驶舱的 `scene/` 文件最多 450 行，`components/` 下的 TSX 文件最多 350 行。具体规则以 [静态不变量测试](frontend/tests/unit/static-invariants.test.ts) 为准。

## 数据源与 OPC

- 数据契约位于 `frontend/src/contracts/`。通过 `CompositeDataProvider` 独立切换 `opc`、`warning`、`agent` 三域，每个域只清理自己的状态，并防止切换前的回调或响应写入切换后的状态。新增或修改接口时核对 Mock 与真实 Provider 的契约。参见 [数据契约与 OPC 集成](docs/02-data-contracts-and-opc-integration.md)。
- 驾驶舱的资产和点位映射由各自的 `points.ts` 维护。煤制烯烃现场点表通过现有运行时覆盖机制配置，演示点表变更时同步核对 `mock-server/seedData.mjs`。
- OPC 断线按服务器隔离，点位质量异常按点位隔离。其他服务器、健康点位和 3D 交互继续运行。保留实时更新的按点合并和断线状态的即时提交。故障注入在本地 Mock 服务中验证。

## 本地验证

- 在 `frontend/` 运行 `npm run typecheck` 和 `npm test`，覆盖类型、Provider、Store 与静态不变量。行为变更应补充对应的回归用例。
- 需要浏览器调试或用户明确要求时，在平台工作区内从 `frontend/` 运行 `npm run test:e2e`。现有 Playwright 配置会启动 Mock 服务和前端开发服务器，需预留 `8299` 和 `5199` 端口。
- 独立 Mock 演示由 `mock-server/` 的 `npm run dev` 和 `frontend/` 的 `npm run dev:standalone` 启动。依赖安装、Windows 启停和故障注入步骤见 [本地开发说明](docs/03-mock-server-and-local-dev.md)及 [模拟数据使用手册](docs/manual/mock-data-user-guide.md)。
