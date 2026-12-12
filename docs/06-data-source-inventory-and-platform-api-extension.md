# 06 · 数据源与后端调用

EarlyWarning.Api 将驾驶舱的逻辑场景和指标绑定到 Equipment，并从 Float Assistant 读取真实隐患。SQL Server 保存驾驶舱、草稿和已生效版本。现场前端读取目录、运行配置、历史和隐患状态。配置编辑、导入、应用和回退可通过下述 API 调用。Float Assistant 提交隐患变更后经 RabbitMQ 通知本模块，本模块通过 SignalR 提醒订阅画面重新读取，见 [SDD 002](../specs/002-hazard-live-projection/spec.md)。

| 数据 | 来源与入口 |
| --- | --- |
| 资产、点位目录 | Equipment API。配置时按资产查找可读 Tag，由后端校验资产归属、类型和工程单位。 |
| 实时 OPC | 调用方从运行配置取得有权读取的 Tag ID，使用平台用户令牌调用 OPC Gateway 的 `/hubs/opc`。 |
| OPC 历史 | EarlyWarning.Api 根据生效版本和 `pointKey` 解析 Tag，先验证 Equipment 权限，再以服务身份查询 OPC Gateway。响应包含源存储、采样质量和覆盖范围。 |
| 隐患状态和事件历史 | EarlyWarning.Api 核对用户画面权限及生效场景，按已绑定场景资产的准确 ID 使用服务身份调用 Float Assistant 内部接口。列表、历史与实时订阅共用同一资产范围，事件历史沿用上游游标。 |
| 隐患变更通知 | Float Assistant 在业务事务提交后发布 `HazardChangedV1`，本模块消费 `early-warning.hazard-changed` 队列，经 `/api/v1/early-warning/hubs/hazards` 提醒匹配的画面版本重读。消息不携带隐患状态，读取仍以 Float Assistant 为准。 |

## API

前缀为 `/api/v1/early-warning/screens`，下表路径相对于该前缀。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET / POST | `/` | 查询授权驾驶舱，或以 `name`、`rootAssetId`、可选 `description` 创建实例。 |
| GET | `/{id}/runtime-config` | 读取生效版本、场景映射、可订阅点位和局部数据问题。每项点位包含业务键和实际 Tag ID。 |
| GET | `/{id}/hazards` | 读取生效场景所绑定资产上的隐患。支持 `version` 和 `sceneKey`，场景筛选只包含选定场景及其资产子树中已绑定的场景资产。 |
| GET | `/{id}/hazards/{hazardId}/events` | 隐患事件历史入口。支持 `version`、`cursor`、`pageSize`。授权资产与上游路由见 [隐患契约](../specs/002-hazard-live-projection/contracts/hazard-notifications.md)。 |
| POST | `/{id}/opc/history` | 查询一个逻辑点位。请求字段为 `version`、`pointKey`、`from`、`to` 和可选 `sourcePreference`。 |
| GET / PUT | `/{id}/bindings/draft` | 读取或保存完整草稿。保存时提交读取到的 `draftId` 与 `bindings`。 |
| GET | `/{id}/bindings/options/assets` | 返回根资产范围内有权查看的资产及编码路径。 |
| GET | `/{id}/bindings/options/assets/{assetId}/tags` | 按资产查询可绑定点位。 |
| GET | `/{id}/bindings/options/assets/{assetId}/hazards` | 按资产查询可绑定隐患。 |
| GET | `/{id}/bindings/import/template` | 下载与当前草稿关联的 Excel 配置模板。 |
| POST | `/{id}/bindings/import/preview` | 以 multipart 字段 `file` 上传模板，返回当前绑定、预览结果和校验问题。 |
| POST | `/{id}/bindings/apply` | 提交 `draftId`，原子应用草稿并记录版本、操作者和时间。 |
| GET | `/{id}/bindings/versions` | 查看历史版本。 |
| POST | `/{id}/bindings/versions/{version}/restore-draft` | 提交当前 `draftId`，将指定历史版本复制到草稿。修正失效引用后可重新应用。 |

隐患状态为 `disabled`、`active` 或 `inactive`，由 Float Assistant 的启用状态和条件状态映射。部分来源超时或不可访问时，仍返回其他可用记录，并在 `issues` 中标明受影响的场景。并发写入或已过期的运行版本返回 `409`。绑定无效时，保存或应用返回 `422` 及问题列表。

## 隐患实时通知

- 浏览器使用平台用户令牌连接 `/api/v1/early-warning/hubs/hazards`，调用 `SubscribeScreen(screenId, version)`。服务端校验画面权限、生效版本并解析授权场景资产；收到 `ScreenHazardsChanged(screenId, version)` 后重新读取列表及已打开的历史。
- 每次通知发送前按订阅者身份复核画面读取权限。权限撤销、版本更换或令牌到期时移除订阅并关闭连接，浏览器重连后重新订阅。消息通道不可用时列表与历史继续按 30 秒轮询和窗口聚焦刷新。
- `/health/ready` 不包含消息总线状态，通知通道由 `/health/notifications` 单独报告。`Messaging:RabbitMq` 连接 broker，队列与交换机名称登记在平台 `MessagingTopology`。

## 选点与导入

1. 创建驾驶舱时使用 Equipment 的实际根资产 ID。通过资产候选接口复制完整编码路径，再按叶子资产查点位名称或隐患 ID。
2. 在 `Scenes` 中用场景键绑定资产路径。在 `Points` 中填写指标键、场景键、资产路径、Tag 名称和可选显示限值。例如将 `GASIFIER_TEMP` 绑定到温度单位为 `°C` 的实际 Tag。
3. 运行时隐患列表和事件历史来自生效版本的场景资产。旧版本保存的 `Hazards` 引用只用于既有记录核对，发布时不校验，也不参与运行投影。
4. 对要修改的行填写 `Action=upsert`，对要解除的绑定填写 `Action=remove`。空白操作保留原数据。确认预检结果后，将响应中的 `draftId` 和 `proposed` 分别作为 `PUT draft` 的 `draftId` 和 `bindings`，再用保存响应的新草稿 ID 应用。

`pointKey` 和场景键沿用煤制烯烃模板，真实点位 ID、OPC 地址和隐患 ID 从上游解析。显示限值只随运行配置返回。采集、触发、解除和预案执行由上游拥有。

## 开发与接入

- 配置 `ConnectionStrings:EarlyWarning`，以及 `Authentication:Authority`、`Upstreams:Equipment`、`Upstreams:FloatAssistant` 和 `Upstreams:OpcGateway`。数据库连接与服务凭据使用用户机密或环境变量。默认本地监听地址为 `https://localhost:8202`，API Gateway 登记了同前缀路由。
- 在平台使用的 SQL Server 上创建空数据库 `EarlyWarningDb`。设置 `EARLY_WARNING_SQL_CONNECTION_STRING` 为该数据库的连接字符串，在模块根目录执行：

  ```powershell
  dotnet user-secrets set "ConnectionStrings:EarlyWarning" $env:EARLY_WARNING_SQL_CONNECTION_STRING --project backend/EarlyWarning.Api/EarlyWarning.Api.csproj
  ```

  启动时会应用 schema 迁移。
- Auth 的权限目录包含 `early-warning/screen/read` 和 `early-warning/screen/write`。通过平台安全管理给调用用户授权，并按 Equipment 根资产的规范 scope 分配数据范围。Equipment 资产查询与 OPC 实时读取沿用用户授权。Auth 的 `OpenIddict:ServiceClients:early-warning` 按用途授予服务主体 `opc:read` 和 `float-assistant:internal`，分别用于 OPC 历史和隐患读取。向 EarlyWarning.Api 提供匹配的 `ServiceAuthentication` 凭据。DevStackLauncher 在私有部署值 `servicePrincipals.early-warning` 中读取客户端 ID 和机密。开发机分别通过 Auth.Api 和 EarlyWarning.Api 的用户机密提供同一个客户端密钥。
- 开发启动按平台迁移策略应用模块自己的 schema 迁移。生产由部署阶段执行迁移。初始数据库为空，由调用者通过 API 建立驾驶舱和绑定。
- 在模块根目录执行以下 Debug 命令。本地 OpenAPI 文件提供路由、DTO 和导入参数，导出过程不启动监听或访问数据库。

```powershell
dotnet build backend/EarlyWarning.slnx --configuration Debug
dotnet test backend/EarlyWarning.Tests/EarlyWarning.Tests.csproj --configuration Debug
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project backend/EarlyWarning.Api --configuration Debug --no-build --no-launch-profile -- --export-openapi openapi.json
nswag run nswag.json
```

导出文件位于 `backend/EarlyWarning.Api/openapi.json`。生成的前端客户端使用平台会话发送请求。导出时省略固定主机地址，以保留客户端的相对路径。
