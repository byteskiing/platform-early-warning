# 设计决策与现状证据

本文记录选型依据，业务要求见 [spec.md](spec.md)。

| 决策 | 依据 | 对比选项与取舍 |
| --- | --- | --- |
| 一个画面模板提供声明，运行配置和导出共用需求集合 | 当前 `BindingWorkbook` 从固定点表读定义，`LeftOperationsPanel` 另从模拟 ID 读数。当前链路有两处需求来源。 [工作簿](../../backend/EarlyWarning.Infrastructure/Import/BindingWorkbook.cs) · [温度卡](../../frontend/src/screens/coal-to-olefins/components/LeftOperationsPanel.tsx) | 逐卡配置适合临时编辑，现场工作量会随卡片数增加。静态声明适合已有代码驱动页面，后台可以在页面未打开时导表。 |
| Equipment 保有真实 Tag 绑定权威 | 参数目录已有模板项、每个资产的绑定和物理 Tag 引用。现有保存按一个资产的完整项集合替换。 [模型](../../../equipment/backend/Equipment.Domain/Entities/ParameterCatalog.cs) · [绑定服务](../../../equipment/backend/Equipment.Infrastructure/Services/ParameterCatalogService.cs) | 在预警持久化一份 Tag 映射会形成第二个写入口。沿用 Equipment 的模型并增加按行合并的批次能力，可让其他消费者复用。 |
| 复用现有 Gateway 和用户授权的实时订阅 | Gateway 已能按 Tag ID 订阅和提供快照。Early Warning 已有按用户可读范围解析后查询历史的路径。 [OPC Hub](../../../core/Platform.OPC/OPC.Gateway/Hubs/OpcHub.cs) · [驾驶舱查询](../../backend/EarlyWarning.Application/CockpitQueries.cs) | 单独建采集服务会复制 DA 和 UA 连接、历史及隔离职责。现有 Gateway 已覆盖运行能力，本期补消费者的数据一致性。 |
| 完整版界面统一数据来源，演示内存化 | 当前 `ScreenViewerPage` 按 OPC 模式切换两套页面。三个模拟核心只使用本地模块及通用 JS。HTTP、WebSocket 和协议测试属于旧运行外壳。 [视图分流](../../frontend/src/pages/ScreenViewerPage.tsx) · [模拟器](../../mock-server/opcSimulator.mjs) · [浏览器测试配置](../../frontend/playwright.config.ts) | 独立 Node 服务可继续作为迁移期间的测试过渡，静态 IIS 和独立开发最终使用浏览器 Mock。以独立分包、构建排除和专属缓存保留来源边界。 |
| 显式联调占位及真实故障状态 | 实际绑定缺失和实时读失败的含义不同。同一点的历史和实时由同一来源解释。 | 无条件模拟回退会掩盖已接入点的断线和质量异常。联调占位只用于已明确选中的未绑定引用，真实绑定优先，演示范围可见。 |
| 利用现有版本戳加事务与批次回执 | Equipment 的 `UpdatedAt` 会按对象递增，可用于预览到应用的并发检查。 [版本戳](../../../equipment/backend/Equipment.Infrastructure/Data/EquipmentDbContext.cs) | 依次调用现有单设备保存端点，后续设备失败时会留下部分更新。Equipment 统一提交所有行和回执，预警场景版本独立发布。 |

依赖选择为现有 ClosedXML、平台认证与授权、Equipment 参数目录、SignalR、现有 React 视图和 NSwag 生成链。新增代码计划沿用仓库现有依赖。IIS 的路由与部署目标仍按 [平台集成现状](../../docs/07-unified-opc-parameter-bindings.md#8-实施和切换顺序) 核对。

## 实施基线（2026-12-10 记录）

仓库与分支：early-warning @ `feature/platform-integration`（规格与 docs/07 一并入库）、equipment @ `main`（实施前干净）、平台根 @ `master`（保留与本任务无关的 Shell rsbuild 改动）。SDD 文档、`docs/07-unified-opc-parameter-bindings.md` 随本特性提交。

规格与实落的差异：

| 任务 | 实落位置 | 原因 |
| --- | --- | --- |
| T007–T009、T029、T032 [Equipment] | 批次逻辑在新 partial 类 `ParameterCatalogServiceBatch.cs` 与新 `ParameterCatalogBatchController.cs` | `ParameterCatalogService.cs`/`ParameterCatalogController.cs` 已近行数上限，批次能力独立成文件 |
| T005 | `ScreenService.cs` 未改动；场景模板校验集中在 `BindingValidator.cs` | 保存/应用共用同一校验入口，`requireComplete` 仅在应用时要求全部模板场景 |
| T011 | runtime-config 维持 `ScreensController` 既有路由，由重写的 `CockpitQueries` 提供逐点投影与历史参考版本复核 | 端点契约不变，前端零迁移 |
| T014 | `LeftOperationsPanel`/`PlantOperationsPanel` 未改；关键点覆盖在 `CoalToOlefinsScreen` 一层完成（`runtime.applyToPoints`），`EquipmentOpcDrawer` 消费注入的 points | 覆盖一处即可让抽屉与面板同源，避免逐组件重复 |
| T015 | 订阅差量与页面刷新在新 hook `screenRuntime.ts`，`realOpcProvider.ts` 未改 | 换绑差量是页面级关注点，放 Provider 之上更可测 |
| T016 | 批次测试在新文件 `ParameterCatalogBatchServiceTests.cs`（8 例，LocalDB） | 与批次实现文件对应，原测试文件保持专注 |
| T021 | `mockDataProvider.ts` 删除；`mockBridge` 经 `early-warning-mock` 别名动态导入 | 生产构建靠别名把桥模块整体替换为 stub；实测裸说明符动态导入的别名在 rspack 生产构建不生效 |
| T022 | rsbuild 正式/独立配置已分离并实测生产剔除；`start-mock-demo.bat`/`mock-demo.ps1` 未改 | 8299 退役统一由 T035 三环境验证后执行 |
| T028 | e2e 已迁移至 `window.__ewMockControls__` 浏览器注入，playwright webServer 移除 8299 | 浏览器执行未跑（WebGL/本机环境），隔离 Gateway 的真实 SignalR 校验未执行 |

演示与真实隔离：`pointKeyIdentity = {equipCode小写}/{pointKey}`（参数键区分大小写）；批次 SourceContext 形如 `early-warning:screen={id:N};version={v}`，应用时与当前生效版本不一致返回 409；`referenceRevision` 在实时与历史两侧用同一公式计算并复核。
