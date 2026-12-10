# 03 · Mock 服务与本地开发

`mock-server/` 提供独立 Demo 和平台开发联调所需的模拟数据。独立 Demo 依赖前端与 Mock Server。

## 1. 组成

| 文件 | 职责 |
| --- | --- |
| `server.mjs` | HTTP 路由与 WebSocket 升级入口，默认监听 `http://127.0.0.1:8299`（可通过 `EARLY_WARNING_MOCK_PORT` / `EARLY_WARNING_MOCK_HOST` 覆盖） |
| `signalrHub.mjs` | 基于 `ws` 实现 SignalR JSON Hub Protocol（记录分隔符 `\x1e`），支持握手、Ping、`SubscribeToAssets` / `SubscribeToTags` / `SubscribeToAll` / 退订，并按订阅范围推送增量 |
| `opcSimulator.mjs` | 每 500ms 一个遥测节拍；按点位 `nominal ± jitter` 生成波形；氧煤比预警期间抬升至约 `422`；按 `1h/2h/24h` 生成 `30/36/48` 点历史；断线 Server 的点位停止推送（隔离） |
| `faultInjector.mjs` | 维护单点质量故障（`Good` / `Uncertain` / `Bad`，状态码 `0x00000000` / `0x40000000` / `0x80000000`）与 Server 连接状态（Server 1 `CTO-Gasifier-OPCUA-01`、Server 2 `CTO-Utilities-OPCDA-02`） |
| `seedData.mjs` | 驾驶舱列表、按业务参数关联的模拟点位、预警与智能体运行数据 |
| `runtimeConfig.mjs` | 从 `templates/coal-to-olefins.json` 生成演示运行配置 |

## 2. 接口一览（`:8299`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查 |
| POST | `/hubs/opc/negotiate` | SignalR 协商（仅 WebSockets） |
| WS | `/hubs/opc` | 回调：`OnTagValuesSnapshot`、`OnTagValueChanged`、`OnTagValuesBatch`、`OnConnectionStateChanged` |
| POST | `/api/v1/opc/history/query` | 历史趋势查询（对齐 `UnifiedTelemetryQueryRequest`） |
| GET / POST | `/api/v1/early-warning/screens` | 驾驶舱列表 / 创建 |
| GET | `/api/v1/early-warning/screens/:id/runtime-config` | 与画面模板对应的演示运行配置 |
| PATCH / DELETE | `/api/v1/early-warning/screens/:id` | 重命名等更新 / 删除 |
| GET | `/api/v1/early-warning/warnings[?unitId=]` | 预警列表 |
| POST | `/api/v1/early-warning/warnings/trigger` | 触发氧煤比偏高预警（同时抬升 tag `1001`） |
| POST | `/api/v1/early-warning/warnings/recover` | 恢复预警 |
| GET | `/api/v1/early-warning/agent/run?level=&unitId=&warningActive=` | 智能体协同运行状态 |
| POST | `/api/v1/early-warning/agent/qa` | 智能问答 |
| POST | `/api/v1/early-warning/faults/tag-quality` | 注入单点质量故障（`tagId`、`quality`、可选 `value`） |
| POST | `/api/v1/early-warning/faults/server-disconnect` | 注入 Server 断线/恢复（`serverId`、`connected`、`errorMessage`） |
| POST | `/api/v1/early-warning/faults/reset` | 清除全部故障 |
| GET | `/api/v1/early-warning/faults/state` | 查看当前故障状态 |

## 3. Rsbuild 代理与模式

本机通过 BAT 启动独立演示。平台开发使用单独的 Mock 服务代理。

| 模式 | 命令 | 默认数据模式 | 代理 |
| --- | --- | --- | --- |
| 独立 | 双击 `start-mock-demo.bat` | 固定 Mock | 前端 `:5199` 将请求代理至本机 `:8299` |
| 平台联调 | 从 `frontend/` 运行 `npm run dev` | 现场 OPC，指定未绑定点可用 Mock | 将同源 `/__early-warning-mock` 的 HTTP 和 WebSocket 转至本机 Mock 服务。 |
| IIS 正式 | 从 Shell 或直接打开 `/early-warning/` | 现场 | 现场请求使用 API Gateway。 |

启动 `start-mock-server.bat` 后，从 `frontend/` 设置待联调的逻辑点位并启动平台开发入口。

```powershell
$env:EARLY_WARNING_MOCK_POINTS = '["R1201/OXYGEN_COAL_RATIO"]'
npm run dev
```

只有真实运行配置明确返回 `unbound` 的项可用作占位。Mock 地址默认是 `http://127.0.0.1:8299`，可用 `EARLY_WARNING_MOCK_URL` 设为其他回环端口。平台正式构建输出到 `frontend/dist/`。

## 4. 故障注入示例

```powershell
$b = 'http://127.0.0.1:8299/api/v1/early-warning'
$json = @{ 'Content-Type' = 'application/json' }

# 单点质量异常：氧煤比 tag 1001 置 Bad
Invoke-RestMethod -Method Post -Uri "$b/faults/tag-quality" -ContentType application/json -Body '{"tagId":1001,"quality":"Bad"}'

# 单 Server 断线：Server 1 离线，Server 2 点位保持正常
Invoke-RestMethod -Method Post -Uri "$b/faults/server-disconnect" -ContentType application/json -Body '{"serverId":1,"connected":false,"errorMessage":"injected"}'

# 触发 / 恢复氧煤比预警
Invoke-RestMethod -Method Post -Uri "$b/warnings/trigger" -ContentType application/json -Body '{"equipCode":"R1201"}'
Invoke-RestMethod -Method Post -Uri "$b/warnings/recover"

# 复位所有故障
Invoke-RestMethod -Method Post -Uri "$b/faults/reset"
```

## 5. 测试套件

| 套件 | 位置 | 覆盖 |
| --- | --- | --- |
| 静态不变量 | `tests/unit/static-invariants.test.ts` | 命名、禁用模式、行数、CSS 作用域 |
| Provider / Store | `tests/unit/providers.test.ts` | 双缓冲、逐点来源、故障隔离 |
| 对抗探针 | `tests/unit/challenger-probes.test.ts` | 边界条件 |
| 驾驶舱组件 | `tests/unit/cockpit-panels.test.tsx`、`tests/unit/equipment-opc-drawer.test.tsx` | 各层级移除 3D/2D 按钮、单原因诊断、精简参数卡片及缺失/异常数据 |
| E2E 冒烟 | `tests/e2e/smoke.spec.ts` | 列表 CRUD、`drawCalls <= 150`、层级切换、各层级无 3D/2D 按钮且保持三维渲染、设备拾取与抽屉、故障隔离、`dispose()` |
| E2E 诊断与协同状态 | `tests/e2e/cockpit-controls.spec.ts` | 各层级无视图切换按钮、单原因诊断与恢复记录、工厂/装置 Trace 区域保留底部状态栏且文案对齐跑动记录并在轮巡及隐患切换中固定高度、长记录内部滚动 |
