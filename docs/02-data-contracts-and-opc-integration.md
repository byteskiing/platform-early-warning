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

## 3. 分域独立数据源切换（`CompositeDataProvider`）

系统支持按三个业务域独立指定数据源模式，满足“工艺图表优先对接真实 OPC，未确认的预警/智能体模块暂走 Mock”的并行开发要求：

```ts
export type DataDomain = 'opc' | 'warning' | 'agent';
export type DomainSourceMode = 'real' | 'mock';

export interface EarlyWarningDataMode {
  opc: DomainSourceMode;      // SignalR 实时流 (/hubs/opc) + 历史查询 (/api/v1/opc/history/query)
  warning: DomainSourceMode;  // 隐患预警列表、触发/恢复状态
  agent: DomainSourceMode;    // 智能体协同运行状态、智能问答 (QA)
}
```

- **默认模式**：在 `dev:standalone` 下 `EW_DEFAULT_MODE` 为 `'mock'`，三域均指向 `mock-server`；在非 standalone（平台集成态）下 `EW_DEFAULT_MODE` 为 `'real'`。
- **运行时热切换竞态保护**：[compositeDataProvider.ts](../frontend/src/providers/compositeDataProvider.ts) 维护单调递增的 `sessionGeneration` 与 `opGeneration`。当用户在顶栏「数据源域模式切换」气泡中切换 `opc` 域时，`restartOpcStream` 会先安全关闭旧 SignalR 连接，再校验代数是否过期，杜绝并发切换导致重复连接或旧回调污染 Store。

---

## 4. 原生点位绑定模型（`points.ts`）

放弃复杂的低代码 `placeholder` 模板引擎，采用 **资产绑定为主 + 少量关键点位为辅 + 运行时 JSON 覆盖** 的原生方案（见 [points.ts](../frontend/src/screens/coal-to-olefins/points.ts)）：

1. **`ZONE_TO_ASSET`（全厂 25 个分区映射）**：将 `P1-铁路装卸` ～ `P4-消防` 等 25 个三维分区直接绑定到平台 `Equipment` 资产编码（`assetId` 101–407，`assetCode` 如 `CTO-P3-GASIFICATION`），并关联全厂级 `plantAnchorId`。
2. **`EQUIP_TO_ASSET`（14 组核心设备映射）**：绑定 `R1201`、`T1301`、`X1301`、`V1207A`/`V1207B`、`V-01`、`V1303`/`V1305`、`V1403`/`V1309`、`V1210`、`M-01`、`R-02`/`R-03` 到对应 `assetId`（3021–3029）与 `unitId`。打开大屏时统一按资产向 `OpcHub.SubscribeToAssets` 订阅，点击 3D 设备时直接按设备归属筛选展示实时测点。
3. **`KEY_POINTS`（16 个关键指标点位）**：覆盖两条独立的 OPC 链路：
   - **OPC Server #1（`CTO-Gasifier-OPCUA-01` / OPC UA）**：`tagId` `1001`–`1010`（氧煤比 `OXYGEN_COAL_RATIO`、气化炉温度 `GASIFIER_TEMP`、气化炉压力、激冷室液位、烧嘴冷却水流量、煤浆浓度 `SLURRY_CONC`、碳转化率、有效气产量、洗气塔液位、文丘里压差）。
   - **OPC Server #2（`CTO-Utilities-OPCDA-02` / OPC DA）**：`tagId` `2001`–`2004`、`3001`–`3002`（高压闪蒸压力、澄清槽浊度、变换炉床层温度、球磨机电流、全厂综合负荷 `FACTORY_TOTAL_LOAD`、全厂健康指数 `FACTORY_HEALTH_INDEX`）。
4. **跨环境覆盖机制 (`resolvePointsConfig`)**：支持通过函数入参、`window.__EW_POINTS_OVERRIDE__` 或 `localStorage.getItem('ew:points-override')` 注入现场实际 `assetId` / `tagId` / `address` 覆盖项，无需修改代码重编译。

---

## 5. 实时数据流转、局部刷新与 OPC 故障隔离

```mermaid
sequenceDiagram
  participant Hub as "OPC.Gateway / Mock Hub (/hubs/opc)"
  participant Disp as "DoubleBufferedOpcDispatcher (500ms)"
  participant Store as "useEarlyWarningStore"
  participant UI as "React 面板 / EquipmentOpcDrawer"

  UI->>Hub: "SubscribeToAssets(assetIds) & SubscribeToTags(tagIds)"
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
`compositeDataProvider.queryHistory(tagIds, preset)` 根据 `'24h'` / `'2h'` / `'1h'` 计算时间窗口，向 `POST /api/v1/opc/history/query` 发起 `UnifiedTelemetryQueryRequestDto` 请求（`sourcePreference: 'LivePreferred'`），自动穿透平台 `OPC.Gateway` 的 `RingBuffer` 热缓存与 `EtLogger` 归档存储。
