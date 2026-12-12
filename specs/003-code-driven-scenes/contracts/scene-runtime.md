# 驾驶舱开发与运行契约

[规格 003](../spec.md) · [操作样例](../quickstart.md) · [实际接口测试](../../../backend/EarlyWarning.Tests/ScenePlanWorkflowTests.cs)

## 已实现的后台契约

请求使用现有平台身份，配置和发布需驾驶舱写权限。Equipment 另查目标资产和采集资产的权限。下表的 `B` 表示 `/api/v1/early-warning/screens/{id}/bindings`，`R` 表示 `/api/v1/early-warning/screens/{id}`。

| 操作 | 接口 | 契约 |
| --- | --- | --- |
| 新建驾驶舱 | `POST /api/v1/early-warning/screens` | 选择授权根资产；带场景类型目录的新屏在同一创建操作中生成唯一全厂根和初始草稿。已有固定位置屏保持原样 |
| 取类型和编号 | `GET B/scene-types`、`GET B/options/scenes` | 前者返回 `templateKey/revision/types` 和 `anchors`，包括类型号、父类型、中文名及参数需求。锚点只公开 `anchorKey` 和 `sceneTypeKey`，模型键只供布局解析。后者的 `directory` 给出场景短号、原位置键或实例键、父键、类型号和投用状态 |
| 取可编辑树 | `GET B/scene-plan` | 返回完整 `ScenePlanInput`，包括未投用行，可直接修改再提交。没有实例树时返回空数组。现有固定场景的绑定在 `GET B/draft` |
| 整树保存 | `PUT B/scene-plan` | 请求体见[15 行示例](../examples/scene-plan.json)。返回新 `draftId` 和 `bindings`，包含 `plan.instances` 和 `scenes`。未提交的行从草稿删除。原 `PUT B/draft` 不能替换实例身份或重置编号 |
| 选参数模板 | `GET B/options/scenes/{sceneKey}/assets/{assetId}/coverage` | 草稿实际启用的必需键和可选键，对照每个适用模板，返回缺键、已绑定数量及问题 |
| 核对要求 | `GET B/draft/{draftId}/opc-bindings/requirements` | 每个可写目标一行。`referenceKey` 对应资产、模板、模板项。`sceneLabel` 用于显示。单点选择可用同前缀下的 `options/{referenceKey}/tags?query=...` |
| 下载和预览 | `GET B/draft/{draftId}/opc-bindings/template`、`POST B/draft/{draftId}/opc-bindings/preview` | 下载可重复传 `referenceKey` 分批。上传用 multipart 的 `file`。单点改绑可用 `POST .../preview-point`，提交 `referenceKey/tagId/expectedTagId/bindingRevision` |
| 应用绑定 | `POST B/opc-bindings/apply` | `{"batchId":"…"}`。EW 复查版本、归属和授权，Equipment 按预览时的版本原子提交。`GET B/opc-bindings/imports/{batchId}` 查回执 |
| 质检 | `POST B/check` | `{"draftId":"…"}`。返回 `canPublish`、`issues`、`bindingRevision`、场景数、投用数、必需点及已绑定数。`equipmentCoverage` 给出计划、已建、投用、漏建、未投用和计划外资产 |
| 发布 | `POST B/apply` | 实例树提交 `{"draftId":"…","bindingRevision":"…"}`。服务端重算质检。成功后返回版本，重复请求同一已发布草稿返回同一回执 |
| 版本及差异 | `GET B/versions`、`GET B/versions/{version}` | 列表按版本倒序返回 `version/appliedBy/appliedAt/draftId`；单个版本返回版本信息及不可变的 `bindings` 快照，供配置页比较草稿 |
| 读取 | `GET R/runtime-config`、`GET R/runtime-config/instances/{sceneKey}` | 全屏或已投用的所选子树。`instances` 给出身份，`scenes` 给出授权的业务资产，`modelScenes` 把当前布局模型键映射到可用场景实例键，`cards` 引用逻辑点，`points` 只给可读点，其余进入 `issues` |
| 回读历史和隐患 | `POST R/opc/history`、`GET R/hazards?version=…&sceneKey=S0004` | 历史提交 `version/sceneKey/parameterKey/referenceRevision/from/to`，不接受客户端指定 Tag。隐患只取树内已绑定的准确资产 |
| 回退 | `POST B/versions/{version}/restore-draft`、`POST B/opc-bindings/imports/{batchId}/restore-preview` | 恢复场景时传当前 `draftId`，生成新草稿后重新核验。逆向批次单独预览、应用，须在当前允许的绑定范围内 |

省略 `draft/{draftId}/` 的工作簿和点位接口在已有生效版本时读取生效版本，否则读取当前草稿。草稿保存、点位提交和场景发布是三个独立操作。两库之间没有分布式事务。工作簿每次最多 1000 项，文件最多 2 MiB。空格不修改绑定。名称只在当前业务资产精确匹配，跨采集资产用 `id:<tagId>`。

### 编号、绑定和冲突

- 原固定画面允许分批接点。已选参数模板至少要命中该位置的一项需求，未接和缺少的其他项会在运行时返回缺口。实例树发布检查全部投用实例的必填项和已选可选项，任一缺项都要先处理或明确停用相应实例。

- `reference` 与 `parentReference` 仅在请求中连行。新实例省略 `sceneInstanceId`。既有对象沿用服务端返回的 GUID。短号由服务端生成，客户端不能传入自选号或实际 Tag。一次只能有一个全厂。装置、单元和设备可以重复。
- `anchorKey` 从 `GET B/scene-types` 返回的位置中选择，必须匹配类型和父实例范围。两个同型锁斗可以分别占用 `lock-hopper-a` 和 `lock-hopper-b`。同类型只有一个位置时允许省略。运行配置的 `modelScenes` 仅含能唯一定位且有权访问的已投用对象。位置缺失、歧义或权限撤销时不借用邻近实例。
- `displaySource` 是原固定卡片的显式展示来源。同一类型多个实例时最多指定一个，未指定时全部使用带实例号的卡片 ID，不默认选第一台。选择单个实例后，原卡片 ID 指向所选对象。卡片 ID 不参与业务查点。
- `collectionAssetId` 只允许本屏授权根内的祖先。一个设备的多个卡片可以复用一个点。不同设备的同名指标共享同一 Tag 会报 `duplicate_equipment_measurement`。直接在 Equipment 改绑后，EW 下次解析重新判断，故障只影响冲突项。
- 绑定检查和导表的 `bindingRevision` 描述所选范围。运行时另算摘要。历史的 `referenceRevision` 绑定屏、版本、实例、参数、物理来源及 Equipment 的 `sourceRevision`。读历史前后重新取值，避免错接。
- `400` 表示请求或字段不合法，`404` 表示当前范围没有该对象，`409` 表示草稿、模板或点位修订已改变，`422` 返回结构或发布问题。`POST B/check` 返回问题清单，预览有错误时不提供可应用的批次。
- 当前模板由三个文件组成，[场景类型](../../../templates/coal-to-olefins.scenes.json)、[固定位置](../../../templates/coal-to-olefins.positions.json)、[画面声明](../../../templates/coal-to-olefins.json)。加载时核对父类型、编号、业务键和每张卡片的归属。三份 UTF-8 文本统一换行后计算修订。模板内容变更后，修订不一致的已发布实例树会拒绝解析。生产升级前须先验证对应模板包及回退方案。

## 画面前端设计（待实施）

配置页与接口已实施。以下 TypeScript、画面组件注册、角色、位置、选择和额外接口是后续画面设计；实际后台请求遵循上表。

新屏放在 `frontend/src/screens/<templateKey>/`。工艺对象与参数需求以[离线设计资料](offline-design.md)为依据并随迭代核对，不以设计冻结阻塞配置。下方 TypeScript 是生成结果的示意。开发者编写 React 与 Three.js 代码实现画面、交互与联动。通过 `frontend/src/screens/registry.ts` 按模板懒加载实现 `RegisteredScreenProps` 的入口。下面是 [炉温样例](../examples/multi-instance.json) 中一种类型的完整声明。

```ts
export const gasifier = {
  kind: 'equipment',
  name: '气化炉',
  parentTypes: ['gasification-unit'],
  modelKey: 'gasifier-vessel',
  placement: { mode: 'repeat' },
  points: {
    GASIFIER_TEMP: {
      name: '气化炉温度',
      dataType: 'Double',
      unit: '°C',
      required: true,
      uses: [
        { cardId: 'unit-gasifier-temperature', purpose: 'value' },
        { cardId: 'gasifier-temperature-value', purpose: 'value' },
        { cardId: 'gasifier-temperature-trend', purpose: 'history' }
      ]
    }
  }
} as const satisfies SceneTypeDefinition
```

`uses` 记录参数的消费位置，供类型检查、导表和质检追踪。它不描述组件、颜色、坐标或布局。同一个需求可以由数字、图形、趋势或 Three.js 动画消费。类型化的读取函数按“使用位置 → 所属类型和参数键”解析，编译期限制实例类型，运行期校验当前屏和版本。

```tsx
function UnitPanel({ unit }: { unit: Scene<'gasification-unit'> }) {
  const furnaces = useChildren(unit, 'gasifier')
  return <section>{furnaces.map(furnace =>
    <FurnaceRow key={furnace.sceneInstanceId} furnace={furnace} />
  )}</section>
}

function FurnaceRow({ furnace }: { furnace: Scene<'gasifier'> }) {
  const temp = useReading(furnace, 'unit-gasifier-temperature')
  return <TemperatureRow title={furnace.displayName} reading={temp}
    onOpen={() => openEquipment(furnace.sceneInstanceId)} />
}
```

开发者自由编写 `TemperatureRow`。详情组件取得同一炉子实例，分别调用 `useReading(furnace, 'gasifier-temperature-value')` 和 `useHistory(furnace, 'gasifier-temperature-trend', range)`。无数据时读取函数仍返回明确状态。现场不用为三个位置分别选 Tag，也不能上传组件或执行脚本。

### 构建与注册

1. 根据确认的业务语义生成 `definition.ts` 和运行清单，或校验当前运行声明与设计逐项一致。类型与参数语义仅在设计源维护。构建通用声明时禁止读取项目实例文件、网络、环境变量或当前时间。组件、模型加载函数和 CSS 留在前端。独立开发与 Mock 消费同一份声明。
2. 构建校验父子关系、命名、键唯一性、使用位置、预设位置、参数完整性和注册项，输出只读 JSON 清单。建议用确定顺序的紧凑 UTF-8 JSON 字节计算 SHA-256，十六进制小写结果作为 `templateRevision`。修订值在清单外保存。API 直接校验打包字节，不跨语言重新序列化计算。样例的 `manifest` 按原字段顺序紧凑序列化即可复算。
3. 前端、API、Mock、工作簿和测试读取同一产物。API 注册目录按 `(templateKey, templateRevision)` 索引，不再为某款屏维护 C# 场景常量、卡片类型枚举或第二份手写 JSON。模板目录仅装载受信构建产物。
4. 前端声明每个渲染入口明确支持的修订。构建时检查定义与入口一一可达。新增类型、修改参数语义、关系或预设位置会产生新修订。只改样式可沿用数据修订，由应用构建版本追溯视觉变化。仍被已发布屏引用的修订必须有可用渲染器，缺失时阻止该版本部署或显示明确的不可用状态。
5. 组件测试实际打开对应视图，记录读取过的 `(sceneInstanceId, cardId)`，覆盖数值、历史、2D、3D 和交互分支。声明存在但从未渲染、趋势按钮不可用或读取未声明的键均需报告。无需通过扫描 TSX 文本推断业务需求。

## 多个候选对象时如何取值（前端规划）

| 业务问题 | 代码的选择方式 | 缺少目标时 |
| --- | --- | --- |
| 这台炉多少度 | 显式传入炉子实例 | 只显示这台炉的缺项或质量状态 |
| 这个单元有几台炉、各多少度 | 遍历当前单元下全部投用的 `gasifier`，按实例逐行显示 | 返回空列表，质检对照计划数量 |
| 当前选中哪台炉 | 点击列表、模型或卡片得到实例 ID，校验属于当前单元 | 清空旧选择并提示选择，禁止按排序默认取第一台 |
| 工艺规定只看主炉 | 代码声明单值角色、目标类型、允许范围和必需性。现场显式选中目标实例，记录 `(ownerInstanceId, roleKey, targetInstanceId)` | 缺少、越界或多选均报错。没有主炉概念的画面不设置这个角色 |
| 气化单元显示制浆单元浓度 | 声明同一装置内的供浆关系，显式指向储槽实例，显示来源名称 | 无关系就不借用另一单元的数据，多路供浆按代码定义列表 |
| 全厂总负荷、单元健康指数 | 读取对应汇总对象上有工艺定义的参数。计算由已批准的数据源负责 | 缺口径或来源时标记缺项，禁止随意求平均或取一台代替 |

关系只引用同屏、同版本、已投用且有权的目标。关系不递归找点。关系目标、实例归属或投用状态改变时，重新验证所有引用。导表和质检按所选版本及投用范围展开，不能随当前操作者选中哪台而变。

## 2D、3D 与导航（前端规划）

- 路由 `/early-warning/screens/:screenId` 唯一打开一块现场屏。用 `focus` 记录聚焦实例 ID，`equipment` 记录抽屉实例 ID，`view` 记录 2D 或 3D。按实例树还原父路径。地址栏、前进后退、面板和模型双向同步。无效目标清空并提示，不跳到同名对象。独立 BAT 的演示入口由 Mock 目录显式指定。
- 保留 `factory / plant / unit` 聚焦和 `ITwinSceneController`。控制器收到实例、父路径、位置和模板定义，拾取事件返回实例 ID。模型局部节点使用工艺角色，不能解析设备编号前缀。切父节点清理旧选中、悬停、抽屉、历史和高亮。
- `repeat` 由代码按实例生成列表、2D 图元或重复模型组，代码决定分页、间距和细节层次。`anchors` 从代码提供的固定位置中选，按父实例检查占用，模型子节点共用本地坐标。列表排序不挪动已分配的位置。纯背景无资产、无点击和数据承诺。
- 试点中装置、单元、设备都使用 `repeat`。总图上的“气化区”作为分区入口，点开后列出该区所有装置，再按所选实例加载对应的局部场景。第三套装置复用相同视图，无需在总图增加硬编码入口。分区图标不能代表其中某一台设备的读数。
- 仅在必须还原实际空间位置的视图使用 `anchors`。位置不足或冲突允许保存草稿，必需空间视图无法放置时阻止该实例投用。现场不编辑坐标、管线和相机脚本。
- 2D 暂停渲染，重新进入 3D 恢复本次选择。切屏和卸载释放渲染循环、监听器、订阅与 WebGL 资源，共享模型按引用管理，重复释放安全。

## 业务关系与验收扩展（规划）

EW 应用层提供一个按明确版本解析需求的入口。草稿预览、发布检查、工作簿、运行配置和历史复核共用相同的解析规则。按用途投影所需字段，不允许浏览器指定任意物理 Tag 查询历史。

1. 服务端验证当前用户的画面、操作和资产权限。锁定屏、模板修订及草稿或已发布版本。按实例树和本批范围展开每种类型的必需点和已选可选点。缺少资产、模板或参数项时保留带原因的需求，不能在过滤时丢失。
2. 按相同参数模板及所需键集合，分段批量解析多个资产。结果按实例分发。模板项按完整业务键匹配，检查角色、值类型、工程单位、启用和可读状态。对必需项逐项检查，不以“命中任意一个”作为完整条件。
3. 将每项投影为实例 ID、参数键、所有使用位置、解析状态和单点修订。授权通过才附带 `tagId`、有效服务器、单位及允许的来源信息。缺项和失败定位到具体实例，越权结果隐去目标资料。工作簿再按 [Equipment 绑定目标](../data-model.md) 去重。
4. 批量读取按上游独立限时、限并发。配置解析不等待 OPC 现场样本。已有健康订阅继续运行。订阅仅覆盖当前视图、必要的上层汇总和已打开的详情，按物理来源合并，引用归零才释放。视图外必需的报警通知继续按生效范围订阅。

### 需求、投用和来源的判定

| 检查对象 | 判定规则 |
| --- | --- |
| 完整计划 | 永远保留计划缺口、待建档和未投用项。质检可按父对象、类型、实例和参数下钻。人工排除需要记录具体范围和原因 |
| 草稿工作簿 | 展开草稿中拟投用的全部实例，包括未变更的部分。待建或暂不投用项只进入缺口清单。工程师通过修改草稿把下一批纳入预览 |
| 生效工作簿 | 只展开当前已发布的投用实例。草稿的增删不影响现场换点范围 |
| 参数必需性 | 场景 `required` 与本次选择决定本屏需求。Equipment 的 `IsRequired` 决定参数目录完整性。分列两种检查，不能把无消费位置的目录项自动加到画面，也不能因目录项可选而忽略本屏必需点 |
| 来源证明 | 采集方式和计算定义由 Equipment 提供。自动化工程师按点核对测量位置或计算依据，记录“现场采集、核准计算、演示、待核实”及证据。以 Tag 和来源修订关联核对结果，改址、换点、计算定义或依赖变化后重验。禁止仅凭命名、质量或时间戳推断真实来源 |

### 待扩展的接口能力

- 建屏时选择可安装的模板及修订。当前由安装包决定可用模板。
- 在 `scene-plan` 上补充业务角色和空间位置。在 `check` 上补充版本差异、受影响的发布引用和逐项处理入口。保留现有的屏内短号，接口仍以 `sceneKey` 选择实例。
- 独立提供已授权草稿的运行预览，与生效画面隔离。核验台账记录版本、测量来源和验收证据。

### 批次、版本和故障边界

- **工作簿。** 升级文件格式，保留单一“目标 Tag”可编辑格、空白不改和只读引用说明。附带屏、模板修订、上下文、草稿 ID 或生效版本、绑定修订。已上线屏也能导出下一批草稿。按区域和批次拆分，保留上传、解压、每表行数及公式限制。超过上限时显式分批，原子性以一次 Equipment 提交为界。
- **应用绑定。** Equipment 接受有权的确定目标，复核原值、目标、类型、单位与版本，原子写入并返回可重查的批次回执。EW 预览列出有权看到的已发布引用，无法完整判断时标明影响未核全，不能宣称无影响。取消预览不写入。应用后即使草稿被丢弃，共享参数变更仍会生效。
- **发布画面。** 重新取 Equipment 结果并核对复核凭据。发现变化要求重新质检。EW 和 Equipment 各自提交，跨库没有原子保证。发布后检测到来源变化时，标记受影响项待复验并刷新运行配置，禁止拿旧回执证明新绑定。恢复场景版本创建新草稿，恢复 Tag 另走 Equipment 逆向批次。
- **运行版本。** `bindingRevision` 标记本次解析集合，`referenceRevision` 标记单点的业务归属、模板项、Tag、有效服务器、地址或计算定义、类型和单位。可见页面每 30 秒内发起配置复查，恢复焦点和提交后立即复查。换屏、版本、来源或单点修订时撤销相应请求，丢弃过期事件及历史，未变化的健康点保持订阅。
- **实时数据。** 物理点按 Tag 指定服务器或资产实际继承的服务器判定。计算点单独校验来源和依赖。实时、历史、普通编辑和批量预览共用同一解析口径。断线按服务器隔离，质量和时间戳按点判定。演示常量即使质量为 Good 也不能通过现场来源验收。独立 Mock、明确的联调占位和现场模式沿用 [001](../../001-unified-opc-parameter-bindings/spec.md)。
- **隐患。** 全屏按隐患 ID 去重，单元只筛选本实例及树下已投用的准确资产，角色引用、Tag 采集资产及未绑定后代不扩大范围。快照、事件历史和订阅沿用 [002](../../002-hazard-live-projection/spec.md) 的授权、通知后回读、30 秒轮询及焦点恢复。通知失败不影响 OPC，资产读取失败不能显示为零隐患。
