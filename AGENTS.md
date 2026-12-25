# Early Warning（工艺过程智能预警系统）

遵循[平台公共规则](../../AGENTS.md)。

- `frontend/` 维护工艺过程智能预警系统驾驶舱列表、驾驶舱页面和 Three.js 数字孪生。Shell、网关、工作区登记和部署配置由平台根仓库维护。

## 驾驶舱和平台集成

- 驾驶舱配置功能不等待画面设计冻结，画面从配置产出的草稿点位出发迭代。配置页相关任务直接实施，不以离线设计包审查或 P4 冻结为前置。见[规格 003 总纲](specs/003-code-driven-scenes/spec.md#总纲)。
- 新驾驶舱放在 `frontend/src/screens/<screen-key>/`，实现 `RegisteredScreenProps`，在 `frontend/src/screens/registry.ts` 中以 `templateKey` 懒加载注册。保留 `/early-warning` 列表入口和 `/early-warning/screens/:screenId` 详情入口。参见 [模块架构](docs/01-architecture-overview.md)。
- 平台模式通过 MF2 将驾驶舱列表挂到 Shell。驾驶舱、OPC 绑定和 `/early-warning/auth/*`、`/early-warning/signed-out` 回调由独立 IIS 应用提供，并复用平台统一 OIDC 认证栈（`@shell-shared/stores/auth.store` + `StandaloneAuthGate`）。参见 [平台集成](docs/05-platform-infra-and-module-integration.md)。
- 空间层级使用 `factory`、`plant`、`unit`。维持原生 Three.js 场景和本地资产，3D 与 React 通过 `ITwinSceneController` 交互。切到 2D 时暂停渲染，离开页面时停止渲染循环并释放 WebGL 资源，保持 `dispose()` 幂等。参见 [3D 引擎与性能](docs/04-3d-engine-and-performance.md)。
- 煤制烯烃驾驶舱的 `cockpit.css` 样式限定在 `.ew-cockpit-root`，避免全局样式和 `backdrop-filter`。该驾驶舱的 `scene/` 文件最多 450 行，`components/` 下的 TSX 文件最多 350 行。具体规则以 [静态不变量测试](frontend/tests/unit/static-invariants.test.ts) 为准。

## 数据源与 OPC

- 驾驶舱按平台 API 返回的生效配置订阅点位，未绑定或异常时显示实际状态。参见 [数据源与后端调用](docs/06-data-source-inventory-and-platform-api-extension.md)。
- OPC 故障期间保持 3D 交互。实时更新按点合并，断线状态立即提交；浏览器链路瞬断除外——宽限期内保留上次读数，超时才按断线展示。宽限期见 [compositeDataProvider](frontend/src/providers/compositeDataProvider.ts) 的 `TRANSPORT_FAULT_GRACE_MS`。

## 隐患投影与实时通知

- 智慧导航系统（Float Assistant）拥有隐患状态和历史。快照、事件历史与实时订阅共用生效版本的场景资产范围（`HazardProjection`），只读取已绑定场景资产的准确 ID，不保存另一份隐患状态。
- Float Assistant 提交隐患变更后经 RabbitMQ `HazardChangedV1` 通知本模块，`HazardsHub` 提醒匹配的画面版本重新读取。消息只决定刷新时机，不修改隐患状态。发送前按订阅者授权复验画面读取权限。
- 前端收到通知后重读列表并从首页重建已打开的历史，保留 30 秒轮询和窗口聚焦刷新作为兜底。通知通道故障不影响 OPC 订阅和 HTTP 读取。

## 本地验证

- 在 `frontend/` 运行 `npm run typecheck` 和 `npm test`，覆盖类型、Provider、Store 与静态不变量。
- 浏览器测试从 `frontend/` 运行 `npm run test:e2e`。Playwright 默认连接本地平台网关（`https://localhost`，可通过 `EARLY_WARNING_E2E_URL` 覆盖）。
