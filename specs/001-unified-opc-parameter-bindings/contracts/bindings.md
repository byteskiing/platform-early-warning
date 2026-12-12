# 画面参数与绑定契约

本契约描述实施目标，现有端点的基线说明见 [设计文档](../../../docs/07-unified-opc-parameter-bindings.md)。模型和状态见 [数据模型](../data-model.md)。

## 画面声明

`templates/coal-to-olefins.json` 随模块维护。下面两条卡片声明引用同一个参数，导出时在该资产及参数模板下合并为一行。

```json
{
  "schemaVersion": 1,
  "templateKey": "coal-to-olefins",
  "scenes": ["gasifier"],
  "cards": [
    {
      "id": "gasifier-temperature",
      "region": "unit-parameters",
      "kind": "number",
      "fractionDigits": 0,
      "source": { "sceneKey": "gasifier", "parameterKey": "GASIFIER_TEMP" }
    },
    {
      "id": "gasifier-temperature-trend",
      "region": "equipment-details",
      "kind": "trend",
      "source": { "sceneKey": "gasifier", "parameterKey": "GASIFIER_TEMP" }
    }
  ]
}
```

画面文件里的 `sceneKey` 指向[类型目录](../../../templates/coal-to-olefins.scenes.json)中的语义键。运行时 `sceneKey` 使用该屏的实例短号。独立 Demo 由本地同源模板和 Fixture 提供逻辑点映射。现场及联调中的真实数据使用发布后的实际场景及参数模板。

## 运行和历史

Equipment 的 `resolve-batch` 为获授权的点位返回 `tagCollectionMode`。现场画面只接受 `Subscription`、`SubscriptionAndPolling` 和 `Computed`。纯轮询或无法确认采集模式的点位在选点、导入预览和发布检查中报告 `subscription_required`。发布后改为纯轮询时，运行配置停止订阅该点、撤销旧读数并显示问题，其他健康点继续运行。

Early Warning 路径前缀为 `/api/v1/early-warning/screens/{id}`。

| 方法与相对路径 | 关键字段及行为 |
| --- | --- |
| `POST /bindings/apply` | 固定位置屏提交 `draftId`。实例树同时提交 `POST /bindings/check` 返回的 `bindingRevision`，逐项核验投用范围。详见[实例契约](../../003-code-driven-scenes/contracts/scene-runtime.md)。空场景草稿返回 `422`。发布不校验独立隐患引用，隐患投影见 [规格 002](../../002-hazard-live-projection/spec.md)。 |
| `GET /runtime-config` | 返回 `screen.activeVersion`、`templateRevision`、`bindingRevision`、`scenes`、`cards`、`points` 和逐点问题。运行卡片将模板的 `source` 展开为 `sceneKey` 和 `parameterKey`。 |
| `POST /opc/history` | 输入 `sceneKey`、`parameterKey`、`version`、`referenceRevision`、`from`、`to` 和 `sourcePreference`。服务端解析授权的真实 Tag，查询完成后再核对同一引用。版本变化返回 `409`。 |
| `GET /hazards` 与 `GET /hazards/{hazardId}/events` | 沿用现场隐患只读路径，由真实驾驶舱上下文查询。授权资产及实时刷新规则见 [规格 002 的隐患契约](../../002-hazard-live-projection/contracts/hazard-notifications.md)。 |

一个运行点位记录的示例值如下，`4312` 为测试示意。

```json
{
  "sceneKey": "S0019",
  "parameterKey": "GASIFIER_TEMP",
  "label": "气化炉温度",
  "unit": "°C",
  "tagId": 4312,
  "serverId": 7,
  "bindingStatus": "bound",
  "referenceRevision": "point-binding-rev"
}
```

无有效授权映射的记录不带 Tag ID。据配置状态和采集状态分别处理未绑定、场景或参数未配置、已失效、需等待数据、无权限、离线和坏质量。订阅使用现有 `/hubs/opc` 的 `SubscribeToTags` 与 `UnsubscribeFromTags`，仅处理服务端实际接受的 Tag。现场执行绑定切换时按新的点位版本取实时和历史。

## 导出工作簿和应用

| 表 | 字段与操作 |
| --- | --- |
| 隐藏的 `Configuration` | `SchemaVersion=2`、`ScreenId`、`ScreenVersion`、`TemplateRevision`、`BindingRevision`。 |
| 每个实际使用的业务分区 | 隐藏的 `ReferenceKey` 和预填的场景、资产、参数、单位、状态、当前 Tag 与填写位置。主分区的「目标 Tag」可输入，同一个参数的跨区引用为只读。 |

`ReferenceKey` 由服务端生成并在预览时按当前模板和场景重算允许范围。只解析 `.xlsx`，复用现有 2 MiB 压缩文件、32 MiB 展开内容、每表 1000 行的限制和单元格公式检查。Tag 接受同绑定资产下的唯一名称，或者范围内显式的 `id:4312`。空白保留当前状态，当前 Tag 名称或 ID 是无变更。解除绑定使用显式维护操作。

预览在比较目标 Tag 前核对画面、模板和绑定版本。只接受当前分区格式。导出和预览从同一计算规则得到绑定版本。建立批次时，Equipment 再次核对每行的预期旧 Tag 与绑定版本。

点位绑定接口的路径前缀为 `/api/v1/early-warning/screens/{id}/bindings`。

| Early Warning 相对路径 | 行为 |
| --- | --- |
| `GET /options/scenes` | 返回模板场景、根资产下可用资产和已启用的参数模板。 |
| `GET /options/scenes/{sceneKey}/assets/{assetId}/coverage` | 在驾驶舱资产范围内预览一个场景的去重参数键，并列出每个适用模板缺少的键和该资产已绑定的数量。候选模板读取失败时单独返回错误。 |
| `GET /opc-bindings/requirements` | 返回绑定版本与按业务分区投影的当前参数需求。 |
| `GET /opc-bindings/options/{referenceKey}/tags` | 在该参数的资产范围内搜索可选 Tag。 |
| `POST /opc-bindings/preview-point` | 提交参数行引用、目标 Tag、预期旧值和绑定版本，沿用同一批次预览。 |
| `GET /opc-bindings/template` | 按已发布场景与模板生成工作簿，列出含未绑定在内的参数需求。 |
| `POST /opc-bindings/preview` | 上传 multipart `file`。返回工作表、行号、引用、当前和目标 Tag、问题列表。有效的操作返回 `batchId`、过期时间。 |
| `POST /opc-bindings/apply` | 输入 `batchId`。先处理已有授权回执，再对未应用批次复核驾驶舱版本，交由 Equipment 按确切的预览 ID 原子提交。 |
| `GET /opc-bindings/imports/{batchId}` | 返回关联到当前驾驶舱的授权批次状态及回执。 |
| `POST /opc-bindings/imports/{batchId}/restore-preview` | 根据已应用回执生成逆向变更并预览，应用沿用同一入口。 |

Equipment 路径前缀为 `/api/v1/equipment/parameter-catalog`。

| 方法与相对路径 | 行为 |
| --- | --- |
| `POST /resolve-batch` | 输入资产 ID、模板 ID 和参数键集合。返回定义及逐项的可用绑定或状态。 |
| `POST /bindings/batch/preview` | 按行提交资产、模板、模板项、目标 Tag 和预期旧绑定。核对全部行的权限、目录和版本后才建立批次。同一批次可以覆盖多个模板。 |
| `POST /bindings/batch/apply` | 在 Equipment 事务内复核权限和版本，原子更新所有行并持久化回执。 |
| `GET /bindings/batch/{batchId}` | 查询待应用、已应用、冲突或已过期状态与授权回执。 |
| `POST /bindings/batch/{batchId}/restore-preview` | 以原批次的已应用值为回退预期，返回新的批次预览。 |

非法文件或字段返回 `400`，超过文件限制返回 `413`，业务校验问题以逐行报告返回，应用版本变化返回 `409`。权限按现有的驾驶舱及资产规则校验。收不到应用回执时先查原批次状态，以同一个批次 ID 重试。

## 前端来源契约

- 演示构建包含 Mock Server 客户端，正式构建剔除客户端及演示入口。独立启动固定从 Mock Server 读取 Demo 数据。
- `CompositeDataProvider` 保存 `screens`、`opc`、`warning`、`agent` 的域配置和页面上下文。真实 OPC 与真实隐患使用真实驾驶舱及其版本。OPC 同一逻辑点的实时值和趋势只解析一个来源。
- Demo 全部提供模拟能力。Hybrid 给演示域和显式未绑定占位标明来源。Real 显示真实及未接入状态。订阅、服务器状态和历史缓存按来源和画面会话隔离。
