# 统一 OPC 参数绑定与 Mock 分批接入实施计划

**分支** `feature/platform-integration` · **日期** 2026-12-09 · [需求规格](spec.md)

## 概要

让 `CoalToOlefinsScreen` 在现场、联调和演示共用呈现层。一次声明卡片依赖的业务参数，在服务器上投影为运行清单和现场点位工作簿。场景确定实际资产及参数模板，Equipment 持有真实 Tag 绑定，平台 OPC Gateway 负责采集和历史。浏览器 Mock 在模块内独立打包，通过同一个前端数据入口工作。首个验收点为 `R1201 / GASIFIER_TEMP`。

[现状与决策](research.md) · [数据模型](data-model.md) · [接口与文件契约](contracts/bindings.md) · [验收手册](quickstart.md) · [任务](tasks.md)

## 技术背景与模块约束

| 方面 | 约定 |
| --- | --- |
| 现有技术 | .NET 10、EF Core 与 SQL Server、ClosedXML、React TypeScript、React Query、Zustand、SignalR、Rsbuild 及 NSwag。保留原 3D 控制器和页面布局。 |
| Early Warning | 管理模板、场景、显示设置、运行投影、配置入口及工作簿。配置入口使用共享工作区布局，原大屏使用自己的布局。 |
| Equipment | 管理可读 Tag、参数目录、真实绑定和批次回执。复用已存在的资产作用域检查和版本戳。 |
| 平台发布 | 由平台根仓库处理服务目录、打包和 IIS 环境。现有 OPC Gateway 实时和历史接口供本模块消费。 |
| 隔离 | 来源、服务器、点位及画面会话分别处理。Gateway 继续隔离真实采集，消费者按单点呈现质量和时间。 |
| 持久化 | EF 迁移仅含 schema。已有真实绑定通过独立核对和操作流程迁移。生产迁移在平台部署第 2 阶段执行。 |
| 验证 | 层间变化按适用范围运行 .NET 构建和回归测试。SQL Server 集成测试在 Windows 的独立 LocalDB 测试库验证，前端运行类型检查、单测及构建。 |

Early Warning 当前没有独立 `.specify` 项目。SDD 使用平台现有的文档结构，模块及平台工作区的 `AGENTS.md` 为约束。两份指导中的当前双源切换方式和旧演示启动说明，由实现验收后随代码同步更新。 [模块指引](../../AGENTS.md) · [平台指引](../../../../AGENTS.md)

## 项目结构与职责

| Owning repository | 实施位置 |
| --- | --- |
| Early Warning | `templates/coal-to-olefins.json`、`backend/EarlyWarning.Domain/` 的场景模型、`backend/EarlyWarning.Application/` 的解析、`backend/EarlyWarning.Infrastructure/Import/` 的工作簿，以及 API 控制器和生成客户端。 |
| Early Warning | `frontend/src/screens/coal-to-olefins/` 为完整版界面，`frontend/src/providers/` 管理数据来源，`frontend/src/stores/` 管理按会话隔离的状态，平级 `mock/` 管理演示。 |
| Equipment | `Equipment.Domain` 与 `Equipment.Infrastructure` 管理参数绑定和批次，`ParameterCatalogController` 暴露经过授权的批量解析和提交。 |
| platform-home-st | 核对 `modules/module-manifest.json`、服务发布目录和 IIS 运行配置。当前有 Early Warning API 网关路由，根模块清单只登记前端发布目标，后端发布登记是上线条件。 [模块清单](../../../../modules/module-manifest.json) |

## 实施设计

### 同源声明和运行配置

将一份画面模板随 EarlyWarning.Api 打包，装载时校验场景、卡片 ID 和渲染类型。现场前端读取卡片清单和解析结果，独立演示前端随构建打包相同声明。沿用 `CoalToOlefinsScreen` 模板注册和原路由，将 `PlatformCockpit` 中已有的现场配置、历史、隐患读取接入同一个数据提供入口。验证完整版行为覆盖后，收敛页面入口。

使用场景的 `AssetId` 与 `ParameterTemplateId` 和卡片引用进行批量解析。运行配置按 `(sceneKey, parameterKey)` 索引，导表按实际 Equipment 参数实例汇总。导表、场景发布与真实运行各保留必要授权。现有画面草稿继续保存场景、隐患及显示设置，切换版本的 OPC 写入统一通过 Equipment。

### 导表、应用和历史

工作簿由同一版本的画面需求投影生成。EarlyWarning.Api 解析表结构和当前可导入范围，Equipment 在预览核对参数、实际范围、权限、旧值和目标 Tag。提交时核对模板与场景版本，确认过的实际 ID 在 Equipment 内原子合并并记录回执。预览后场景被调整，服务端按原批次上下文检查，实际提交不会用旧表去更新另一个资产。

采用现有按服务器隔离的实时通道。配置刷新后对订阅做差量调整，绑定标识改变时清理涉及的值与历史。真实历史按当前逻辑引用和版本验权，查询后复核 Tag 引用。配置刷新与实时采集是两条路径，大屏在可见时每 30 秒发起一次配置刷新，站内应用和页面重新获得焦点时触发刷新。

### 演示与联调

`CompositeDataProvider` 显式管理目录、OPC、隐患和智能体来源，真实数据域要求真实驾驶舱上下文。页面按已解析来源展示，现场错误保留错误状态。联调只有在服务确认未绑定且被选为占位的点使用模拟值和模拟历史。模式切换有效期、收尾处理和缓存键按来源及驾驶舱会话隔离。

将模拟器、假点位表、模拟隐患和智能体运行状态迁至平级 `mock/`。只允许 `frontend/src/providers/mockBridge.ts` 动态加载。可选择包含独立 Mock 分包的演示产物或剔除 Mock 的正式产物。验证独立 dev、平台 dev 及 IIS 演示并迁移故障测试后，退役 8299 Mock 服务运行依赖。根仓库的 IIS 开关、启动脚本调整及发布登记按其仓库规则处理。

### 切换与恢复

核对已有生效配置对应的场景、实际 Tag 与设备参数实例。相同值复用，冲突形成可核对列表，独立操作批准后补齐目标绑定。切换在同一版本停止 Early Warning 的 OPC Tag 写入。画面结构版本回退与参数批次回退分别按所属服务执行，批次恢复时依据已应用回执核验当前行。

## 实施顺序和验收门槛

1. **基础** 固定完整版行为基线、场景和模板契约、统一 Provider 上下文及来源标识。
2. **US1 真实试点** 增加 Equipment 批次与解析能力，完成炉温行从声明到导表、应用、实时及历史切换。
3. **US2 完整演示** 浏览器 Mock 接入统一视图。独立前端与 IIS Demo 验证完整界面及故障行为。
4. **US3 渐进联调** 按域启用真实来源，加上受控的未绑定占位与同点实时历史切换。正式产物检查来源及导出边界。
5. **US4 维护及上线** 核验并发、重试、回退和既有数据切换，按所属仓库补齐发布登记、部署验证和操作说明。

开发门槛为 `US1` 和 `US2` 都可独立验收。移除旧演示运行依赖须等 `US3` 的来源及故障验证通过。真实发布须满足 `US4`、后端目标登记及选定范围的数据库迁移验证。细节见 [任务清单](tasks.md)。
