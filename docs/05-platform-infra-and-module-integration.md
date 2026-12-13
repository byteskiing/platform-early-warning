# 平台入口与会话

IIS 目标 `early-warning-frontend` 同时发布 MF2 清单和独立单页应用。Shell 在 `/early-warning` 精确匹配目录，加载[联邦入口](../frontend/rsbuild.config.mjs) `./Routes`。目录内的配置、台账和筛选使用查询参数，驾驶舱详情由[独立应用](../frontend/src/StandaloneEarlyWarningModule.tsx)承接。开发时前端默认监听 5199，Shell 通过 `EARLY_WARNING_URL` 指定远程模块地址。

| 地址 | 用途 |
| --- | --- |
| `/early-warning` | [驾驶舱目录](../frontend/src/workspace/ScreenListPage.tsx)，`q` 保存搜索词，`view=list` 切换到列表 |
| `/early-warning?screen=<screenId>` | [驾驶舱数据配置](../frontend/src/workspace/OpcBindingsPage.tsx)，`tab=scenes` 打开场景实例，`scope` 选择草稿或生效版，`batch` 定位点位批次 |
| `/early-warning?view=hazards` | Shell 提供的 Float Assistant 只读隐患台账 |
| `/early-warning/screens/:screenId` | [全屏驾驶舱](../frontend/src/pages/ScreenViewerPage.tsx)，`list` 保存返回目录时的查询条件 |
| `/early-warning/auth/callback`、`/early-warning/auth/silent-renew` | 独立应用的交互登录和静默续期回调 |

现场链接优先使用实际驾驶舱 ID。以模板键打开时，只有一块同模板的授权驾驶舱才能唯一定位。跳转、返回和切换数据源的参数由[导航函数](../frontend/src/workspace/screenNavigation.ts)维护。

## 权限与登录

- Shell 首页卡片和模块菜单受模块开关、入口权益及 `early-warning/screen/read` 权限控制。目录和内嵌配置使用 Shell 会话。创建、编辑和导入还需要 `early-warning/screen/write` 与 Equipment 对应的资产和操作权限。
- 独立应用的 [OIDC 客户端](../frontend/src/providers/platformSession.ts)默认为 `platform-early-warning-spa`。静默登录无法建立会话时，点击“连接平台会话”，交互授权后返回驾驶舱。
- [EarlyWarning.Api](../backend/EarlyWarning.Api/EarlyWarningLicense.cs) 通过 `ServiceDiscovery:GatewayUrl` 查询入口权益。该值须为中心网关的 HTTPS 源地址。API 还会校验用户身份、画面权限和资产范围。

## 现场与模拟

平台默认使用[现场数据](06-data-source-inventory-and-platform-api-extension.md)。在浏览器所在电脑启动 `start-mock-server.bat` 后，可在“用户菜单 → 设置”选择“模拟数据”并应用。地址中的 `source=mock` 标识模拟模式。切换时页面重新加载，目录、点位、趋势和预警随来源切换。现场点缺绑、断线或质量异常时显示对应状态，不补入模拟值。

独立演示用 `start-mock-demo.bat` 直达模拟驾驶舱，无需平台登录。启动前请检查[端口占用和离线依赖](manual/mock-data-user-guide.md)。

## 独立调试与嵌入三维

在 `frontend/` 运行 `npm run dev:standalone`，打开 [三维调试页](http://127.0.0.1:5199/early-warning/debug/twin)。此路由仅在独立演示构建中开放。页面直接传入模型键和模拟隐患，无需启动 Mock 服务、Dashboard 或 EW 后端。可选全厂、装置和六个单元，测试拾取、暂停、缩放、复位及重载。可用 `?unit=flash&equipment=V1303` 直达闪蒸罐。

平台构建通过 `earlyWarning/TwinScene` 暴露同一个 [React 组件](../frontend/src/screens/coal-to-olefins/components/TwinScene.tsx)。[契约](../frontend/src/contracts/twin-embed.contract.ts)定义输入、事件和命令。[联邦入口](../frontend/src/entry/TwinScene.ts)在构建时核对平台契约。宿主配置容器宽高和背景，用 `active` 暂停或恢复。收到拾取事件后由宿主决定是否更新导航，再回传 `inputs`。命名设备视角适用于气化单元。场景只消费模型键，不读取 EW 屏配置或订阅业务数据。
