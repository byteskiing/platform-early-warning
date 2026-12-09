# 06 · 数据源清单与平台 API 扩展预案

> 本文记录当前数据源现状，以及后续接入平台已有业务 API 时的契约扩展方式。**扩展部分为预案，当前代码尚未实现**，需要时再落地。

## 1. 当前数据源清单

| 域 | `mock` | `real` 实际指向 | 状态 |
| --- | --- | --- | --- |
| `opc`（实时流、历史趋势） | `mock-server`：WS `/hubs/opc`、`POST /api/v1/opc/history/query` | `OPC.Gateway`：`/hubs/opc`、`/api/v1/opc/history/query` | 可用，对接平台真实接口 |
| `warning`（预警列表、触发、恢复） | `mock-server`：`/api/v1/early-warning/warnings*` | 同路径 `/api/v1/early-warning/warnings*` | `real` 目标后端尚不存在 |
| `agent`（智能体运行、问答） | `mock-server`：`/api/v1/early-warning/agent/*` | 同路径 `/api/v1/early-warning/agent/*` | `real` 目标后端尚不存在 |
| 驾驶舱列表（CRUD） | `mock-server`：`/api/v1/early-warning/screens` | 无 | `CompositeDataProvider` 的 `listScreens` / `createScreen` / `updateScreen` / `deleteScreen` 直接调用 `mockDataProvider`，不受模式开关控制 |

当前模式类型：`DomainSourceMode = 'real' | 'mock'`，`EarlyWarningDataMode = { opc, warning, agent }`；`IDataSourceProvider` 为同时包含 OPC、预警、智能体方法的单一接口。

## 2. 当前未接入的平台数据

| 平台能力 | 可提供的数据 | 目前状态 |
| --- | --- | --- |
| `AlarmManagement`（REST、`AlarmHub`） | 告警列表与实时推送 | 未接入 |
| `EtDiagnosis` | 诊断结果、健康评估 | 未接入 |
| `Equipment` | 资产层级、OPC Tag 归属 | 未接入；`points.ts` 的 `assetId` / `tagId` 为静态值，靠覆盖项适配现场 |
| `Ai` / `@platform/ai` | 智能体、问答 | 未接入 |
| `Auth` | 当前用户、权限 | 未接入；顶栏用户信息为静态 |
| 健康指数、安全运行天数等聚合值 | 平台暂无现成接口 | 当前来自 Mock |

## 3. 接入平台 API 时的契约方式（预案）

原则：**契约 DTO 保持稳定，平台模型在适配层翻译，大屏组件不感知数据来源。**

```mermaid
flowchart LR
  UI["大屏组件"] --> C["契约 DTO\n(WarningEventDto 等)"]
  C --> Comp["CompositeDataProvider"]
  Comp -->|"mock"| Mock["mock-server"]
  Comp -->|"platform"| Adp["平台适配器\n(映射 / 默认值 / 降级)"]
  Adp --> Alarm["AlarmManagement"]
  Adp --> Et["EtDiagnosis"]
  Adp --> Ai["Ai / @platform/ai"]
  Adp --> Eq["Equipment"]
  Comp -->|"opc real"| Gw["OPC.Gateway"]
```

建议的改造点：

1. **按域拆接口**：将 `IDataSourceProvider` 拆为 `IOpcSource`、`IWarningSource`、`IAgentSource`、`IScreenCatalogSource`、`IAssetSource`，各域独立选择数据源。
2. **模式扩展**：`mock | platform | opc`（`opc` 仅用于实时点位域，`platform` 表示平台现有业务 API）。
3. **防腐适配层**：每个域一个适配器，只在适配器内引用平台 DTO，例如 `AlarmDto` → `WarningEventDto`（优先级、状态、装置、设备编码映射）、`EtDiagnosis` 结果 → 单元健康数据。
4. **字段缺失降级**：契约中平台暂无的字段（如 `consequences`、`actions`、智能体协同步骤）使用默认值或继续取自 Mock，界面显示 `--`，不因缺字段报错。
5. **驾驶舱列表纳入开关**：新增 `IScreenCatalogSource`，不再绕过模式开关直连 Mock。
6. **实时增量**：告警实时推送沿用同一 500ms 双缓冲与局部更新思路，经适配器转为 `WarningEventDto` 后写入 Store。

## 4. 待确认事项

1. 预警优先对接 `AlarmManagement` 现有告警，还是等待专用预警后端？
2. 健康指数、安全运行天数由 `EtDiagnosis`、新平台接口还是继续 Mock？
3. 平台接口缺少后果、行动建议、协同步骤字段时，保留 Mock 补齐，还是在平台侧新增接口？
4. 第一批落地范围：仅接口拆分与 `platform` 模式骨架加告警适配，还是同时接入驾驶舱列表？
