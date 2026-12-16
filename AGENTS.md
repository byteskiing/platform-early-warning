# Early Warning 模块协作指引

## 仓库范围

- `platform-early-warning` 是独立 Git 仓库，默认分支为 `main`。在平台工作区中，先阅读根目录 `AGENTS.md`，再进入 `Platform.Modules/early-warning` 检查 Git 状态、搜索和修改模块文件。
- `frontend/` 维护工艺预警驾驶舱列表、驾驶舱页面和 Three.js 数字孪生。`mock-server/` 提供本地演示和测试所需的 HTTP、SignalR 与故障注入能力。Shell、网关、工作区登记和部署配置由平台根仓库维护。

## 驾驶舱和平台集成

- 驾驶舱配置功能不等待画面设计冻结，画面从配置产出的草稿点位出发迭代。配置页相关任务直接实施，不以离线设计包审查或 P4 冻结为前置。见[规格 003 总纲](specs/003-code-driven-scenes/spec.md#总纲)。
- 新驾驶舱放在 `frontend/src/screens/<screen-key>/`，实现 `RegisteredScreenProps`，在 `frontend/src/screens/registry.ts` 中以 `templateKey` 懒加载注册。保留 `/early-warning` 列表入口和 `/early-warning/screens/:screenId` 详情入口。参见 [模块架构](docs/01-architecture-overview.md)。
- 平台模式通过 MF2 将驾驶舱列表挂到 Shell。驾驶舱、OPC 绑定和 `/early-warning/auth/*`、`/early-warning/signed-out` 回调由独立 IIS 应用提供，并复用平台统一 OIDC 认证栈（`@shell-shared/stores/auth.store` + `StandaloneAuthGate`）。参见 [平台集成](docs/05-platform-infra-and-module-integration.md)。
- 空间层级使用 `factory`、`plant`、`unit`。维持原生 Three.js 场景和本地资产，3D 与 React 通过 `ITwinSceneController` 交互。切到 2D 时暂停渲染，离开页面时停止渲染循环并释放 WebGL 资源，保持 `dispose()` 幂等。参见 [3D 引擎与性能](docs/04-3d-engine-and-performance.md)。
- 煤制烯烃驾驶舱的 `cockpit.css` 样式限定在 `.ew-cockpit-root`，避免全局样式和 `backdrop-filter`。该驾驶舱的 `scene/` 文件最多 450 行，`components/` 下的 TSX 文件最多 350 行。具体规则以 [静态不变量测试](frontend/tests/unit/static-invariants.test.ts) 为准。

## 数据源与 OPC

- 平台默认使用现场数据，按 API 返回的生效配置订阅点位。需要在 IIS 或本地平台模式下使用模拟数据时，启动本机 `start-mock-server.bat`（`127.0.0.1:8299`）并切换到 `?source=mock`。模拟数据和故障逻辑统一在 `mock-server/` 维护。参见 [数据源与后端调用](docs/06-data-source-inventory-and-platform-api-extension.md)。
- OPC 断线按服务器隔离，点位质量异常按点位隔离。其他服务器、健康点位和 3D 交互继续运行。保留实时更新的按点合并和断线状态的即时提交。故障注入在本地 Mock 服务中验证。

## 隐患投影与实时通知

- Float Assistant 拥有隐患状态和历史。快照、事件历史与实时订阅共用生效版本的场景资产范围（`HazardProjection`），只读取已绑定场景资产的准确 ID，不保存另一份隐患状态。
- Float Assistant 提交隐患变更后经 RabbitMQ `HazardChangedV1` 通知本模块，`HazardsHub` 提醒匹配的画面版本重新读取。消息只决定刷新时机，不修改隐患状态。发送前按订阅者授权复验画面读取权限。
- 前端收到通知后重读列表并从首页重建已打开的历史，保留 30 秒轮询和窗口聚焦刷新作为兜底。通知通道故障不影响 OPC 订阅和 HTTP 读取。现场模式不提供模拟诊断与隐患演练入口。

## 本地验证

- 在 `frontend/` 运行 `npm run typecheck` 和 `npm test`，覆盖类型、Provider、Store 与静态不变量。行为变更应补充对应的回归用例。
- 需要浏览器调试或用户明确要求时，在平台工作区内从 `frontend/` 运行 `npm run test:e2e`。Playwright 默认连接本地平台网关（`https://localhost`，可通过 `EARLY_WARNING_E2E_URL` 覆盖）并启动本机 Mock 服务（端口 `8299`）。
- 平台内模拟数据由 `start-mock-server.bat` 启动、`stop-mock-server.bat` 停止。故障注入步骤见 [模拟数据使用手册](docs/manual/mock-data-user-guide.md)。
