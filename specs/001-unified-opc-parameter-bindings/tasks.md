# 统一 OPC 参数绑定与 Mock 分批接入任务

输入为 [规格](spec.md)、[实施计划](plan.md)、[数据模型](data-model.md)、[接口契约](contracts/bindings.md) 和 [验收手册](quickstart.md)。以下任务用于实施阶段。

路径默认相对于 `Platform.Modules/early-warning`。`[Equipment]`、`[平台]` 标记各自的独立 Git 仓库。带 `[P]` 的任务在其前置完成后可对不同文件并行实施。

## 阶段 1 · 基线与依赖

- [x] T001 核对 Early Warning、Equipment 和平台根三个仓库的 Git 状态、适用指引和发布依赖，记录到 `specs/001-unified-opc-parameter-bindings/research.md`（FR-003、FR-017）。
- [x] T002 记录 `frontend/src/screens/coal-to-olefins/CoalToOlefinsScreen.tsx` 的 3D 与 2D、空间层级、仪表、操作抽屉和分析交互基线，核实 `frontend/tests/e2e/smoke.spec.ts` 的 8299 依赖（FR-001、FR-010、FR-016）。

## 阶段 2 · 共享基础

- [x] T003 [P] 在 `templates/coal-to-olefins.json` 建立卡片、场景、区域和来源声明。在 `backend/EarlyWarning.Application/ScreenTemplateCatalog.cs` 建立校验及版本投影，覆盖同点多卡及需要导出的设备详情引用（FR-001、FR-002、FR-004）。
- [x] T004 [P] 在 `frontend/src/contracts/data-source.contract.ts` 增加逻辑引用、来源、页面上下文、绑定及运行状态契约（FR-001、FR-012、FR-014）。
- [x] T005 在 `backend/EarlyWarning.Domain/ScreenBindings.cs`、`backend/EarlyWarning.Application/ScreenService.cs` 和 `backend/EarlyWarning.Infrastructure/Persistence/ScreenStore.cs` 扩展生效场景的参数模板关联及校验，保留场景、隐患和显示设置的画面版本（FR-003、FR-015、FR-017）。

## 阶段 3 · US1 真实炉温试点（P1）

独立验收用 `R1201 / GASIFIER_TEMP`。原画面从同一导出行完成 A 到 B 的实时和历史切换。

- [x] T006 [US1] [Equipment] 在 `backend/Equipment.Domain/Entities/ParameterCatalog.cs`、`backend/Equipment.Infrastructure/Data/EquipmentDbContext.cs` 及 `backend/Equipment.Infrastructure/Migrations/` 增加待应用批次和回执的 schema，按数据模型使用唯一 `batchId` 和带版本的行差异（FR-003、FR-006、FR-007）。
- [x] T007 [US1] [Equipment] 在 `backend/Equipment.Application/DTOs/ParameterCatalogDtos.cs` 和 `backend/Equipment.Infrastructure/Services/ParameterCatalogService.cs` 实现分资产和模板的批量解析，返回未绑定定义及逐项问题（FR-003、FR-004、FR-015）。
- [x] T008 [US1] [Equipment] 在 `backend/Equipment.Infrastructure/Services/ParameterCatalogService.cs` 实现单事务逐行合并、版本复验与回执写入，已提交批次重试返回原结果（FR-005、FR-006、FR-007）。
- [x] T009 [US1] [Equipment] 在 `backend/Equipment.Api/Controllers/ParameterCatalogController.cs` 与 `backend/Equipment.Api/Services/AssetScopeAccess.cs` 接入逐项读授权、批次预览及应用权限校验（FR-005、FR-006、FR-015）。
- [x] T010 [US1] 在 `backend/EarlyWarning.Infrastructure/Sources/PlatformReaders.cs` 与 `backend/EarlyWarning.Application/Ports.cs` 接入 Equipment 批量解析和绑定提交，传递调用者权限上下文（FR-003、FR-005、FR-015）。
- [x] T011 [US1] 在 `backend/EarlyWarning.Application/CockpitQueries.cs`、`backend/EarlyWarning.Application/DataContracts.cs` 和 `backend/EarlyWarning.Api/Controllers/ScreensController.cs` 投影真实运行清单和逐点问题。按当前参数引用和版本验权并查询历史（FR-002、FR-008、FR-009、FR-015）。
- [x] T012 [US1] 在 `backend/EarlyWarning.Infrastructure/Import/BindingWorkbook.cs` 与 `backend/EarlyWarning.Api/Controllers/BindingsController.cs` 接入独立的 OPC 导表、预览和应用接口，按 [工作簿约束](contracts/bindings.md#导出工作簿和应用) 生成行并验证版本。现有场景与隐患草稿继续走画面入口（FR-004、FR-005、FR-006、FR-017）。
- [x] T013 [US1] 按 `nswag.json` 离线生成客户端，在 `frontend/src/pages/OpcBindingsPage.tsx`、`frontend/src/pages/ScreenListPage.tsx` 和 `frontend/src/EarlyWarningModule.tsx` 接入选场景、下载、预览及应用入口（FR-004、FR-005、FR-006、FR-015）。
- [x] T014 [US1] 在 `frontend/src/pages/ScreenViewerPage.tsx` 和 `frontend/src/screens/coal-to-olefins/CoalToOlefinsScreen.tsx` 统一完整版数据入口。`frontend/src/screens/coal-to-olefins/components/LeftOperationsPanel.tsx`、`frontend/src/screens/coal-to-olefins/components/PlantOperationsPanel.tsx` 与 `frontend/src/screens/coal-to-olefins/components/EquipmentOpcDrawer.tsx` 按逻辑引用消费实际数据（FR-001、FR-002、FR-008、FR-009）。
- [x] T015 [US1] 在 `frontend/src/providers/compositeDataProvider.ts`、`frontend/src/providers/realOpcProvider.ts` 和 `frontend/src/stores/earlyWarningStore.ts` 接入按需订阅、可见页面配置刷新、差量换绑和旧回调清理（FR-008、FR-009、FR-014、FR-016）。
- [x] T016 [US1] [Equipment] 在 `tests/Equipment.Api.Tests/ParameterCatalogControllerTests.cs` 和 `tests/Equipment.Api.Tests/ParameterCatalogServiceTests.cs` 验证参数归属、不同资产同键、批次校验、原子提交和权限（FR-003、FR-005、FR-006、FR-015）。
- [x] T017 [US1] 在 `backend/EarlyWarning.Tests/CockpitDataTests.cs` 验证同源声明的工作簿去重、预览无写入、应用后运行配置切换以及旧历史丢弃（FR-002、FR-004、FR-006、FR-008）。
- [x] T018 [US1] 在 `frontend/tests/unit/providers.test.ts` 验证同一张炉温卡在 Tag 变化后使用新实时和历史引用，未绑定或坏质量返回正确状态（FR-008、FR-009、FR-014、FR-016）。

## 阶段 4 · US2 完整内置 Demo（P1）

独立验收通过 `npm run dev:standalone` 与 IIS 演示静态产物进行。使用原版画面及模拟数据，额外 Mock 进程数为零。

- [x] T019 [P] [US2] 将浏览器可用的模拟种子、点位、波形、历史与故障注入迁入 `mock/index.ts`、`mock/seedData.ts`、`mock/mockPoints.ts`、`mock/opcSimulator.ts` 与 `mock/faultInjector.ts`（FR-010、FR-011、FR-016）。
- [x] T020 [US2] 将 `frontend/src/screens/coal-to-olefins/` 中的演示初值、固定历史、隐患与智能体叙事迁至 Mock 数据。保留原画面组件、布局和已支持的演示交互（FR-001、FR-009、FR-010、FR-011）。
- [x] T021 [US2] 在 `frontend/src/providers/mockBridge.ts`、`frontend/src/providers/mockDataProvider.ts` 与 `frontend/src/providers/runtimeConfig.ts` 连接内存 Provider，保证独立 Demo 使用同源模板和本地画面上下文（FR-010、FR-011、FR-014）。
- [ ] T022 [US2] 在 `frontend/rsbuild.config.mjs` 与 `frontend/rsbuild.standalone.config.mjs` 分离正式与演示构建。在 `start-mock-demo.bat` 与 `mock-demo.ps1`接入单前端启动，旧运行依赖待故障用例迁完后移除（FR-010、FR-011）。
- [x] T023 [US2] 在 `frontend/tests/unit/static-invariants.test.ts` 与 `frontend/tests/unit/runtime-config-build.test.ts` 加入唯一导入桥、独立运行、正式构建剔除演示数据及故障入口的回归检查（FR-001、FR-010、FR-011）。

## 阶段 5 · US3 联调逐域、逐点接入（P1）

独立验收在真实驾驶舱显示真实炉温与模拟智能体。应用 Tag 后联调占位切真实，断线等故障保持真实状态。

- [x] T024 [US3] 在 `frontend/src/providers/compositeDataProvider.ts` 与 `frontend/src/providers/runtimeConfig.ts` 实现集中域配置、真实画面上下文依赖和站点能力入口。目录请求不再借用 OPC 模式选择（FR-012、FR-014、FR-015）。
- [ ] T025 [US3] 在 `frontend/src/providers/platformScreens.ts` 和 `frontend/src/screens/coal-to-olefins/CoalToOlefinsScreen.tsx` 接入真实隐患及事件读取、演示智能体来源标识与真实域未接入状态（FR-001、FR-009、FR-012、FR-015）。
- [x] T026 [US3] 在 `frontend/src/providers/compositeDataProvider.ts` 与 `frontend/src/stores/earlyWarningStore.ts` 支持非生产显式未绑定占位及绑定成功后的差量切换，用来源和会话隔离相同编号与旧回调（FR-008、FR-013、FR-014、FR-016）。
- [x] T027 [US3] 在 `frontend/tests/unit/providers.test.ts` 验证绑定后的真实故障不会进入演示、同点实时历史使用同来源、同编号的状态及缓存隔离（FR-008、FR-009、FR-012、FR-013、FR-014）。
- [ ] T028 [US3] 在 `frontend/playwright.config.ts` 与 `frontend/tests/e2e/smoke.spec.ts` 迁移已有故障注入场景，使用浏览器 Demo 触发坏质量和断线。使用隔离 Gateway 校验真实 SignalR 授权、快照和重连（FR-010、FR-011、FR-015、FR-016）。

## 阶段 6 · US4 批次回退和既有数据（P2）

独立验收覆盖并发冲突、重复提交可追溯、分组回退及多画面共享参数的迁移。

- [x] T029 [US4] [Equipment] 在 `backend/Equipment.Infrastructure/Services/ParameterCatalogService.cs` 和 `backend/Equipment.Api/Controllers/ParameterCatalogController.cs` 增加批次查询与逆向预览，按已应用回执和当前行值复核变更（FR-006、FR-007、FR-015、FR-018）。
- [x] T030 [US4] 在 `backend/EarlyWarning.Api/Controllers/BindingsController.cs` 和 `frontend/src/pages/OpcBindingsPage.tsx` 接入批次回执、重试查询和预览回退。按画面上下文对批次重新验权（FR-007、FR-015、FR-018）。
- [x] T031 [US4] 在 `backend/EarlyWarning.Infrastructure/Persistence/ScreenStore.cs` 提供已有生效版本的只读迁移清单，在 `backend/EarlyWarning.Application/BindingManagement.cs` 退出旧 OPC 写入。按 `docs/07-unified-opc-parameter-bindings.md` 核对同值及冲突，实际数据操作按仓库规则单独执行（FR-003、FR-017）。
- [x] T032 [US4] [Equipment] 在 `tests/Equipment.Api.Tests/ParameterCatalogServiceTests.cs` 扩充版本冲突、回执重试和逆向应用测试，验证后续改绑不会被旧回退覆盖（FR-006、FR-007、FR-018）。
- [x] T033 [US4] 在 `backend/EarlyWarning.Tests/CockpitDataTests.cs` 验证既有绑定核对、旧路径退出、回退后的共享实例刷新及显示配置保留（FR-008、FR-017、FR-018）。

## 阶段 7 · 发布准备和收尾

- [x] T034 [平台] 在 `modules/module-manifest.json`、`utilities/DevStackLauncher/Deployment/generate-config-from-ports.ps1` 与 `utilities/DevStackLauncher/Deployment/windows-service-config.json` 登记并核对 EarlyWarning.Api 的发布配置。在 `utilities/DevStackLauncher/Deployment/Installer.Deployment.cs` 按产物设置演示入口（FR-010、FR-011、FR-017）。
- [ ] T035 联调故障验证及三环境验证通过后，从 `mock-server/`、`mock-demo.ps1`、前端构建和启动配置退役 8299 的运行依赖，同步更新 `AGENTS.md` 与 `docs/manual/mock-data-user-guide.md`（FR-010、FR-011、FR-016）。
- [ ] T036 使用 `./nswag.json` 和现有离线流程核对生成契约。在 Early Warning、Equipment 工作目录运行 [验收手册](quickstart.md) 的测试，跨仓后端改动从平台根构建 `UnifiedPlatform.slnx`（FR-006、FR-008、FR-015）。
- [ ] T037 执行 `specs/001-unified-opc-parameter-bindings/quickstart.md` 的三个场景，记录真实点位、版本、两类产物与故障隔离结果。按所属仓库查看最终 diff 和部署目录（FR-001、FR-004、FR-008、FR-010、FR-011、FR-013、FR-014、FR-016、FR-017、FR-018）。

## 依赖与验收追踪

- T003 与 T004 可分别推进，T005 搭建发布场景所需关系。
- US1 的 Equipment 实现先于对应真实调用联调。US2 的浏览器模拟核心可在基础契约冻结后与 Equipment 实现分别推进。接入完整版时共享文件按任务顺序合并。
- US3 依赖 US1 和 US2 的数据契约及 Provider。US4 的回执和回退依赖 US1 的原子批次，迁移上线依赖 US3 的来源隔离验证。
- 针对试点的最小交付是 US1 的真实炉温加 US2 的完整演示。后续按 US3 替换域或点位，再用 US4 验证发布与恢复。

| 成功标准 | 验证入口 |
| --- | --- |
| SC-001 | T017、T037 |
| SC-002 | T015、T018、T037 |
| SC-003 | T016、T017、T032 |
| SC-004 | T023、T028、T037 |
| SC-005 | T027、T037 |
| SC-006 | T018、T028、T037 |
| SC-007 | T031、T033、T037 |
