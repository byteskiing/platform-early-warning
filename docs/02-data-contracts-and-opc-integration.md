# 02 · 数据契约、原生点位绑定与 OPC 集成

## 1. 契约先行设计（`contracts/`）

模块内一切数据流转与 3D 联动均通过两份强类型契约文件锁死边界，业务组件对当前处于 Mock 还是 Real 模式完全无感知：

- [data-source.contract.ts](../frontend/src/contracts/data-source.contract.ts)：定义平台对齐的 OPC DTO、历史查询 DTO、预警与智能体 DTO，以及统一的 `IDataSourceProvider` 接口。
- [scene-controller.contract.ts](../frontend/src/contracts/scene-controller.contract.ts)：定义 `ITwinSceneController` 与 `TwinSceneCallbacks`，隔离 3D 引擎实现与 React 视图层。

---

## 2. 与平台 `OPC.Shared` 的 DTO 对齐

前端契约直接镜像平台核心 OPC 定义（`Platform.Modules/core/Platform.OPC/OPC.Shared/TagValue.cs` 及 `Models/OpcTrendModels.cs`），无需中间翻译层：

| 前端契约类型 | 平台对应模型 | 关键字段与状态位约定 |
| --- | --- | --- |
| `TagValueDto` | `OPC.Shared.TagValue` | `tagId`, `address`, `value`, `telemetrySequence`, `source` (`gatewayInstanceId`, `serverId`, `address`, `generation`), `statusCode` (uint32), `quality`, `sourceTimestamp`, `serverTimestamp`, `assetId`, `assetCode` |
| `OpcConnectionStateDto` | `OPC.Shared.OpcConnectionState` | `serverId`, `serverName`, `isConnected`, `errorMessage`, `timestamp` |
| `OpcTelemetrySnapshotDto` | `OPC.Shared.OpcTelemetrySnapshot` | `generatedAt`, `values`, `connectionStates`, `gatewayInstanceId` |
| `OpcTrendPointDto` | `OPC.Shared.Models.OpcTrendPoint` | `timestampUnixMs`, `value`, `statusCode` (16-bit 折叠状态码), `isGood` |
| `UnifiedTelemetryQueryRequestDto` / `ResponseDto` | `OPC.Shared.Models.UnifiedTelemetryQuery*` | `tagIds`, `startTimeUtc`, `endTimeUtc`, `sourcePreference` (`'LivePreferred' \| 'ArchiveOnly'`), `samplingMode` (`'Raw'`)；响应包含 `resolvedSource`, `resolvedProvider`, `series[].coverage` |

**状态码掩码约定**：
- **实时流 32 位 `statusCode`**：遵循 OPC UA 严重度高位定义，`0x00000000` 为 `Good`、`0x40000000` 为 `Uncertain`、`0x80000000` 为 `Bad`；校验掩码为 `0xC0000000`。
- **历史曲线 16 位折叠 `statusCode`**：对应后端 `OpcStatusCode.Fold`，`(statusCode & 0xC000) === 0` 判定为 `Good`。

---

## 3. 启动入口与点位来源

独立 BAT 通过 Mock Server 提供目录、实时 OPC、历史、预警和智能体。平台入口使用授权目录、运行配置和 OPC Gateway。平台开发使用 `EARLY_WARNING_MOCK_POINTS` 为运行配置中明确标记为 `unbound` 的点提供占位，真实订阅可独立启动。

真实与模拟的 SignalR 连接、点位值、服务器状态及历史按来源隔离。绑定变更时更新对应订阅和点位版本，旧值及晚到回调随旧订阅退出。 [前端数据提供器](../frontend/src/providers/compositeDataProvider.ts) · [平台历史接口](06-data-source-inventory-and-platform-api-extension.md)

## 4. 画面与点位映射

[煤制烯烃模板](../templates/coal-to-olefins.json) 用场景键和参数键声明卡片、设备详情与趋势所需的输入。Mock Server 为这些逻辑点生成演示配置，现场配置则由 EarlyWarning.Api 按照 Equipment 的生效绑定返回 Tag ID。

## 5. 实时数据流转、局部刷新与 OPC 故障隔离

```mermaid
sequenceDiagram
  participant Hub as "OPC.Gateway / Mock Hub (/hubs/opc)"
  participant Disp as "DoubleBufferedOpcDispatcher (500ms)"
  participant Store as "useEarlyWarningStore"
  participant UI as "React 面板 / EquipmentOpcDrawer"

  UI->>Hub: "SubscribeToTags(tagIds)"
  Hub-->>Disp: "OnTagValuesSnapshot(values, connectionStates)"
  loop "每 500ms 或单点变更"
    Hub-->>Disp: "OnTagValuesBatch / OnTagValueChanged"
    Disp->>Disp: "写入 writeTags Map (按 tagId 原地合并)"
  end
  Hub-->>Disp: "OnConnectionStateChanged(isConnected=false)"
  Disp->>Store: "断线事件立即 flush()"
  Disp->>Store: "定时每 500ms flush 脏切片 -> applyOpcBatch"
  Store-->>UI: "组件按 tagId 细粒度订阅 + resolveTagHealth(tagId)"
```

### 5.1 500ms 双缓冲局部刷新
- [realOpcProvider.ts](../frontend/src/providers/realOpcProvider.ts) 中的 `DoubleBufferedOpcDispatcher` 将高频到达的 `OnTagValuesSnapshot`、`OnTagValueChanged`、`OnTagValuesBatch` 先写入内存 `writeTags` / `writeServers` Map，按 `tagId` 去重覆盖。
- 每隔 `500ms` 仅将本周期有变化的脏点位提交给 `useEarlyWarningStore.applyOpcBatch`，避免高频点位直接触发 React 整树重渲染；**当收到 `isConnected === false` 断线事件时立即触发 `flush()`**，保证故障告警零延迟上屏。

### 5.2 严格 OPC 故障隔离（`resolveTagHealth`）
[earlyWarningStore.ts](../frontend/src/stores/earlyWarningStore.ts) 的 `resolveTagHealth(tagId)` 依次执行两级隔离判定：
1. **单 OPC Server 断线隔离**：通过 `resolveTagServerId(tag)`（优先读 `tag.source.serverId`，兜底查 `keyPointsByTagId`）定位所属服务器。当 `serverStatesById[serverId].isConnected === false` 时，仅将该 Server 下属测点标记为不健康并展示离线原因；**其余在线 OPC Server（如 Server #2）的点位数据与 3D 渲染完全正常推进**。
2. **单点质量戳隔离**：校验 `tag.quality !== 'Good'` 或 `((tag.statusCode >>> 0) & 0xC0000000) !== 0`。对应指标卡继续提示异常；精简后的 `EquipmentOpcDrawer` 不显示状态文字或 OPC 点名，坏点、缺失数据与断线测点的值显示 `--`，原因保留在数值悬停提示中，不用参考值冒充实时值。不污染健康点位聚合，也不阻塞 3D 交互。

### 5.3 历史趋势查询
Mock 历史通过 `/api/v1/opc/history/query` 读取。现场历史使用驾驶舱生效版本和逻辑点位键调用 EarlyWarning.Api，由后端校验映射和权限后查询 OPC Gateway。
