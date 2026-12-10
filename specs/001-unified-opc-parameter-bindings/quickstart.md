# 实施后的验收手册

[需求规格](spec.md) · [任务清单](tasks.md) · [接口与文件契约](contracts/bindings.md)

## 准备

- 使用 Windows 平台测试环境，准备 EarlyWarning.Api、Equipment.Api、Auth 和 OPC Gateway，以及有权读取与编辑试点资产的测试用户。
- 在 Equipment 建立试点资产和气化炉参数模板。让同一资产有可读且单位一致的测试 Tag A、B，模拟编号可故意与真实编号相同以验证隔离。
- 创建试点驾驶舱，发布 `R1201` 的资产和参数模板关系。配置完整画面模板中的炉温卡、设备详情和趋势引用 `GASIFIER_TEMP`。
- 准备平台开发的 Mock 点位清单，允许一个未绑定点占位。准备独立离线 Demo 和正式现场产物。

## 场景 1 · 真实参数一行导入和改绑

1. 打开驾驶舱「OPC 点位」并下载模板。确认炉温只出现一行，资产、单位和参数键已填。为另一台设备使用同一个键时出现第二行。
2. 填写 Tag A 并上传预览。打开驾驶舱确认预览阶段的实时配置不变。应用后确认数字、设备详情和有效历史均来自 A。
3. 重新导出并把同一行改为 Tag B。应用后刷新运行配置，在持续可见的大屏观察下一次刷新发起不超过 30 秒。新值和趋势均来自 B，延迟的旧值和旧历史没有进入新视图。
4. 用过期模板、越界 Tag、单位错误和未经授权的用户提交预览或应用。核对实际绑定保持上一版本，错误可定位并且越权信息不可见。

覆盖 `SC-001`、`SC-002`、`SC-003` 和 `SC-007` 的资产区分部分。

## 场景 2 · 同一完整画面的 Demo 和 Hybrid

1. 使用 `start-mock-demo.bat` 启动前端和 Mock Server。在无平台服务的环境中验收完整版 3D、数值、历史、隐患和智能体演示。在空缓存单仓先恢复离线依赖，再重复同一场景。
2. 启动平台联调，验证真实目录、炉温与隐患读取。保持 Gateway 订阅跨过至少两次授权续期，并通过 Early Warning API 验证真实历史。选中的未绑定点允许演示占位，应用真实绑定后实时和历史同时切换。
3. 断开该真实 Tag 或服务器，再测试坏质量、无历史和权限变化。对应值或曲线展示真实状态，其他健康点及 3D 操作继续。用两台测试服务器及同服务器内的坏点场景复核。
4. 打开不同画面并分别启动独立与平台入口，检查同编号的真实和模拟值、服务器状态、历史及晚到回调均不会混用。检查正式产物关闭演示入口并剔除模拟模块。

覆盖 `SC-004`、`SC-005` 和 `SC-006`。

## 场景 3 · 一批提交、重试和回退

1. 用不同模板的两个资产生成批次，分别构造无效行和预览后并发编辑。检查整个批次的绑定改动数为零及冲突提示。另行验证旧工作簿上传及越权预览的批次入库数为零。
2. 应用有效批次后以同一个 `batchId` 查询、重试和并发重试，回执一致且只提交一次。
3. 预览逆向变更并应用。两处共用画面恢复原参数。修改其中一个待回退项再试时，后续改动得到保留。
4. 为已有生效画面生成切换清单。相同 Equipment 绑定复用，共用参数的冲突值进入核对清单。场景关联、显示限值及隐患在切换后可核对。

覆盖 `SC-003` 和 `SC-007`。

## 自动检查命令

在 Early Warning 根目录运行。

```powershell
dotnet build backend/EarlyWarning.slnx
dotnet test backend/EarlyWarning.Tests/EarlyWarning.Tests.csproj
```

在 Early Warning 的 `frontend/` 运行。

```powershell
npm run typecheck
npm run typecheck:standalone
npm test
npm run build
```

在 Equipment 根目录运行。

```powershell
dotnet build backend/Equipment.sln
dotnet test tests/Equipment.Api.Tests/Equipment.Api.Tests.csproj --filter "FullyQualifiedName~ParameterCatalog"
```

跨仓库后端变更在平台根目录运行 `dotnet build UnifiedPlatform.slnx`。数据库测试使用 Windows 的 SQL Server LocalDB 与独立测试库。按 [模块 OpenAPI 流程](../../docs/06-data-source-inventory-and-platform-api-extension.md#开发与接入) 更新客户端。Mock 迁移时同步更新已有故障注入测试，真实 SignalR 连接、授权、快照与重连由隔离 Gateway 验证。按仓库规则在用户要求或调试需要时运行 Playwright。
