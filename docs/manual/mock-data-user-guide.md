# 使用模拟数据运行工艺智能预警驾驶舱

本指南适合没有完整平台后端、OPC Gateway 或 Shell 服务的用户，在本机体验驾驶舱。独立前端通过本地 Mock 服务获取模拟实时点位、历史趋势、预警和智能体回复；这些数据仅用于演示，不代表现场工况，也不会控制现场设备。

## 准备

需要 Windows、PowerShell 7（`pwsh`）、浏览器（支持 WebGL）和 Node.js/npm。建议使用 Node.js 24。运行以下命令确认版本：

```powershell
node --version
npm --version
pwsh --version
```

联网时，启动脚本会检查依赖，并在缺失时按锁文件自动安装。没有网络时，在联网的 Windows x64 机器上用 `Pack` 准备离线依赖包，复制压缩包到同一版本的单仓检出，执行 `Restore`，然后使用 BAT 启动。离线包的两个操作都要求 Node.js 24。

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File mock-dependencies.ps1 -Action Pack -Archive D:/transfer/early-warning-dependencies.zip
pwsh -NoProfile -ExecutionPolicy Bypass -File mock-dependencies.ps1 -Action Restore -Archive D:/transfer/early-warning-dependencies.zip
```

## 启动演示

只需克隆 `platform-early-warning`，双击仓库根目录的 `start-mock-demo.bat`。窗口显示 `Mock demo is ready` 后，浏览器会自动打开[煤制烯烃驾驶舱](http://127.0.0.1:5199/early-warning/screens/coal-to-olefins)。此链接可收藏、直接访问或刷新，无需平台登录。脚本在后台启动两个服务，关闭启动窗口不会停止服务。

启动脚本使用本机端口 `8299` 和 `5199`。启动和停止脚本会直接结束占用这两个端口的进程；若端口仍无法释放（如被更高权限程序占用），请以管理员身份运行脚本。启动失败时请查看 `early-warning\logs\mock-demo` 下的日志，安装依赖后重新启动。

独立模式固定使用 Mock，前端请求代理至本机 `8299` 端口。可访问 [健康检查](http://127.0.0.1:8299/health) 确认 Mock 服务已启动。

平台开发模式只需启动 Mock 服务：双击 `start-mock-server.bat`，结束时双击 `stop-mock-server.bat`。缺失的服务依赖会自动安装，离线时可先恢复依赖包。这两个脚本不会启动或停止前端，日志保存在 `logs/mock-server/`。

## 操作演示

1. 检查顶部显示 **系统运行中**。
2. 在 **工厂运行总览** 中确认实时负荷持续更新，并能看到近 24 小时趋势和历史隐患预警。
3. 切换全厂、装置和单元视图。在单元三维视图中点击设备，可查看参数名、模拟实时值和单位。点位值随模拟节拍变化，点位不可用时显示 `--`。
4. 点击顶部铃铛触发氧煤比模拟预警，观察预警和分析区域；再次点击铃铛恢复正常状态。也可在界面中打开 **智能问答**，输入问题体验模拟回复。

问答回复、演示分析结果、模拟点位和历史由 Mock Server 提供。

工厂级和装置级的智能体协同状态（Agent Trace Layer）区域固定为 220px 高，并保留底部“当前状态栏”；其文案与上方跑动记录对齐，不再使用隐患播报或智能体数量文案。隐患激活、恢复及轮巡不会改变该区域的高度，较多或较长的记录可在列表内滚动查看。单元级诊断布局不受此调整影响。

## 停止与重置

双击 `stop-mock-demo.bat` 停止。脚本只关闭本次演示记录的进程。重新启动演示可重置预警和故障状态。

## 独立克隆回归测试

在模块的 `frontend/` 目录运行 `npm run test:standalone`。测试用 Git 在临时目录克隆本地模块，带入已跟踪文件的改动，不复制现有依赖或未跟踪文件。首次安装依赖需要能访问 npm 或已有完整的 npm 缓存。

测试通过 `start-mock-demo.bat` 启动服务，用全新浏览器会话直达驾驶舱，检查 Mock 配置、实时负荷更新、历史趋势和预警记录，结束后停止临时服务并清理克隆。默认使用 `5199` 和 `8299`。本机演示正在运行时，可指定一对空闲端口：

```powershell
npm run test:standalone -- -FrontendPort 5209 -MockPort 8309
```

## 常见问题

| 现象 | 检查方法 |
| --- | --- |
| `node` 或 `npm` 无法识别 | 安装符合上述版本要求的 Node.js，重新打开 PowerShell。 |
| 依赖自动安装失败 | 检查 npm 和网络，或按“准备”中的步骤恢复离线依赖包。 |
| 地址无法打开或端口被占用 | 检查两个窗口是否仍在运行，并查看终端报错；使用启动输出中的前端地址。 |
| 页面打开但显示重连或链路断开 | 检查 `http://127.0.0.1:8299/health` 和启动日志，确认 Mock 服务启动后刷新页面。 |
| 3D 画面不显示 | 使用支持 WebGL 的浏览器，检查硬件加速后刷新页面。 |

若需要故障注入、接口和自定义 Mock 地址，请参阅 [Mock 服务与本地开发](../03-mock-server-and-local-dev.md)。该文档面向开发和测试人员。
