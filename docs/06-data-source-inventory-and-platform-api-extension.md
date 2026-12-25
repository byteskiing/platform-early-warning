# 现场数据源与后端接口

[EarlyWarning.Api](../backend/EarlyWarning.Api/Program.cs) 在 SQL Server 保存驾驶舱、草稿和已发布版本。它携带用户令牌从 Equipment 解析资产和参数，按授权后的范围以服务身份读取 OPC 历史和智慧导航系统（Float Assistant）隐患。浏览器使用平台用户令牌直接订阅实时 OPC。

## 目录与运行配置

[画面接口](../backend/EarlyWarning.Api/Controllers/ScreensController.cs)的前缀为 `/api/v1/early-warning/screens`。`{id}` 是驾驶舱 GUID。[场景和点位配置接口](07-unified-opc-parameter-bindings.md)位于 `/{id}/bindings`。

| 方法与相对路径 | 请求与结果 |
| --- | --- |
| `GET` 集合根路径 | 返回当前用户可读的驾驶舱 |
| `GET /options/root-assets`、`POST` 集合根路径 | 查询可选根资产，提交 `name`、`rootAssetId` 和可选 `description` 创建驾驶舱 |
| `GET /{id}/runtime-config` | 返回画面、模板和绑定版本，以及卡片、投用范围、有效点位 `points` 和逐点问题 `issues` |
| `GET /{id}/runtime-config/instances/{sceneKey}` | 按已发布实例树聚焦指定范围。无实例树或实例超出授权范围时不可用 |
| `POST /{id}/opc/history` | 读取一个逻辑点的历史，参数见下文 |
| `GET /{id}/hazards` | 按 `version` 读取隐患，可用 `sceneKey` 限制场景范围 |
| `GET /{id}/hazards/{hazardId}/events` | 读取事件历史，接受 `version`、`cursor` 和 `pageSize`。默认每页 50 条，允许 1 至 200 条，下一页使用 `nextCursor` |

[运行配置](../frontend/src/providers/screenRuntime.ts)在驾驶舱打开时加载，现场页面可见时每 30 秒刷新，重新聚焦时也会检查。尚未发布的画面没有可订阅点。已投用点缺绑、来源失效或权限不足时，在 `issues` 中按逻辑点定位，其他健康点继续供数。

## 实时 OPC 与历史

1. 前端按 `sceneKey` 和 `parameterKey` 查找卡片对应的点，将已绑定的 Tag ID 去重，通过 `/hubs/opc` 调用 `SubscribeToTags`。驾驶舱、Tag 列表或单点修订变化时重建订阅，[数据提供器](../frontend/src/providers/compositeDataProvider.ts)丢弃过期会话的回调。SignalR 重连成功后重新订阅。静默续期后使用新令牌并行建连，收到订阅快照且全部订阅成功后再关闭旧连接。新连接失败或 15 秒内未就绪时保留原连接，若原令牌到期仍由 SignalR 自动重连。链路中断后先保留上次读数并即时在顶栏显示重连状态，超过宽限期 `TRANSPORT_FAULT_GRACE_MS`（15 秒）仍未恢复才按 `链路已断开` 展示。
2. [实时提供器](../frontend/src/providers/realOpcProvider.ts)接收 `OnTagValuesSnapshot`、`OnTagValueChanged` 和 `OnTagValuesBatch`，按 Tag 合并，每 500 毫秒提交变化。来自同一网关进程的读数按 `generation` 和 `telemetrySequence` 比较，迟到的旧快照不能覆盖新读数。
3. `OnConnectionStateChanged` 报告断线时立即提交。[Store](../frontend/src/stores/earlyWarningStore.ts)按服务器隔离离线点，恢复后等待新读数。来源服务器不匹配、`quality` 非 `Good` 或 32 位 `statusCode` 与 `0xC0000000` 按位与后非零，均只影响对应点。单点异常时，同一服务器上的健康点继续更新。服务器断线时，其他服务器和三维操作不受影响。
4. 现场趋势提交 `version`、`sceneKey`、`parameterKey`、`referenceRevision`、`from`、`to`，`sourcePreference` 默认 `LivePreferred`，也可用 `ArchiveOnly`。[历史查询](../backend/EarlyWarning.Application/CockpitQueries.cs)在读取前后核对权限、版本、Tag、服务器和地址。换绑导致版本冲突时返回 `409`，须刷新运行配置。[趋势组件](../frontend/src/screens/coal-to-olefins/components/runtimeReadings.ts)按单点修订隔离缓存，只保留质量合格的有限数值，优先判断 `isGood`，缺省时检查折叠状态码的 `0xC000` 位。

[前端数据契约](../frontend/src/contracts/data-source.contract.ts) · [后端请求与结果](../backend/EarlyWarning.Application/DataContracts.cs)

## 隐患与通知

[HazardProjection](../backend/EarlyWarning.Application/HazardProjection.cs) 为列表、事件历史和订阅计算同一授权范围。只读取生效场景实际绑定的业务资产 ID。未绑定的下级资产和单独指定的采集资产不扩大范围。全屏按隐患 ID 去重。部分资产读取失败时，保留成功结果并通过 `issues` 标注受影响的场景。

Float Assistant 提交变更后发布 `HazardChangedV1`。浏览器连接 `/api/v1/early-warning/hubs/hazards` 并调用 `SubscribeScreen(screenId, version)`。服务端按订阅的资产匹配消息，发送前复核画面读取权限和生效版本。[前端收到匹配的 ScreenHazardsChanged](../frontend/src/providers/hazardNotifications.ts) 后重读列表，从首页刷新已打开的事件历史。通知只触发回读，隐患状态和处置均由 Float Assistant 管理。

通知中断时，HTTP 读取和 OPC 订阅继续工作。前台页面保留 30 秒轮询和窗口聚焦刷新。检查 API 的 `/health/notifications` 可单独判断 RabbitMQ 通道状态，`/health/ready` 不包含该通道。详见[隐患契约](../specs/002-hazard-live-projection/contracts/hazard-notifications.md)。

### Dashboard 驾驶舱

[DashboardHazardQueries](../backend/EarlyWarning.Application/DashboardHazardQueries.cs) 仅使用 Dashboard ID。用户 JWT 经 EW 转发至 Dashboard 的 `GET /internal/v1/dashboards/{dashboardId}/asset-scope`，读取当前发布的节点关系、资产 ID 和模型键。个人草稿不参与查询。EW 再按该用户的 Equipment 可见资产、启用状态和业务范围读取权限过滤，最后以服务身份向 Float Assistant 查询事实。整个过程无需创建 EW 屏、版本、场景或模板。

| 接口 | 行为 |
| --- | --- |
| `GET /api/v1/early-warning/dashboards/{dashboardId}/hazards` | 可传 `assetNodeId` 选取手工树子树，省略时读取全树。仅查询显式绑定的资产，按资产和隐患分别去重。返回 `dashboardId`、`items` 和 `issues` |
| `GET /api/v1/early-warning/dashboards/{dashboardId}/hazards/{hazardId}/events` | 可传 `assetNodeId`、`cursor` 和 `pageSize`，默认 50 条，允许 1 至 200 条。每页重新核对隐患当前所属资产，返回 `items` 和 `nextCursor` |
| `/api/v1/early-warning/hubs/hazards` | 调用 `SubscribeDashboard(dashboardId)`，同一连接只保留一个订阅。切换子树只改变 HTTP 参数。收到 `DashboardHazardsChanged({ dashboardId })` 后回读快照与历史首页，重连后重新订阅并回读 |

`issues` 以节点 ID 为 `key`，全树未配置时为 `dashboard`。`unconfigured` 表示没有绑定，`unauthorized` 表示不可见，`unavailable` 表示绑定不可用，`upstream_unavailable` 表示上游读取失败。部分失败保留其余数据，全部无权返回 403。无权、未发布或失联时应清空相应旧数据并显示不可用状态。只有 `items` 和 `issues` 同时为空才表示确认没有隐患。

Dashboard 配置 `Messaging:RabbitMq` 后，签入和恢复提交成功会异步发布 `DashboardAssetScopeChangedV1`。EW 接收后按订阅者重新解析树并替换资产索引。每次发送前复核当前用户和触发资产，失去权限、看板撤下或凭据过期时关闭订阅，暂时无法复核则不发送。EW 每 15 秒复核活动订阅，补偿漏掉的发布通知。EW 未配置消息队列时，`/health/notifications` 报告 `Degraded`，保留 HTTP 查询和周期复核，查看器仍需每 30 秒回读及在窗口聚焦时回读。

## 开发与接入

- [API 默认配置](../backend/EarlyWarning.Api/appsettings.json)监听 `https://localhost:8202`。核对 `Authentication:Authority`、`ServiceDiscovery:GatewayUrl`、`Upstreams:Dashboard`、`Upstreams:Equipment`、`Upstreams:FloatAssistant`、`Upstreams:OpcGateway` 和 `Messaging:RabbitMq`。
- 在 Auth 与 EarlyWarning.Api 中为 `early-warning` 服务主体配置相同机密，授权 `opc:read` 和 `float-assistant:internal`。连接字符串和凭据写入用户机密、环境变量或私有部署值。
- 开发环境配置 SQL Server 的 `ConnectionStrings:EarlyWarning` 后，由启动策略应用架构迁移。生产环境在部署阶段执行迁移。驾驶舱和绑定通过 API 建立。

在模块根目录构建并离线生成 [NSwag 客户端](../nswag.json)。导出命令无需启动监听或连接数据库，生成文件由工具维护。

```powershell
dotnet build backend/EarlyWarning.slnx --configuration Debug
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project backend/EarlyWarning.Api --configuration Debug --no-build --no-launch-profile -- --export-openapi openapi.json
nswag run nswag.json
```
