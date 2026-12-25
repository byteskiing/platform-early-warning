# 平台入口与会话

IIS 目标 `early-warning-frontend` 同时发布 MF2 清单和独立单页应用。Shell 在 `/early-warning` 精确匹配目录，加载[联邦入口](../frontend/rsbuild.config.mjs) `./Routes`。目录内的配置、台账和筛选使用查询参数，驾驶舱详情由[独立应用](../frontend/src/StandaloneEarlyWarningModule.tsx)承接。开发时前端默认监听 5199，Shell 通过 `EARLY_WARNING_URL` 指定远程模块地址。

| 地址 | 用途 |
| --- | --- |
| `/early-warning` | [驾驶舱目录](../frontend/src/workspace/ScreenListPage.tsx)，`q` 保存搜索词，`view=list` 切换到列表 |
| `/early-warning?screen=<screenId>` | [驾驶舱数据配置](../frontend/src/workspace/OpcBindingsPage.tsx)，`tab=scenes` 打开场景实例，`scope` 选择草稿或生效版，`batch` 定位点位批次 |
| `/early-warning?view=hazards` | 工艺过程智能预警系统直接通过 MF2 加载智慧导航系统（Float Assistant）的 `./HazardWorkspace`，共用台账、详情和读写权限。新增使用 `mode=new`，编辑使用 `mode=edit&hazardId=…`，返回保留筛选与分页。Shell 只提供平台路由和会话。 |
| `/early-warning/screens/:screenId` | [全屏驾驶舱](../frontend/src/pages/ScreenViewerPage.tsx)，`list` 保存返回目录时的查询条件 |
| `/early-warning/auth/callback`、`/early-warning/auth/silent-renew`、`/early-warning/signed-out` | 独立应用的交互登录、静默续期与登出回跳页 |

现场链接优先使用实际驾驶舱 ID。以模板键打开时，只有一块同模板的授权驾驶舱才能唯一定位。跳转、返回和切换数据源的参数由[导航函数](../frontend/src/workspace/screenNavigation.ts)维护。

## 权限与登录

- Shell 首页卡片和模块菜单受模块开关、入口权益及 `early-warning/screen/read` 权限控制。目录和内嵌配置使用 Shell 会话。创建、编辑和导入还需要 `early-warning/screen/write` 与 Equipment 对应的资产和操作权限。
- 独立应用复用平台统一的 `@shell-shared/stores/auth.store` 与 `StandaloneAuthGate`，OIDC 客户端默认为 `platform-early-warning-spa`（`localStorage` 持久化、跨标签页刷新锁与登出联动）。
- [EarlyWarning.Api](../backend/EarlyWarning.Api/EarlyWarningLicense.cs) 通过 `ServiceDiscovery:GatewayUrl` 查询 Early Warning 独立入口权益。该地址须为中心网关的 HTTPS 源地址。Base 有效且 `early-warning/early-warning` 分配为 1 才能访问，智慧导航系统（Smart Nav）入口不授予驾驶舱访问权。API 还会校验用户身份、画面权限和资产范围。

## 现场数据

驾驶舱通过[平台接口](06-data-source-inventory-and-platform-api-extension.md)读取目录、点位、趋势和隐患。缺少绑定、断线或质量异常时显示对应状态。

## 独立调试与嵌入三维

在平台本地开发模式（`npm run dev`）下，可打开 `/early-warning/debug/twin` 调试三维场景。此路由仅在 `DEV` 模式下开放。页面直接传入模型键，可选全厂、装置和六个单元，测试拾取、暂停、缩放、复位及重载。可用 `?unit=flash&equipment=V1303` 直达闪蒸罐。

平台构建通过 `earlyWarning/TwinScene` 暴露同一个 [React 组件](../frontend/src/screens/coal-to-olefins/components/TwinScene.tsx)。[契约](../frontend/src/contracts/twin-embed.contract.ts)定义输入、事件和命令。[联邦入口](../frontend/src/entry/TwinScene.ts)在构建时核对平台契约。宿主配置容器宽高和背景，用 `active` 暂停或恢复。收到拾取事件后由宿主决定是否更新导航，再回传 `inputs`。命名设备视角适用于气化单元。场景只消费模型键，不读取 EW 屏配置或订阅业务数据。
