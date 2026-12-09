# 05 · 平台基础设施与模块集成

## 1. 独立应用

- IIS 目标 `early-warning-frontend` 由 [rsbuild.config.mjs](../frontend/rsbuild.config.mjs) 生成独立 SPA。应用挂在 `/early-warning/`，深链接由 IIS 返回本应用的入口文件。
- Shell 首页卡片和「浏览模块」入口按模块开关及 `early-warning/screen/read` 授权，点击后在新标签页打开应用。Shell 开发模式默认打开 `http://localhost:5199/early-warning/`，可用 `EARLY_WARNING_URL` 指定其他地址。
- IIS 运行配置提供 Gateway 地址和 `platform-early-warning-spa` 客户端。页面通过 `/early-warning/auth/silent-renew` 复用平台会话读取现场数据。会话不可用时，目录保留重试入口。

## 2. 路由与外壳

[EarlyWarningModule.tsx](../frontend/src/EarlyWarningModule.tsx)：

| 路径 | 页面 | 外壳 |
| --- | --- | --- |
| `/early-warning` | `ScreenListPage` | 驾驶舱目录 |
| `/early-warning/screens/:screenId` | `ScreenViewerPage` | 无工作区外壳（全视口） |
| `/early-warning/auth/silent-renew` | 静默会话回调 | OIDC 回调 |

## 3. 现场和演示数据

- 现场模式读取授权目录和已发布的运行配置。实时流仅订阅该配置返回的 Tag ID，趋势与隐患状态经 EarlyWarning.Api 读取。后端开发端口为 `8202`，联调需要配置数据库、Auth 和上游服务。参见 [数据源与后端调用](06-data-source-inventory-and-platform-api-extension.md)。
- IIS 可选演示通过部署值 `appSettingsValues.EarlyWarningMockUrl` 指定浏览器可访问的现有 Mock 服务。配置后，目录显示「现场／Mock」切换，所选模式在当前标签页保留。目录、点位、历史和预警随模式一起切换。
- 平台开发模式默认使用 `http://127.0.0.1:8299` 的 Mock 服务，无需平台会话；双击 `start-mock-server.bat` 启动服务，双击 `stop-mock-server.bat` 停止。可通过 `EARLY_WARNING_MOCK_URL` 指定其他 Mock 地址，切换到现场模式仍需要平台会话。
- 独立开发双击 `start-mock-demo.bat`，页面固定使用本机 Mock。参见 [模拟数据使用手册](manual/mock-data-user-guide.md)。
