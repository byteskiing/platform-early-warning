# 参数绑定数据模型

本期模型沿用既有表的归属。运行引用由 [接口与文件契约](contracts/bindings.md) 使用，行为以 [需求规格](spec.md) 为准。

## 画面模板与场景

| 决定项 | 结构与约束 |
| --- | --- |
| `ScreenTemplate` | `templateKey` 对应已注册模板，`schemaVersion` 标识模板结构，`templateRevision` 对应打包内容。发布件和演示前端共享同一源码模板。 |
| `CardDefinition` | `id` 在模板内唯一，`region` 和 `kind` 来自已注册渲染器。`source` 使用 `sceneKey` 与 `parameterKey`。生产 Tag ID、服务器和 OPC 地址由运行时查询获得。 |
| `SceneBinding` | 现有 `SceneKey`、`AssetId` 扩展 `ParameterTemplateId`。供 OPC 使用的已生效场景需要有效模板。`AssetId` 处于驾驶舱根资产内。场景与显示限值属于 Early Warning 发布版本。隐患运行投影见 [规格 002](../002-hazard-live-projection/spec.md)，既有隐患引用保留作历史核对。 |
| `RuntimePoint` | 用 `(sceneKey, parameterKey)` 定位，含参数名称、单位、`tagId`、`serverId`、`bindingStatus` 与 `referenceRevision`。只有授权且有效的真实映射才有 `tagId`，计算点的 `serverId` 可空。 |

## Equipment 参数实例

- `ParameterTemplateItem.Key` 在模板内唯一。实例身份是 `(AssetNodeId, ParameterTemplateId, ParameterTemplateItemId)`。场景负责找到绑定资产和模板，参数键负责找到模板项。
- `ParameterBindingItem.AssetOpcTagId` 是真实引用。目标 Tag 必须启用、可读，并与模板要求及控件使用的值类型、工程单位兼容。Early Warning 换绑限制在对应场景可授权的资产范围内。
- 参数目录的读投影返回每项解析状态。尚未绑定、场景或参数缺失、Tag 失效、上游不可用与无权限分别表示。正常 Tag 状态另由 OPC 数据源提供。
- 从同一场景参数引用到多张卡时共用解析镜像。独立资产保留各自实例，即使使用相同模板和参数键。

## 批次与变更记录

批次由 Equipment 持有。待应用记录绑定到创建人，带 `batchId`、创建与过期时间、来源上下文、预期版本，以及服务端已解析的差异。差异包含上述参数实例标识、旧和新 Tag ID、涉及的 Tag 及参数组版本。预览可带业务错误，只有全部修改行通过时才生成可应用批次。

```mermaid
stateDiagram-v2
    [*] --> Previewed: 行校验通过
    Previewed --> Applied: 授权与版本复验后原子提交
    Previewed --> Expired: 超过有效期
    Previewed --> Conflict: 预期版本不一致
    Applied --> Applied: 合法重试返回同一回执
```

应用在一个 Equipment 数据库事务内提交参数项变更与回执。回执保存当前操作者、应用时间、来源、旧值和新值、实际应用版本及可选关联的被回退批次。批次 ID 唯一，恢复查询可以确认超时后的状态。回退新批次以原批次写入值为前提，仍走预览和应用。

## 版本与来源边界

| 版本或身份 | 含义 |
| --- | --- |
| `templateRevision` | 卡片声明，导表和运行读取同一个模板版本。 |
| `screen.activeVersion` | 已应用的驾驶舱场景及相关配置。 |
| `bindingRevision` | 该驾驶舱解析得到的参数绑定集合。Tag 变更时独立推进。 |
| `referenceRevision` | 单点解析版本，随该参数关联或 Tag 关键配置变化，用于历史请求和切换清理。 |
| 画面会话及数据来源 | 运行时隔离实时值、服务器状态、趋势、定时器和异步回调。真实与模拟编号相同也对应不同缓存。 |
| 联调占位范围 | 环境配置选择的场景或逻辑引用。只有明确为未绑定的项可进入模拟来源，已绑定但故障的项按真实状态显示。 |

模拟映射、模拟 ID 与样本由独立 `mock/` Provider 管理。纯 Demo 可从本地模板生成配置，Hybrid 的真实域使用真实实例。只有现场上下文提供 Equipment 绑定文件、导入和回退。
