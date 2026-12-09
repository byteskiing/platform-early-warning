# Early Warning 统一 OPC 参数绑定方案

开发人员在驾驶舱模板中声明仪表使用的业务参数。运行配置和 Excel 导出都读取这份声明。场景接入一次后，现场人员只填写实际 Equipment Tag，预览并应用。同一个参数换点后，仪表、设备详情和趋势一起切换。

首期以煤制烯烃驾驶舱落地。用户设计的完整版 `CoalToOlefinsScreen` 是演示、联调和现场共用的界面。数值卡、仪表、趋势和 3D 设备详情使用同一份点位需求。现场按批次换绑，演示数据由独立 Mock 提供。其他模块可以复用 Equipment 的参数解析与绑定能力，并维护自己的画面定义。

## 1. 职责与数据流

| 所属 | 负责事项 | 权威数据 |
| --- | --- | --- |
| Early Warning | 定义仪表和指标卡、管理驾驶舱实例、导出所需点位、展示导入预览、组装运行配置 | 画面模板、场景对应的实际资产和参数模板、画面显示设置 |
| Equipment | 管理资产、OPC 服务器和 Tag、参数定义及设备参数绑定，校验并应用一批绑点变更 | `ParameterTemplateItem` 的键、名称、单位和类型，`ParameterBindingItem.AssetOpcTagId` |
| OPC Gateway | 使用 Equipment 的采集配置连接 OPC DA 或 UA，提供实时流、质量和历史 | 按 Tag ID 提供运行数据，按服务器报告连接状态 |
| Float Assistant | 提供驾驶舱引用的隐患状态和事件历史 | 隐患及其事件 |
| Mock | 按同一套画面模板提供演示和联调占位数据 | 模拟驾驶舱、实时值、历史、隐患、智能体和故障场景 |

```mermaid
flowchart LR
    T["代码中的驾驶舱模板"] --> R["EarlyWarning.Api 运行配置"]
    T --> X["EarlyWarning.Api 导出点位表"]
    X --> U["现场填 Tag 并预览应用"]
    U --> E["Equipment 参数绑定"]
    E --> R
    E -->|"服务器与 Tag 采集配置"| G["OPC Gateway"]
    R -->|"现场卡片与已解析的 Tag ID"| P["CompositeDataProvider"]
    G -->|"实时值、质量、连接状态"| P
    T --> M["独立内存 Mock"]
    M -->|"模拟配置与数据"| P
    P --> F["用户设计的完整版驾驶舱"]
    P -->|"现场趋势请求"| R
    R -->|"按 Tag ID 查历史"| G
```

`3e2f660` 已有运行配置、Excel 预览和实时订阅。现有工作簿从 `CoalToOlefinsTemplate.Points` 枚举点位，实际 Tag ID 保存在 Early Warning 的生效版本中。实施后，工作簿由实际画面声明生成，Tag 绑定由 Equipment 写入。Gateway 的采集配置和 SignalR 接口可以原样复用。 [现有工作簿](../backend/EarlyWarning.Infrastructure/Import/BindingWorkbook.cs) · [参数目录实体](../../equipment/backend/Equipment.Domain/Entities/ParameterCatalog.cs) · [OPC Hub](../../core/Platform.OPC/OPC.Gateway/Hubs/OpcHub.cs)

## 2. 前端开发如何声明参数

在 Early Warning 仓库的 `templates/coal-to-olefins.json` 维护画面模板，由 EarlyWarning.Api 随构建打包。模板记录卡片的 ID、区域、显示类型和参数引用。原布局继续由 React 组件维护，区域内的同类卡片从配置渲染。现场前端从 `runtime-config` 获取模板和解析结果，因此导表和显示使用同一服务版本的定义。独立演示随前端打包同一份模板，由 Mock 组装运行配置。

气化炉温度原来在 `LeftOperationsPanel` 用模拟 Tag `1002` 读值。改造时把原来的温度行提取为通用组件，把引用写进模板。下面的仪表和趋势有不同的卡片 ID，共用同一个参数。 [原温度行](../frontend/src/screens/coal-to-olefins/components/LeftOperationsPanel.tsx)

```json
{
  "schemaVersion": 1,
  "templateKey": "coal-to-olefins",
  "scenes": [
    { "sceneKey": "R1201" }
  ],
  "cards": [
    {
      "id": "gasifier-temperature",
      "region": "unit-parameters",
      "kind": "number",
      "fractionDigits": 0,
      "source": { "sceneKey": "R1201", "parameterKey": "GASIFIER_TEMP" }
    },
    {
      "id": "gasifier-temperature-trend",
      "region": "equipment-details",
      "kind": "trend",
      "source": { "sceneKey": "R1201", "parameterKey": "GASIFIER_TEMP" }
    }
  ]
}
```

数值区按区域渲染。`UnitParameterRow` 通过共享读取层用 `source` 找到运行点位，再按 `tagId` 订阅本地缓存中的对应值。行标题和工程单位来自 Equipment，精度和显示方式来自画面模板。各仪表共用页面级 OPC 订阅。

```tsx
{runtime.cards
  .filter(card => card.region === 'unit-parameters')
  .map(card => <UnitParameterRow key={card.id} card={card} />)}
```

新增一个已有类型的指标卡时，开发人员添加一条模板记录，填写 `sceneKey` 和 Equipment 参数项的 `Key`。源码中的模板和 Equipment 参数目录各维护自己的内容，新增业务参数时先在 Equipment 定义键、名称、单位和类型。同一画面的定制部件也从模板获取其输入引用。模板装载时校验卡片 ID 唯一、场景存在、区域和显示类型受支持，并生成 `templateRevision`。联调时校验所需参数都在目标参数模板中。

## 3. 三层映射和建站

| 映射 | 示例 | 维护时机 |
| --- | --- | --- |
| 卡片 → 场景及参数键 | 炉温卡 → `R1201 / GASIFIER_TEMP` | 开发人员随画面模板发布 |
| 场景 → Equipment 资产及参数模板 | `R1201` → 一厂气化炉资产、气化炉参数模板 | 驾驶舱建站或实际设备范围调整时配置一次 |
| 资产、参数模板、参数键 → 实际 Tag | 一厂气化炉的 `GASIFIER_TEMP` → `FurnaceTemp_PV` | 现场导入或在 Equipment 维护 |

场景映射扩展现有 `SceneBinding`，为用到 OPC 参数的场景保存 `AssetId` 和 `ParameterTemplateId`。场景资产须处于驾驶舱根资产范围。Equipment 的参数键只在同一模板内唯一，运行时由场景提供模板 ID，再按键找到 `ParameterTemplateItem.Id`。现场 ID 从部署环境选择，画面模板可以在不同站点复用。参数键按稳定接口维护，显示名称可编辑，改变参数含义时新增键并随画面一起切换。 [场景绑定](../backend/EarlyWarning.Domain/ScreenBindings.cs) · [参数目录 DTO](../../equipment/backend/Equipment.Application/DTOs/ParameterCatalogDtos.cs)

画面查点使用 `(sceneKey, parameterKey)`，Equipment 写入使用 `(AssetNodeId, ParameterTemplateId, ParameterTemplateItemId)`。当两个画面位置指向同一 Equipment 参数实例时，它们共享一次绑点。同名参数用于另一台资产时形成独立绑定。

首期从原有模拟点表中迁出已经定义的现场参数需求。以下是默认的场景归属，现场资产可在建站时另行选择。 [原演示点位定义](../frontend/src/screens/coal-to-olefins/points.ts)

| 画面场景 | 参数键 |
| --- | --- |
| `factory` | `FACTORY_TOTAL_LOAD`、`FACTORY_HEALTH_INDEX` |
| `R1201` | `OXYGEN_COAL_RATIO`、`GASIFIER_TEMP`、`GASIFIER_PRESSURE`、`QUENCH_LEVEL`、`BURNER_COOLING_FLOW`、`CARBON_CONVERSION` |
| `T1301` | `SYNGAS_OUTPUT`、`SCRUBBER_LEVEL` |
| `V-01`、`X1301` | `SLURRY_CONC`、`VENTURI_DP`，分别归属对应场景 |
| `V1303`、`V1403` | `FLASH_HP_PRESSURE`、`CLARIFIER_TURBIDITY`，分别归属对应场景 |
| `R-02`、`M-01` | `SHIFT_BED_TEMP`、`MILL_LOAD_CURRENT`，分别归属对应场景 |

装置负荷、装置健康指数、单元健康指数和设备检修状态在旧界面中有演示内容。需接入时，先明确各自资产及真实数据源，再为该指标定义参数。现场画面对缺少有效来源的项目显示对应状态。曲线使用 OPC 历史采样，显示限值和仪表刻度由画面设置管理，隐患状态由 Float Assistant 提供。

## 4. 现场导表和应用

在驾驶舱目录提供「OPC 点位」入口，进入 `/early-warning/screens/:screenId/opc-bindings`。独立配置页用 `PlatformWorkspacePanels` 的全宽正文和 `PlatformWorkspaceDetailHeader`。页内显示场景配置状态和该画面所需参数，提供「下载模板」「上传预览」「应用绑定」及批次记录。建站时选择根资产，完成场景资产和参数模板的选择。正常换点时使用同一个页面导表和应用。 [共享工作区布局](../../../docs/designer-common-design/shared-workspace-layout.md)

### 工作簿

后端遍历 `cards[].source`，结合已发布场景和 Equipment 参数目录解析需求。按实际资产、参数模板和参数项去重。导出包含尚未绑 Tag 的参数，已有映射的行预填现有 Tag。场景或目录参数缺失时，表中保留该需求并标明缺失项，选择好场景或补齐目录后可重下模板。无需先打开每个场景或渲染每张卡。

| 工作表 | 字段与用途 |
| --- | --- |
| `Configuration` | `SchemaVersion`、`ScreenId`、`ScreenVersion`、`TemplateRevision`、`BindingRevision`，用于核对模板归属和导出版本 |
| `Points` | 系统填充 `ReferenceKey`、`Scenes`、`AssetPath`、`ParameterTemplate`、`ParameterKey`、`Label`、`Unit`、`Status`。现场填写 `Tag` |

| 场景 | 实际资产 | 参数键 | 指标 | 单位 | Tag |
| --- | --- | --- | --- | --- | --- |
| `R1201` | 一厂/气化/R1201 | `GASIFIER_TEMP` | 气化炉温度 | `°C` | `FurnaceTemp_PV` |

`Tag` 的普通填法是所选资产下的 Equipment Tag 名称。设备下级资产的 Tag 可填写显式引用 `id:4312`，仍由服务端核对归属和权限。解析成功后保存实际 Tag ID。空白保留当前绑定，填写相同 Tag 不产生新版本。解除绑定走 Equipment 的显式解除操作。导入前后标签显示名、单位和资产路径均由服务端重新查询，画面使用它们展示。

### 预览、提交和回退

1. **预览。** EarlyWarning.Api 使用现有 ClosedXML 读取方式解析文件，检查表结构、大小、行数和配置版本，用当前画面重新生成允许导入的参数范围。对未知行、重复行和修改后的行身份报错。Sheet 中可读的文字只供展示，按 `ReferenceKey` 定位，服务端重新核对每项引用。
2. **校验。** Equipment 检查参数项、旧绑定及目标 Tag 是否有效，检查访问范围、Tag 启用和读访问模式、数据类型和工程单位。数值卡要求数值类型，有预期类型和单位时按目录定义验证。对问题返回行号和可操作原因。映射校验读取配置，实时采集状态在驾驶舱显示。
3. **确认。** 预览显示资产、参数、当前 Tag 和拟换入 Tag。全部变更行通过校验后，Equipment 保存含实际 ID、差异和预期版本的待应用批次，返回 `batchId` 和有效期。原绑定继续生效。
4. **应用。** EarlyWarning.Api 核对驾驶舱和模板版本，Equipment 在一个事务内复验目标版本及当前操作者的权限，合并变更行并写入应用记录。任何变更行无效时整批保持原状。无变更时直接返回结果。版本冲突返回 `409`，重新导出或预览。应用后可按 `batchId` 查结果。同一操作者因超时重试已应用的批次时返回原回执。
5. **回退。** Equipment 记录操作者、应用时间、源上下文及逐行旧值和新值。批次详情的「预览回退」把指定批次的变更倒转为新批次，检查对应行仍是原批次写入的值，再走相同的应用流程。画面场景的版本回退使用 Early Warning 的草稿与版本记录。共享参数上的改绑和回退在引用同一实例的各个画面生效。

Equipment 的现有写入接口整组保存一个资产的参数项。批量应用应在 Equipment 内部按已确认的行合并所有相关资产组，复用现有作用域授权和写入版本戳。提交事务同时保存批次回执，使用批次唯一键保证重试的幂等性。场景配置和 Tag 绑定各自在所属服务提交，导入应用只写 Equipment。预览已确定的资产、模板项和 Tag ID 用于提交，场景随后变更时避免把旧批次重定向到新资产。 [Equipment 现有绑定保存](../../equipment/backend/Equipment.Infrastructure/Services/ParameterCatalogService.cs) · [版本戳实现](../../equipment/backend/Equipment.Infrastructure/Data/EquipmentDbContext.cs)

## 5. 接口和版本

接口名为实施约定。配置与导入沿用用户身份，接口变更后重新生成客户端。

| 服务 | 接口 | 请求和结果 |
| --- | --- | --- |
| EarlyWarning.Api | `GET /api/v1/early-warning/screens/{id}/runtime-config` | 返回生效场景、模板版本、绑定版本、卡片、解析点位和逐点问题 |
| EarlyWarning.Api | `GET /api/v1/early-warning/screens/{id}/opc-bindings/template` | 下载当前 OPC 点位工作簿 |
| EarlyWarning.Api | `POST /api/v1/early-warning/screens/{id}/opc-bindings/preview` | 上传 `file`，返回 `batchId`、行差异和问题 |
| EarlyWarning.Api | `POST /api/v1/early-warning/screens/{id}/opc-bindings/apply` | 提交 `batchId`，返回已应用回执与绑定版本 |
| EarlyWarning.Api | `GET /api/v1/early-warning/screens/{id}/opc-bindings/imports/{batchId}` | 查询授权的批次状态和回执，处理请求超时后的结果确认 |
| EarlyWarning.Api | `POST /api/v1/early-warning/screens/{id}/opc-bindings/imports/{batchId}/restore-preview` | 在批次详情生成待应用的逆向变更 |
| EarlyWarning.Api | `POST /api/v1/early-warning/screens/{id}/opc/history` | 使用场景、参数键和对应版本解析当前 Tag，授权后查询历史 |
| Equipment.Api | `POST /api/v1/equipment/parameter-catalog/resolve-batch` | 按资产、模板和键批量解析，参数未绑定时仍返回定义和对应状态 |
| Equipment.Api | `POST /api/v1/equipment/parameter-catalog/bindings/batch/preview` | 校验行差异，登记待应用批次 |
| Equipment.Api | `POST /api/v1/equipment/parameter-catalog/bindings/batch/apply` | 对已预览批次复验并原子写入 |
| Equipment.Api | `GET /api/v1/equipment/parameter-catalog/bindings/batch/{batchId}` | 返回授权的批次状态和回执 |
| Equipment.Api | `POST /api/v1/equipment/parameter-catalog/bindings/batch/{batchId}/restore-preview` | 用原回执生成逆向差异，校验当前值和可恢复性 |

| 版本 | 作用 |
| --- | --- |
| `templateRevision` | 标识用于渲染和导表的模板内容，旧模板工作簿需重新下载 |
| `screen.activeVersion` | 标识当前驾驶舱的已发布场景与其他画面绑定 |
| `bindingRevision` | 标识 Equipment 解析结果，Tag 改绑可在画面版本不变时独立刷新 |
| `referenceRevision` | 标识单点解析结果，历史请求用它校验该点，避免与换绑前的结果混用 |

预览保存受影响参数组的版本及旧、目标 Tag 元数据版本，在 Equipment 事务中重新核对。运行配置的点位条目可采用以下结构，字段值仅作示例。

```json
{
  "sceneKey": "R1201",
  "parameterKey": "GASIFIER_TEMP",
  "label": "气化炉温度",
  "unit": "°C",
  "tagId": 4312,
  "serverId": 7,
  "bindingStatus": "bound",
  "referenceRevision": "example-point-revision"
}
```

批量解析包含未绑定、参数缺失、Tag 失效和权限不足等逐点状态。权限不足时仅返回该画面上授权的必要状态，实际 Tag ID 和资产扩展信息由 Equipment 授权裁剪。现场查看沿用驾驶舱读取权限和上游资产权限。导表、预览和应用校验驾驶舱写权限，Equipment 对变更范围复用现有 OPC 标签编辑授权。页面只订阅获得读权限的 Tag，Gateway 按用户权限确认订阅。历史查询继续沿用 Early Warning 验权后调用 OPC Gateway 的服务身份，并在查询完成后复核参数引用。 [参数目录现有解析与授权](../../equipment/backend/Equipment.Api/Controllers/ParameterCatalogController.cs) · [现有历史解析](../backend/EarlyWarning.Application/CockpitQueries.cs)

## 6. 驾驶舱取值、刷新和异常

运行配置按 `(sceneKey, parameterKey)` 建索引，渲染卡片、筛选设备详情和查询趋势都查同一索引。页面级订阅管理器汇总真实来源的有效 Tag ID，去重后通过一个 SignalR 连接订阅。卡片订阅自己的值和所属服务器状态。复用已有 500 ms 合批和断线立即刷新的行为。 [实时 Provider](../frontend/src/providers/realOpcProvider.ts)

- 初次打开、页面重新获得焦点和应用成功时刷新配置。长期打开的大屏在可见状态按 30 秒间隔刷新配置，这是首期的默认刷新目标。版本未变时保留原订阅。收到新版本时增删对应订阅，清除受影响点的旧缓存，等待新快照。Tag 重新映射、页面切换或数据源切换时丢弃晚到的旧回调。实时值继续由 Gateway 推送。
- 现场模式中，未绑定显示「未配置」，已绑定但未收到有效值显示「等待数据」。Tag 失效、质量异常和服务器离线各自显示状态。单个点位或服务器的异常由对应卡片处理，其他点继续更新。实时界面保留采样时间。变化订阅的平稳值按连接状态与质量判断，周期采样的过期判定按采集周期配置。
- 仪表恢复使用原有样式与布局。参考上、下限使用已配置显示范围，进度指针、数字和状态都依据选定来源的值与质量。真实历史只展示所查 Tag 的有效采样，缺少采样时显示空状态。重新绑定后清掉旧曲线缓存，以新点位版本查询。
- 实时值、趋势和来源状态由 `CompositeDataProvider` 按画面上下文交给相应 Provider。现场、演示和联调使用相同的视图数据结构。模式或来源变化时清理受影响的订阅、缓存和异步请求。

## 7. Mock 保留与分批接入

### 一套界面和三种数据配置

`ScreenViewerPage` 按驾驶舱模板注册入口渲染完整版 `CoalToOlefinsScreen`。现有 `PlatformCockpit` 中的现场配置读取、OPC 订阅、真实趋势和隐患读取移入数据提供层。完整版接齐上述链路并验证原设计的 3D、卡片、抽屉及分析交互后，收敛到这一个画面入口。浮层、数值格式和布局由现有组件维护。当前散落在组件内的演示初值、固定历史、隐患和巡检文案迁入 Mock，与真实数据可用状态分开。 [现有画面分流](../frontend/src/pages/ScreenViewerPage.tsx) · [完整版画面](../frontend/src/screens/coal-to-olefins/CoalToOlefinsScreen.tsx)

| 模式 | 数据来源 | 使用场景 |
| --- | --- | --- |
| 演示（Demo） | 目录、运行配置、OPC 实时和历史、隐患及智能体都由 Mock 提供 | 客户演示、单独启动前端。数据齐全，统一显示「演示数据」 |
| 联调（Hybrid） | 通过集中配置按域启用真实来源。首批启用现场目录与配置、OPC 实时和历史、隐患读取，智能体可暂用 Mock | 开发和测试环境逐批迁移。页面标明「联调」，使用 Mock 的面板或点位单独标明来源 |
| 现场（Real） | 已接入能力走真实来源，未接入能力和未绑定点分别显示状态 | 正式站点。源缺失、无权限、断线、坏质量或缺少历史时展示相应状态 |

`CompositeDataProvider` 维护 `screens`、`opc`、`warning`、`agent` 的集中配置。实施时处理以下依赖。

- `screens` 决定驾驶舱列表、实例 ID 和运行配置来源，现场域使用真实驾驶舱上下文。真实 OPC 与真实隐患需要现场实例。以 Mock 目录启动的演示走演示上下文。
- 同一个 OPC 点的实时值和历史使用同一来源及绑定版本。真实路径继续由 EarlyWarning.Api 解析语义键和历史权限，由 Gateway 提供值。`warning: real` 首批接入 `/hazards` 和事件历史的读取能力。演示里的触发和恢复操作在 Mock 内完成，真实处置使用 Float Assistant 的授权入口。
- 现有 `setMode` 可以分别更新 OPC、隐患和智能体模式，但 `listScreens` 仍读取 `dataMode.opc`，目录写操作当前走 Mock。实施时分别明确目录读写能力和配置来源，由同一个模式配置约束视图、目录、订阅和历史。各域只按已经接通的 API 启用。 [现有 Provider 路由](../frontend/src/providers/compositeDataProvider.ts) · [现有现场接口](../backend/EarlyWarning.Api/Controllers/ScreensController.cs)

**OPC 分批换绑。** 现场可先为导出表中的一批参数填实际 Tag，已绑定项更新，其他项显示「未配置」。联调环境可额外选定需要演示的场景或逻辑点位，由 Mock 为这些尚未绑定的点提供占位值和历史，并在画面标注「演示」。判断依据是实际配置明确返回未绑定且该点在联调占位范围中。绑定应用后，下一次配置刷新同时把该点的实时和历史切到真实来源，清掉原模拟值。生产接入验收后移出占位范围。真实点发生无权限、坏质量、断线或历史缺失时保持真实状态，与未绑定占位分别处理。

真实 Tag ID 和模拟 Tag ID 可能重复，服务器 ID 也一样。缓存和回调按来源及驾驶舱会话隔离，卡片通过逻辑引用查当前指定来源。切换时停止受影响的定时器或订阅，清理历史查询并丢弃旧回调。演示值、模拟 ID 和模拟隐患只存在于演示 Provider。真实导表、批次预览与 Equipment 写入仍使用实际场景和点位目录。

### 目录、打包和退役

- 浏览器 Mock 放在与 `frontend/`、`backend/` 平级的 `mock/`。迁移 `seedData`、`opcSimulator` 和 `faultInjector` 的模拟核心，以及组件内的演示数据。`mock/index.ts` 导出创建 Provider 的入口。业务前端只由 `providers/mockBridge.ts` 延迟加载，公共契约和画面模板由两侧共享。静态测试限制组件直接引用 Mock 目录。
- 独立前端用 `npm run dev:standalone` 启动并加载浏览器 Mock。平台 dev 可以并行启动真实 API，通过联调配置逐域接入。IIS 演示发布为包含 Mock 分包的静态前端，运行时配置启用演示入口。正式发布使用构建阶段排除 Mock 的前端产物，验收时检查产物与入口。演示入口的运行时开关只控制是否可选，构建配置决定产物包含哪些代码。
- 当前 `mock-server/` 提供 HTTP 和 SignalR 测试。浏览器 Mock 的故障注入和独立启动测试完成后，迁移现有 8299 端口用例。真实 SignalR 的连接、授权、快照和重连继续在隔离的 Gateway 环境验证。三种环境验证通过后退役 8299 的运行依赖、旧启动脚本中的服务拉起和 `EarlyWarningMockUrl` 注入，同步更新模块协作指引与演示手册。最终退役 Mock 时移除独立目录、桥接和模式配置，画面模板和现场 Provider 继续使用。 [现有 Mock 模拟器](../mock-server/opcSimulator.mjs) · [现有测试启动配置](../frontend/playwright.config.ts) · [现有 IIS Mock 注入](../../../utilities/DevStackLauncher/Deployment/Installer.Deployment.cs)

## 8. 实施和切换顺序

| 顺序 | 所属仓库 | 交付及完成条件 |
| --- | --- | --- |
| 1 | Early Warning | 统一完整版画面入口和逻辑参数读取，先保持现有演示可用。用同一张炉温卡验收模拟数据与真实配置的视图契约。 |
| 2 | Equipment | 在现有参数目录内添加批量解析、预览应用和批次记录。确保单资产编辑与批量应用共享版本检查。用两个资产验证其中一行失败时整批无写入。 |
| 3 | Early Warning | 打包 `coal-to-olefins` 模板，扩展场景参数模板引用，从同一个模板生成运行清单和 Excel。用 `R1201 / GASIFIER_TEMP` 跑通导出、换绑、同一张卡切真实值及历史，再逐批接入其余参数。场景、隐患和显示设置继续由原有画面草稿管理。 |
| 4 | Early Warning | 将模拟逻辑迁至独立 `mock/`，接入按域联调、独立启动和 IIS 演示产物。迁移故障测试，三种环境验证后退役独立 Mock 运行进程。 |
| 5 | 部署与数据 | 看齐各环境的资产、参数模板和采集点，处理已有驾驶舱绑定，部署受影响服务并验收。生产变更使用所属模块自己的迁移和部署流程。 |

**已有驾驶舱的切换。** 空环境直接使用新模板。已有实例先从 Early Warning 的生效版本导出场景、参数、资产、Tag ID 和显示限值，按当前 Equipment 目录生成迁移预览。同一参数已有同值绑定时复用，空绑定时通过批次补齐，存在不同映射或多个画面争用同一参数实例时逐项核对。现场的限值保留在画面侧。确认迁移后的结果再切到统一读取，并在同一次切换关闭旧的 OPC Tag 写入入口。已有历史记录保留供核对，新生效版本的物理 Tag 由 Equipment 解析。旧 Excel 重新从新入口下载。数据迁移通过独立的受审操作执行，EF 迁移仅提交 schema。

**部署前置。** Gateway 已有 Early Warning API 的路由。当前根模块清单中的 Early Warning 只登记了前端发布目标，`EarlyWarning.Api` 的构建与 Windows 服务发布登记须在联调部署前完成核对和补齐。部署先提供 Equipment 新接口和所需 schema，再发布 EarlyWarning.Api 和前端并更新相关模块引用，按平台部署流程验证本次目标。 [模块清单](../../../modules/module-manifest.json) · [网关路由](../../core/api-gateway/appsettings.json) · [现有 OpenAPI 开发流程](06-data-source-inventory-and-platform-api-extension.md#开发与接入)

## 9. 验收与验证

**最小验收场景。** 气化炉温度数字卡、设备详情和趋势引用 `R1201 / GASIFIER_TEMP`，Excel 只出现一行。绑定非演示 Tag A 并应用，数字和趋势都读取 A。将表中的 `Tag` 改为同一设备的 B，再预览及应用。确认两次应用之间无须改前端，运行配置切换到 B，画面不再消费 A 的旧帧与旧曲线。

| 验收项 | 预期结果 |
| --- | --- |
| 自动导出 | 模板新增一张引用已有参数的标准卡后页面渲染新卡，Excel 同一参数仍一行。引用另一个已定义但未绑定的参数时，Excel 自动多一行。 |
| 完整界面与演示 | 三种模式均使用用户设计的完整版画面。单独启动前端及 IIS 演示产物时，Mock 提供全套演示数据，无需额外 Mock 服务。正式产物的构建结果不包含 Mock 数据和入口。 |
| 按域与点位逐步接入 | 联调时真实炉温与演示智能体可同时显示，演示范围明确可见。已选定的未绑定温度点可在联调演示，应用真实绑定后实时和趋势一起切换。断开真实来源后显示异常状态，其他点继续更新。 |
| 不同站点 | 两张驾驶舱使用同一画面模板，不同站点或设备绑定不同 Tag。切换驾驶舱时值、质量和订阅按实际资产分开。 |
| 预览边界 | 空白保留。单位、类型、资产越界、权限不足、未知键、重复行和过期文件返回相应问题。预览阶段实时订阅保持当前版本。 |
| 原子与并发 | 混合有效和无效行时均保持原绑定。两个批次并发修改同一参数组时一个提交，另一个返回冲突。已提交批次的重试返回同一回执。 |
| 实时隔离 | 一个 OPC 服务器断开时，其他服务器和 3D 操作继续，包括同位数的两台 DA 服务器。混入坏点或慢点时，同服务器的其他健康点仍刷新。网关通道恢复后重新订阅当前版本。 |
| 历史和权限 | 正在查询的点换绑时，旧版本结果不进入新卡。无权读取的点不会订阅或查询。 |
| 回退 | 生成上一批次的逆向变更并预览。对应行被再次修改时报告冲突，正常回退后同一参数的所有视图一起恢复。 |

实施验证覆盖模板校验和导出、Equipment 批量应用与授权、Early Warning 运行配置和历史、前端 Provider 差量订阅与 Mock 切换。运行 Equipment、Early Warning 后端测试，数据库集成使用 Windows SQL Server LocalDB 的独立测试库。跨模块后端变更构建 `UnifiedPlatform.slnx`。Early Warning 前端运行 `npm run typecheck`、`npm test`、`npm run build`。用隔离的 Mock 和 OPC 测试环境执行坏点、断线和换绑验收，核对驾驶舱实际订阅的 Tag ID 与 Equipment 生效映射。
