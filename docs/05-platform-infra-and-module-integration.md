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
- 平台入口在用户菜单的“设置”中切换真实数据与模拟数据。模拟模式使用浏览器所在电脑上的 `http://127.0.0.1:8299`，需手动启动 `start-mock-server.bat`。切换时页面重新加载并重新订阅；两种来源不混用。参见 [Mock 服务与本地开发](03-mock-server-and-local-dev.md#3-数据源与启动)。
- 独立开发双击 `start-mock-demo.bat`，页面固定使用本机 Mock。参见 [模拟数据使用手册](manual/mock-data-user-guide.md)。
