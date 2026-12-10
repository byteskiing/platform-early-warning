# 05 · 平台基础设施与模块集成

## 1. Shell 集成

- IIS 目标 `early-warning-frontend` 同时发布 MF2 清单与独立 SPA。`/early-warning` 打开 Shell，子路由由独立 SPA 处理。
- Shell 首页卡片和左侧底部「模块」菜单根据模块开关和 `early-warning/screen/read` 授权显示入口。列表使用 Shell 会话。开发时 Shell 从 `http://localhost:5199` 加载远程模块，可用 `EARLY_WARNING_URL` 配置其地址。
- 独立 SPA 使用 `platform-early-warning-spa`，通过 `/early-warning/auth/silent-renew` 复用平台会话。需要交互登录时，授权完成后返回当前驾驶舱或 OPC 绑定页。

## 2. 路由与外壳

[EarlyWarningModule.tsx](../frontend/src/EarlyWarningModule.tsx)：

| 路径 | 页面 | 外壳 |
| --- | --- | --- |
| `/early-warning` | `ScreenListPage` | Shell 工作区 |
| `/early-warning/screens/:screenId` | `ScreenViewerPage` | 无工作区外壳（全视口） |
| `/early-warning/screens/:screenId/opc-bindings` | `OpcBindingsPage` | 独立工作区 |
| `/early-warning/auth/callback` | 平台授权回调 | OIDC 回调 |
| `/early-warning/auth/silent-renew` | 静默会话回调 | OIDC 回调 |

## 3. 现场和演示数据

- 现场模式读取授权目录和已发布的运行配置。实时流仅订阅该配置返回的 Tag ID，趋势与隐患状态经 EarlyWarning.Api 读取。后端开发端口为 `8202`，联调需要配置数据库、Auth 和上游服务。参见 [数据源与后端调用](06-data-source-inventory-and-platform-api-extension.md)。
- 开发服务器的「Mock／现场」切换保留同一个驾驶舱目录和画面地址。内置驾驶舱在现场模式读取账号可访问的同模板现场配置。只有一个匹配实例时才自动关联，缺少配置时画面显示待绑定，已绑定点位使用真实 OPC。
- IIS 构建使用现场来源。平台开发通过点位清单启用未绑定点的 Mock 占位。 [Mock 服务与本地开发](03-mock-server-and-local-dev.md#3-rsbuild-代理与模式)
- 本地 Demo 使用 `start-mock-demo.bat` 一键拉起前端与 Mock Server。平台开发可单独使用 `start-mock-server.bat` 启动 Mock Server，通过部署或开发配置启用演示域。现场域使用平台会话。
- 独立开发双击 `start-mock-demo.bat`，页面固定使用本机 Mock。参见 [模拟数据使用手册](manual/mock-data-user-guide.md)。
