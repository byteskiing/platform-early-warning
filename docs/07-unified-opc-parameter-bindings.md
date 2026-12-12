# 场景、资产与 OPC 参数绑定

**发布场景**决定驾驶舱显示哪些实例和参数，写入 Early Warning。**应用绑定**决定实际设备参数读取哪个 Tag，写入 Equipment。两项操作分别生效，也分别回退。应用草稿中的点位批次会立即影响共用该参数的其他画面。

## 1. 从画面定位数据源

以煤制烯烃驾驶舱的气化炉温度为例。

| 核对项 | 查找方法 |
| --- | --- |
| 参数语义 | [场景类型](../templates/coal-to-olefins.scenes.json)定义 `gasifier` 的 `GASIFIER_TEMP`，单位为 `°C`。[画面模板](../templates/coal-to-olefins.json)声明使用它的卡片、详情和趋势 |
| 模型位置 | [位置文件](../templates/coal-to-olefins.positions.json)关联图形和场景类型。运行配置 `modelScenes` 把设备位号映射到已投用实例。同一位置有多个候选时，显式指定 `displaySource` 或按实例子树查询 |
| 实例 | 服务端为实例分配 GUID 和屏内短号。以 `S0019` 为例，画面从 `S0019 / GASIFIER_TEMP` 取实时值和历史，各设备独立解析 |
| 业务资产 | Equipment 按资产、参数模板、模板项确定参数绑定。隐患按已投用场景绑定的业务资产读取 |
| 采集来源 | 对照实际 Tag ID、服务器、地址、类型、单位和采集方式。集中采集时用 `collectionAssetId` 指定有权访问的采集祖先，参数仍归业务设备 |

[0802 样板](../resource/0802-demo/README.md)中，22 个实例覆盖 14 台设备，气化炉和洗涤塔共配置 3 项采集映射。独立 Mock 提供 21 项演示样本。[参数清单](../specs/003-code-driven-scenes/coal-to-olefins.md#参数清点)列出各项来源。现场操作请使用目标环境的 ID、版本和资产清单。

## 2. 选择配置方式

从目录“新建驾驶舱”选择 Equipment 根资产，或在已有画面打开“驾驶舱数据配置”。以下 `B` 表示 `/api/v1/early-warning/screens/{id}/bindings`，操作需要画面写权限与对应 Equipment 权限。

- **固定位置**　在“场景映射”中为所需场景选择实际资产和参数模板，检查模板覆盖后“保存并发布”。可分批接入场景，未绑 Tag 的项目在“点位绑定”中处理。
- **同型设备或多套装置**　通过[场景 API](../backend/EarlyWarning.Api/Controllers/BindingsController.cs)维护完整实例树和独立设备计划。界面可核对映射、调整参数模板和发布，增删实例、重新分配资产使用 `scene-plan`。参见[多设备建站流程](../specs/003-code-driven-scenes/quickstart.md)及[请求样例](../specs/003-code-driven-scenes/examples/scene-plan.json)。

## 3. 准备实例树草稿

1. 读取 `GET B/scene-types`、`GET B/scene-plan` 和 `GET B/options/scenes`，核对模板修订、草稿 ID、资产与可用模板。
2. `PUT B/scene-plan` 提交完整树。保留已有 `sceneInstanceId`，用 `reference` 和 `parentReference` 关联本次请求中的父子行。省略的行从草稿移除。用 `plannedEquipmentAssetIds` 声明计划设备，`inService` 控制投用，`optionalParameters` 选择可选参数。保留响应中的新 `draftId`。
3. `POST B/check` 提交 `draftId`，核对 `equipmentCoverage`、`requiredPoints`、`boundPoints` 和 `issues`。未确认计划时 `plannedCount` 为空。尚未投用的实例不进入运行配置。

## 4. 选点和导表

`B/opc-bindings` 默认针对生效版，尚未发布时使用当前草稿。为已发布画面的草稿补点时，使用 `B/draft/{draftId}/opc-bindings`。下表的路径相对于这两个前缀。

| 操作 | 请求 |
| --- | --- |
| 查需求和候选 Tag | `GET /requirements`，`GET /options/{referenceKey}/tags?query=…` |
| 逐行选择或更换 Tag | `POST /preview-point` 提交 `referenceKey`、清单的 `bindingRevision`、`expectedTagId` 和目标 `tagId` |
| 导出全部或所选点位表 | `GET /template`，可重复传入查询参数 `referenceKey` |
| 导入点位表 | `POST /preview`，以 multipart 字段 `file` 上传填好的工作簿 |

只填写“目标 Tag”。同一参数被多个区域引用时，只在“填写位置”指定的主表填一次。空白保留当前绑定，相同 Tag 不产生变更。解除绑定须在 Equipment 显式操作。

- 同一业务资产内可填唯一 Tag 名。下级资产、已指定的集中采集祖先或同名点用 `id:<tagId>` 精确指定。Tag 必须启用、可读、为数值类型且单位匹配，采集方式为 `Subscription`、`SubscriptionAndPolling` 或 `Computed`。
- [工作簿](../backend/EarlyWarning.Infrastructure/Import/BindingWorkbook.cs)仅接受 `.xlsx`，最多 2 MiB，每表最多 1,000 行数据。不改列名、隐藏标识或配置页，不填公式。按工作表、行号修正问题。画面、模板或绑定版本过期时重新导出。

## 5. 应用点位批次

预览时核对资产、参数、当前 Tag 和目标 Tag，另行确认受影响的共享画面。有错先修正，无变更则跳过提交。有效预览返回 `batchId` 和有效期，原绑定在应用前继续生效。

在“点位绑定”中选择“应用绑定”，或用 `POST B/opc-bindings/apply` 提交 `batchId`。[绑定服务](../backend/EarlyWarning.Application/BindingManagement.cs)复核画面、模板版本和行范围，Equipment 复验权限与并发版本后在同一事务内提交整批。超时先查 `GET B/opc-bindings/imports/{batchId}`。重复应用已成功的批次返回原回执，遇到 `409` 则刷新并重新预览。

## 6. 发布与复核

固定位置可通过 `GET B/draft` 读取草稿，`PUT B/draft` 提交 `draftId` 和 `bindings`。实例树补齐绑定后重新调用 `POST B/check`，确认 `canPublish=true`。`POST B/apply` 提交当前 `draftId`，实例树还必须携带本次检查返回的 `bindingRevision`。

从[运行配置](06-data-source-inventory-and-platform-api-extension.md)核对生效画面版本 `screen.activeVersion`、模板修订 `templateRevision`、点位集合摘要 `bindingRevision` 和单点修订 `referenceRevision`。发布检查、点位清单和运行配置各自返回的 `bindingRevision` 只用于对应操作。逐台核对源系统、实时值、单位、质量、源时间、趋势和隐患范围。绑定通过只说明配置可解析，现场质量和历史覆盖需单独核验。

## 7. 回退

- **点位**　在批次详情选择“预览回退”，或调用 `POST B/opc-bindings/imports/{batchId}/restore-preview`。原批次行须仍在当前允许范围内，且未被后续改绑覆盖。核对逆向变更，再应用新批次。
- **场景**　用 `GET B/versions` 选取版本。`POST B/versions/{version}/restore-draft` 提交当前 `draftId`，检查恢复出的草稿，修正不可用引用后再发布。恢复草稿不改变 Equipment 绑定。

## 8. 实施和切换顺序

先确认 Equipment 的参数目录、批次接口及数据库架构，再核对 `EarlyWarning.Api` 包中的模板与 `early-warning-frontend` 画面一致。部署目标和登录入口见[平台集成](05-platform-infra-and-module-integration.md)。已有驾驶舱按设备和参数逐项核对，复用一致的绑定，缺项通过批次补齐，冲突先确认共享影响。业务数据调整独立审核，EF 迁移仅变更数据库架构。

换绑后在同一实例上复查卡片、设备详情和趋势的 Tag 与单点修订。切换其他实例，确认只影响共享参数的视图。模拟故障检查见 [Mock 手册](manual/mock-data-user-guide.md#故障注入)。
