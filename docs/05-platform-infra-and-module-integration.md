# 05 · 平台基础设施与模块集成

## 1. 构建与联邦

- [rsbuild.config.mjs](../frontend/rsbuild.config.mjs) 通过 `Platform.Modules/core/shared-config/createPlatformRsbuildConfig.mjs` 与 `createRemoteShared()` 构建，联邦名 `earlyWarning`，暴露 `./Routes`（`EarlyWarningModule.tsx`）与 `./Navigation`（`navigation.tsx`），产出 `mf-manifest.json`。
- 平台约束同样适用：联邦应用禁用持久 `buildCache`、暴露远程时 `dev.lazyCompilation: false`、共享单例保持与 `Platform.Modules/node_modules` 版本一致（参见 `platform-rsbuild-mf2` 约定）。
- 构建模式：`build`（联邦，`prodAssetPrefix: 'auto'`）与 `build:standalone`。

## 2. 路由与外壳

[EarlyWarningModule.tsx](../frontend/src/EarlyWarningModule.tsx)：

| 路径 | 页面 | 外壳 |
| --- | --- | --- |
| `/early-warning`（index） | `ScreenListPage` | `PlatformWorkspaceLayout`（`hideNavigationWhenHosted`） |
| `/early-warning/settings/appearance` | `PlatformThemeSettingsPage` | 同上 |
| `/early-warning/screens/:screenId` | `ScreenViewerPage` | 无工作区外壳（全视口） |

## 3. 接入平台待办（当前仓库未对根仓做任何改动）

1. **独立仓库登记**：根仓 `.gitignore` 增加 `/Platform.Modules/early-warning/`；`modules/module-manifest.json` 增加 `early-warning` 条目（`azureRepository: platform-early-warning`、`localPath: Platform.Modules/early-warning`、`branch: main`、`pinnedSha`、`frontendPackages: ["Platform.Modules/early-warning/frontend/package.json"]`、`deploymentServices: ["early-warning-frontend"]`）；运行 `scripts/general/module-workspace.ps1 -Action verify`。
2. **工作区与端口**：`Platform.Modules/package.json` 的 `workspaces` 增加 `early-warning/frontend`；`core/shared-config/ports.config*.json` 登记前端端口 `5199`。
3. **Shell 宿主**：`shell/src/shared/federation/moduleRemotes.ts` 增加 `EARLY_WARNING_REMOTE`（`scope: 'earlyWarning'`、`fallbackPort: 5199`、`assetDir: 'early-warning'`、`runtimeEnvKeys: ['EARLY_WARNING_URL']`）；`shell/src/router/remoteRouteDescriptors.tsx` 增加 `/early-warning/*` 描述符，`resolveChrome` 对 `/early-warning/screens/` 返回 `'none'`，其余返回 `'workspace'`（参照 `sbc`）。
4. **部署清单**：`utilities/DevStackLauncher/Deployment/frontend-config.json` 增加 `early-warning-frontend`（`type: federated`、`subPath: /early-warning`、`spaFallback: shell`、`allowCors: true`、端口 `5199`），并通过 `hostedRouteContract` 测试校验。
5. **可选后端**：如需持久化驾驶舱元数据与预警聚合，新增分层 .NET 服务 `EarlyWarning.Api`（Domain / Application / Infrastructure / Api），遵循 EF Core 仅 schema 迁移、`DatabaseMigrationPolicy.ApplyAtStartupAsync` 与 NSwag 离线客户端生成，并在 API Gateway 配置路由；此时 `warning` / `agent` 域的 `real` 模式指向该服务（接口路径已由 `realOpcProvider` 约定为 `/api/v1/early-warning/*`）。
6. **点表落地**：按现场 `Equipment` 资产与 OPC Tag 通过 `window.__EW_POINTS_OVERRIDE__` 或 `localStorage['ew:points-override']` 覆盖 `points.ts` 中的 `assetId` / `tagId` / `address`，再将 `opc` 域切到 `real` 联调。
