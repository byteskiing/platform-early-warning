# Early Warning SDD 规格目录

| 编号 | 规格 | 配套资料 | 状态 |
| --- | --- | --- | --- |
| 001 | [统一 OPC 参数绑定与 Mock 分批接入](001-unified-opc-parameter-bindings/spec.md) | [计划](001-unified-opc-parameter-bindings/plan.md) · [任务](001-unified-opc-parameter-bindings/tasks.md) · [验收](001-unified-opc-parameter-bindings/quickstart.md) | 草案 |
| 002 | [驾驶舱隐患投影与实时通知](002-hazard-live-projection/spec.md) | [计划](002-hazard-live-projection/plan.md) · [契约](002-hazard-live-projection/contracts/hazard-notifications.md) · [任务](002-hazard-live-projection/tasks.md) · [验收](002-hazard-live-projection/quickstart.md) | 已实施，待联调验收 |
| 003 | [代码驱动的驾驶舱与多实例场景](003-code-driven-scenes/spec.md) | [命名与模型](003-code-driven-scenes/data-model.md) · [契约](003-code-driven-scenes/contracts/scene-runtime.md) · [计划与任务](003-code-driven-scenes/plan.md) · [验收](003-code-driven-scenes/quickstart.md) | 多实例后台和 [0802 本机样板](003-code-driven-scenes/validation/0802.md)已核验，跨装置导航和现场验收待完成 |

001 负责 OPC 参数绑定、点位与 Mock。002 负责真实隐患的资产投影、历史与通知。003 将场景类型与现场实例分开，覆盖代码开发、配置交接和投用验收。现有 OPC 配置操作见 [统一 OPC 参数绑定方案](../docs/07-unified-opc-parameter-bindings.md)。
