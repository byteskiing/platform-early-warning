# 06 · 数据源与后端调用

EarlyWarning.Api 将驾驶舱的逻辑场景和指标绑定到 Equipment 与 Float Assistant。SQL Server 保存驾驶舱、草稿和已生效版本。现场前端读取目录、运行配置、历史和隐患状态。配置编辑、导入、应用和回退可通过下述 API 调用。

| 数据 | 来源与入口 |
| --- | --- |
| 资产、点位目录 | Equipment API。配置时按资产查找可读 Tag，由后端校验资产归属、类型和工程单位。 |
| 实时 OPC | 调用方从运行配置取得有权读取的 Tag ID，使用平台用户令牌调用 OPC Gateway 的 `/hubs/opc`。 |
| OPC 历史 | EarlyWarning.Api 根据生效版本和 `pointKey` 解析 Tag，先验证 Equipment 权限，再以服务身份查询 OPC Gateway。响应包含源存储、采样质量和覆盖范围。 |
| 隐患状态和事件历史 | EarlyWarning.Api 转发调用者身份到 Float Assistant，返回当前画面绑定、且上游授权的隐患。事件历史沿用上游游标，`receivedAt` 表示接收时间。 |

## API

前缀为 `/api/v1/early-warning/screens`，下表路径相对于该前缀。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET / POST | `/` | 查询授权驾驶舱，或以 `name`、`rootAssetId`、可选 `description` 创建实例。 |
| GET | `/{id}/runtime-config` | 读取生效版本、场景映射、可订阅点位和局部数据问题。每项点位包含业务键和实际 Tag ID。 |
| GET | `/{id}/hazards` | 读取隐患状态。支持 `version` 和 `sceneKey`。按场景筛选时包含绑定资产下的隐患。 |
| GET | `/{id}/hazards/{hazardId}/events` | 读取已绑定隐患的事件历史。支持 `version`、`cursor`、`pageSize`。 |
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

## 选点与导入

1. 创建驾驶舱时使用 Equipment 的实际根资产 ID。通过资产候选接口复制完整编码路径，再按叶子资产查点位名称或隐患 ID。
2. 在 `Scenes` 中用场景键绑定资产路径。在 `Points` 中填写指标键、场景键、资产路径、Tag 名称和可选显示限值。例如将 `GASIFIER_TEMP` 绑定到温度单位为 `°C` 的实际 Tag。
3. 在 `Hazards` 中填写隐患 ID、场景键和隐患资产路径。隐患名称和编号可通过候选接口核对，保存的引用使用实际 ID。
4. 对要修改的行填写 `Action=upsert`，对要解除的绑定填写 `Action=remove`。空白操作保留原数据。确认预检结果后，将响应中的 `draftId` 和 `proposed` 分别作为 `PUT draft` 的 `draftId` 和 `bindings`，再用保存响应的新草稿 ID 应用。

`pointKey` 和场景键沿用煤制烯烃模板，真实点位 ID、OPC 地址和隐患 ID 从上游解析。显示限值只随运行配置返回。采集、触发、解除和预案执行由上游拥有。

## 开发与接入

- 配置 `ConnectionStrings:EarlyWarning`，以及 `Authentication:Authority`、`Upstreams:Equipment`、`Upstreams:FloatAssistant` 和 `Upstreams:OpcGateway`。数据库连接与服务凭据使用用户机密或环境变量。默认本地监听地址为 `https://localhost:8202`，API Gateway 登记了同前缀路由。
- 在平台使用的 SQL Server 上创建空数据库 `EarlyWarningDb`。设置 `EARLY_WARNING_SQL_CONNECTION_STRING` 为该数据库的连接字符串，在模块根目录执行：

  ```powershell
  dotnet user-secrets set "ConnectionStrings:EarlyWarning" $env:EARLY_WARNING_SQL_CONNECTION_STRING --project backend/EarlyWarning.Api/EarlyWarning.Api.csproj
  ```

  启动时会应用 schema 迁移。
- Auth 的权限目录包含 `early-warning/screen/read` 和 `early-warning/screen/write`。通过平台安全管理给调用用户授权，并按 Equipment 根资产的规范 scope 分配数据范围。调用方同时需要相应 Equipment、OPC 或 Float Assistant 读取权限。调用 OPC 历史时，在 Auth 的 `OpenIddict:ServiceClients:early-warning` 为服务主体声明 `opc:read`，并向 EarlyWarning.Api 提供匹配的 `ServiceAuthentication` 凭据。DevStackLauncher 在私有部署值 `servicePrincipals.early-warning` 中读取客户端 ID 和机密。开发机分别通过 Auth.Api 和 EarlyWarning.Api 的用户机密提供同一个客户端密钥。
- 开发启动按平台迁移策略应用模块自己的 schema 迁移。生产由部署阶段执行迁移。初始数据库为空，由调用者通过 API 建立驾驶舱和绑定。
- 在模块根目录执行以下 Debug 命令。本地 OpenAPI 文件提供路由、DTO 和导入参数，导出过程不启动监听或访问数据库。

```powershell
dotnet build backend/EarlyWarning.slnx --configuration Debug
dotnet test backend/EarlyWarning.Tests/EarlyWarning.Tests.csproj --configuration Debug
dotnet run --project backend/EarlyWarning.Api --configuration Debug --no-build --no-launch-profile -- --export-openapi openapi.json https://localhost:8202 --environment Development
nswag run nswag.json
```

导出文件位于 `backend/EarlyWarning.Api/openapi.json`。生成的前端客户端使用平台会话发送请求。
