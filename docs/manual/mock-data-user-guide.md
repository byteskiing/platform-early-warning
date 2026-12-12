# 使用模拟数据运行驾驶舱

本机 Mock Server 提供演示目录、模拟实时值和历史、预警、诊断与问答。独立演示无需 Shell、平台登录或 OPC Gateway，演示数据不能用于现场验收。

## 准备与启动

使用 Windows x64、PowerShell 7、Node.js 24（含 npm）和支持 WebGL 的浏览器。在 `platform-early-warning` 仓库根目录运行对应的 BAT。

**先确认端口空闲。** [演示脚本](../../mock-demo.ps1)和[服务脚本](../../mock-server.ps1)在启动和停止时都会尝试[结束占用指定端口的进程树](../../mock-port.ps1)，包括其他程序。两个模式共用 8299，请勿同时启动。

| 使用场景 | 启动与停止 | 端口与日志 |
| --- | --- | --- |
| 独立演示 | `start-mock-demo.bat`、`stop-mock-demo.bat` | 前端 5199、服务 8299，`logs/mock-demo/` |
| 平台内模拟 | 在浏览器所在电脑运行 `start-mock-server.bat`、`stop-mock-server.bat` | 只处理服务端口 8299，`logs/mock-server/` |

首次启动会按锁文件补齐缺失依赖。离线环境先在联网机器执行 `Pack`，将压缩包复制到使用相同版本代码的离线机器，再执行 `Restore`。两台机器都使用 Windows x64 和 Node.js 24。

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File mock-dependencies.ps1 -Action Pack -Archive D:/transfer/early-warning-dependencies.zip
pwsh -NoProfile -ExecutionPolicy Bypass -File mock-dependencies.ps1 -Action Restore -Archive D:/transfer/early-warning-dependencies.zip
```

独立演示显示 `Mock demo is ready` 后会自动打开[煤制烯烃驾驶舱](http://127.0.0.1:5199/early-warning/screens/coal-to-olefins)。前端通过同源代理访问模拟服务，关闭启动窗口后服务继续运行。平台内模拟需要在[用户菜单中切换数据源](../05-platform-infra-and-module-integration.md#现场与模拟)。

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

## 独立克隆回归测试

在 `frontend/` 运行 `npm run test:standalone`。[测试脚本](../../tests/standalone-mock-demo.tests.ps1)在临时克隆中带入已跟踪文件的修改，安装依赖，验证直达页面、实时负荷、历史和预警，最后停止临时服务。首次安装需要可访问 npm 或已有完整缓存。默认端口已占用时，指定两个空闲端口。

```powershell
npm run test:standalone -- -FrontendPort 5209 -MockPort 8309
```
