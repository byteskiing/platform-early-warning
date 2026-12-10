# 01 · 模块总体架构与工程规范

## 1. 设计定位与原则

`early-warning` 模块遵循 **Vibe Coding（代码驱动）** 路线，参考平台 `dashboard` 模块提供独立的大屏列表与管理入口，同时舍弃低代码可视化设计器与 `dashboardex` 左侧资产树，确保大屏内部拥有高自由度交互与高性能 3D 渲染：

1. **全原生集成**：放弃 `iframe`、`postMessage` 跨框通信和 `placeholder` 模板引擎，3D 控制器与外围 React 面板同页协同，零延迟更新。
2. **闭环内网合规**：所有 3D 引擎能力直接基于工作区 `three@^0.181.2`，严禁引入 `cdn.jsdelivr.net` 等任何外网脚本资源。
3. **双运行态同构**：通过 `rsbuild.config.mjs` 同时支持 `dev:standalone`（独立调试 `:5199` + `mock-server` `:8299`）与 **Module Federation 2.0 Remote**（供平台 `shell` 运行时加载）。
4. **强契约与高可维护性**：UI 层仅依赖 `contracts/` 与 `stores/`，样式与组件按职责严格拆分并受自动化静态不变量门禁约束。

---

## 2. 系统总体架构

```mermaid
flowchart LR
  subgraph ShellHost["平台 Shell / 独立入口 (App.tsx)"]
    Router["EarlyWarningModule.tsx\n(列表页: WorkspaceLayout | 大屏页: 全视口)"]
    List["ScreenListPage.tsx\n(现场目录 / Mock 列表管理)"]
    Viewer["ScreenViewerPage.tsx\n(按数据源读取驾驶舱)"]
  end

  subgraph Screen["CoalToOlefinsScreen (煤制烯烃驾驶舱)"]
    Top["CockpitTopbar\n(Mock 状态 / 演示预警)"]
    Left["LeftOperationsPanel\n(工厂/装置/单元运行指标)"]
    Center["CenterTwinStage\n(WebGL 宿主 / 2D 拓扑 / 标牌 / 抽屉 / QA)"]
    Right["RightAnalysisPanel\n(智能体 / 混合模型 / 诊断报告)"]
    Scene["TwinSceneController\n(three 0.181.2: 全厂总图 + 气化详图)"]
  end

  subgraph DataLayer["契约、提供者与状态隔离层"]
    Store["useEarlyWarningStore\n(Zustand + resolveTagHealth)"]
    Comp["CompositeDataProvider\n(数据源切换与订阅清理)"]
    MockP["MockDataProvider"]
    RealP["RealOpcProvider"]
  end

  subgraph Backends["后端与仿真数据源"]
    MockSrv["mock-server (:8299)\nSignalR WS + REST + 故障注入"]
    OpcGw["OPC.Gateway\n(/hubs/opc)"]
    EarlyWarningApi["EarlyWarning.Api\n(目录 / 运行配置 / 历史 / 隐患)"]
  end

  Router --> List
  Router --> Viewer
  Viewer --> Screen
  Viewer --> EarlyWarningApi
  List --> EarlyWarningApi
  Center <-->|"ITwinSceneController / Callbacks"| Scene
  Top --> Comp
  Left --> Store
  Center --> Store
  Right --> Store
  Comp --> Store
  Comp --> MockP
  Comp --> RealP
  MockP <--> MockSrv
  RealP <--> OpcGw
```

---

## 3. 目录结构与职责边界

```text
Platform.Modules/early-warning/
├── .gitignore                                # 排除 node_modules/、dist*/、test-results/、.vitest/ 等构建测试产物
├── README.md                                 # 模块入口说明与快速启动指南
├── docs/                                     # 架构、OPC、Mock、3D 与平台集成设计文档
├── mock-server/                              # 独立 Node ESM 仿真服务（仅开发/测试期使用）
│   ├── server.mjs                            # HTTP 路由 + WebSocket 升级入口 (:8299)
│   ├── signalrHub.mjs                        # SignalR JSON Hub Protocol (/hubs/opc) 实现
│   ├── opcSimulator.mjs                      # 500ms 遥测节拍、24h/2h/1h 历史生成、单服务器断线隔离
│   ├── faultInjector.mjs                     # 点位质量异常与服务端断线故障状态机
│   └── seedData.mjs                          # 驾驶舱列表、关键点位、预警与智能体种子数据
└── frontend/
    ├── rsbuild.config.mjs                    # IIS 独立 SPA 构建配置
    ├── rsbuild.standalone.config.mjs          # BAT 独立 Mock 开发配置
    ├── playwright.config.ts                  # E2E 浏览器冒烟测试配置
    ├── vitest.config.mts                     # 单元测试配置
    ├── tests/
    │   ├── unit/
    │   │   ├── static-invariants.test.ts     # 命名、行数、CSS 作用域、禁用模式静态门禁
    │   │   ├── providers.test.ts             # 双数据源切换与 Store 故障隔离单测
    │   │   └── challenger-probes.test.ts     # 对抗边界条件探针测试
    │   └── e2e/smoke.spec.ts                 # 启动 :8299 + :5199 的全生命周期无头浏览器验证
    └── src/
        ├── EarlyWarningModule.tsx            # 驾驶舱目录与详情路由
        ├── contracts/
        │   ├── data-source.contract.ts       # 统一 DTO 与 IDataSourceProvider 接口
        │   └── scene-controller.contract.ts  # ITwinSceneController 与 TwinSceneCallbacks 契约
        ├── providers/
        │   ├── compositeDataProvider.ts      # 按域分发 + 切换竞态代数防抖
        │   ├── mockDataProvider.ts           # 连接 mock-server（含故障注入测试辅助方法）
        │   └── realOpcProvider.ts            # DoubleBufferedOpcDispatcher + SignalR/REST 直连
        ├── stores/
        │   └── earlyWarningStore.ts          # Zustand 状态切片与 resolveTagHealth 隔离校验
        ├── pages/
        │   ├── ScreenListPage.tsx            # 默认大屏列表与 CRUD 管理页
        │   └── ScreenViewerPage.tsx          # 全视口大屏加载容器
        └── screens/
            ├── registry.ts                   # 代码驱动大屏注册表（懒加载映射）
            └── coal-to-olefins/              # 煤制烯烃全厂工艺智能预警驾驶舱
                ├── points.ts                 # 原生 ZONE_TO_ASSET / EQUIP_TO_ASSET / KEY_POINTS 与覆盖解析
                ├── styles/cockpit.css        # 严格收敛在 .ew-cockpit-root 下的样式表
                ├── CoalToOlefinsScreen.tsx   # 驾驶舱容器装配与状态编排
                ├── components/               # 12 个功能拆分 UI 组件（均 <= 350 行）
                └── scene/                    # 25 个原生 Three.js 场景模块（均 <= 450 行）
```

---

## 4. Figma 驾驶舱组件化与视觉对齐

以原型 `D:\Java\rep\deltav\驾驶舱` 为权威布局基准完成拆解与改造：

1. **空间层级语义统一**：整个前端与场景代码中严禁使用 `L1` / `L2` / `L3` 命名，统一采用语义化的三级空间模型：
   - `factory`（工厂总览）：全厂 25 分区总图 + `FactoryOperationsPanel`（实时负荷环、24h 负荷趋势、工厂健康指数、最近 5 条历史隐患）+ `HybridModelPanel`（工艺混合模型）+ 8 条工厂协同智能体。
   - `plant`（气化装置）：聚焦气化厂区 6 大工艺单元 + `PlantOperationsPanel` + `PlantOverviewPanel`（6 单元 Tab、负荷点阵与单元进入入口）。
   - `unit`（单元聚焦）：切入气化装置详细三维模型 + `UnitProcessPanel`（氧煤比趋势与关键运行参数区间条）+ 诊断推演步骤与完整处置报告；设备卡片不再提供剖视控制。
2. **补齐交互能力**：
   - **三维视图**：全厂、装置、单元默认显示三维场景，`StageConsoleOverlay` 不再提供 `3D | 2D` 切换按钮；保留层级控制，移除图层开关区域与右侧快捷按钮（复位、首页、单元聚焦），并保留内部 `Process2DMap` 与暂停渲染能力。
   - **诊断原因**：当前诊断与归档分析记录均只展示 `causes` 的首条原因，演示默认原因也仅为一条；风险、后果和行动建议不截断。
   - **设备参数卡片 (`EquipmentOpcDrawer`)**：点击 3D 设备（如 `R1201`、`T1301`、`X1301`），在场景右侧展示参数名、实时值、单位和预留趋势图标；不展示资产/介质、剖视控制、质量状态、OPC 点名或历史趋势，不再发起卡片历史查询。缺失或不健康的数据展示 `--`。
   - **冗余资产清理**：移除原型中未使用的 `factory-overview.webp` 与 `process-units.png`（约 2.6MB）。
3. **样式零泄漏约束 (`cockpit.css`)**：
   - 将原 `index.css` 中所有大屏规则重构并严格限定在 `.ew-cockpit-root` 选择器前缀下。
   - 移除 `html`、`body`、`#root`、`*` 的全局覆写，彻底避免切换路由后污染平台 `shell` 和 `ScreenListPage`。
   - 清除所有 `backdrop-filter` 毛玻璃规则，避免在 WebGL Canvas 上产生合成器模糊重采样卡顿。

---

## 5. 静态工程不变量门禁

[static-invariants.test.ts](../frontend/tests/unit/static-invariants.test.ts) 在每次 `npm test` 时自动执行以下硬校验：

| 检查项 | 约束规则 |
| --- | --- |
| 语义命名检查 | `frontend/src/` 内禁止出现任何 `L1` / `L2` / `L3` 标识符或标签 |
| 禁用模式检查 | `src/` 与 `index.html` 禁止出现 `<iframe`、`postMessage`、`placeholder engine`、`cdn.jsdelivr.net`、`@shell-shared`、`../shell/src` |
| 构建产物离线检查 | `dist/` 中所有脚本、样式、HTML、Map 禁止出现 `cdn.jsdelivr.net` |
| 单文件行数上限 | `scene/` 下所有文件 `<= 450` 行；`components/*.tsx` 下所有组件 `<= 350` 行 |
| CSS 作用域校验 | `cockpit.css` 全部规则必须以 `.ew-cockpit-root` 开头，禁止 `backdrop-filter`、`@import`、`@apply` 与全局选择器 |

---

## 6. 扩展新驾驶舱大屏指南（Vibe Coding）

新增一套厂区大屏无需修改平台框架或构建配置，仅需 3 步：
1. 在 `frontend/src/screens/<new-screen-id>/` 下创建大屏入口组件（实现 `RegisteredScreenProps`）、`points.ts` 与专属组件/场景目录。
2. 在 [registry.ts](../frontend/src/screens/registry.ts) 的 `SCREEN_TEMPLATES` 注册表中增加一条 `React.lazy` 映射记录。
3. 通过 `ScreenListPage`「新建驾驶舱」或后端列表数据关联该 `templateKey`，即可通过 `/early-warning/screens/:screenId` 独立打开。
