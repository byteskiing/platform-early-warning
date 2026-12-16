# 使用模拟数据运行驾驶舱

本机 Mock Server 为 IIS 部署和本地平台开发模式提供模拟目录、实时值、历史、预警、诊断与问答（通过 `?source=mock` 启用）。演示数据不能用于现场验收。

## 准备与启动

使用 Windows x64、PowerShell 7、Node.js 24（含 npm）和支持 WebGL 的浏览器。在浏览器所在电脑的 `platform-early-warning` 目录运行 `start-mock-server.bat`。

**先确认 8299 端口空闲。** [服务脚本](../../mock-server.ps1)在启动和停止时会尝试[结束占用 8299 端口的进程树](../../mock-port.ps1)。

| 使用场景 | 启动与停止 | 端口与日志 |
| --- | --- | --- |
| IIS / 本地平台模拟 | 在浏览器所在电脑运行 `start-mock-server.bat`、`stop-mock-server.bat` | 服务端口 8299，`logs/mock-server/` |

启动完成后，在平台页面的[用户菜单中切换数据源](../05-platform-infra-and-module-integration.md#现场与模拟)为“模拟数据”（地址附加 `?source=mock`）。

## 操作与排查

1. 确认顶部显示“系统运行中”，工厂总览的实时负荷持续更新，并显示 24 小时趋势。
2. 进入气化装置和单元，点击气化炉，核对抽屉中的参数、演示标记、数值和单位。
3. 点击顶部铃铛触发氧煤比预警，再次点击恢复。打开“智能问答”可查看模拟回复。
4. 结束时运行对应的停止脚本。重启 Mock Server 可重置内存中的预警和故障。

若显示“链路断开”，检查[服务健康状态](http://127.0.0.1:8299/health)中的 `ok` 和 `service`。服务名应为 `early-warning-mock-server`。启动失败时核对端口、依赖和对应日志。三维区域空白时检查浏览器 WebGL 与硬件加速。

## 故障注入

以下命令只用于本机模拟服务。请在 PowerShell 中逐条执行，观察后再执行下一条。

```powershell
$base = 'http://127.0.0.1:8299/api/v1/early-warning/faults'

# 氧煤比 1001 显示缺值，同服务器的气化炉温度 1002 继续更新。
Invoke-RestMethod -Method Post -Uri "$base/tag-quality" -ContentType application/json -Body '{"tagId":1001,"quality":"Bad"}'

# 服务器 1 离线，切到闪蒸单元核对服务器 2 的高压闪蒸压力 2001。
Invoke-RestMethod -Method Post -Uri "$base/server-disconnect" -ContentType application/json -Body '{"serverId":1,"connected":false}'

# 查看故障，复位并确认各点恢复。
Invoke-RestMethod -Uri "$base/state"
Invoke-RestMethod -Method Post -Uri "$base/reset"
```

[模拟服务路由](../../mock-server/server.mjs)提供 `/hubs/opc` 和 `POST /api/v1/opc/history/query`。业务接口以 `/api/v1/early-warning` 为前缀，包括 `/screens`、`/screens/{id}/runtime-config`、`/warnings`、`/warnings/trigger`、`/warnings/recover`、`/agent/run`、`/agent/qa` 和上述故障接口。[运行配置](../../mock-server/runtimeConfig.mjs)从共享模板和[本机样本](../../mock-server/seedData.mjs)生成。模拟异常用于验证画面隔离，真实授权和重连须在隔离的 Gateway 环境核对。
