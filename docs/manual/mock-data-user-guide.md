# 使用模拟数据运行工艺智能预警驾驶舱

本指南适合没有完整平台后端、OPC Gateway 或 Shell 服务的用户，在本机体验驾驶舱。独立前端通过本地 Mock 服务获取模拟实时点位、历史趋势、预警和智能体回复；这些数据仅用于演示，不代表现场工况，也不会控制现场设备。

## 准备

需要 Windows、PowerShell 7（`pwsh`）、浏览器（支持 WebGL）和 Node.js/npm。建议使用 Node.js 24。运行以下命令确认版本：

```powershell
node --version
npm --version
pwsh --version
```

单独克隆 `early-warning` 仓库即可运行 Mock 演示，不需要其他平台仓库。首次双击启动脚本时会安装缺失的 npm 依赖，需要访问配置的 npm 包源；依赖安装完成后运行演示不需要连接平台服务。平台集成模式仍需完整工作区。

## 启动演示

双击仓库根目录的 `start-mock-demo.bat`。窗口显示 `Mock demo is ready` 后会自动打开浏览器；如果没有打开，请访问 [http://localhost:5199/](http://localhost:5199/)。脚本在后台启动两个服务，关闭启动窗口不会停止服务。结束演示时双击同目录下的 `stop-mock-demo.bat`；停止脚本只关闭由启动脚本记录的进程。

启动脚本使用本机端口 `8299` 和 `5199`。如果端口已被其他程序占用，先处理占用再启动；脚本不会停止其他程序。启动失败时请查看 `early-warning\logs\mock-demo` 下的日志，安装依赖后重新启动。

也可以手动启动，方法如下。

打开两个 PowerShell 窗口，并保持它们运行。下面以 `D:\Java\rep\platform-home-st\Platform.Modules\early-warning` 为例，请替换为自己的克隆路径。

**窗口 1：启动 Mock 服务**

```powershell
cd D:\Java\rep\platform-home-st\Platform.Modules\early-warning\mock-server
npm install --workspaces=false --legacy-peer-deps --ignore-scripts
node server.mjs
```

出现 `listening on http://127.0.0.1:8299` 表示服务已启动。可在浏览器访问 [健康检查](http://127.0.0.1:8299/health)，确认返回包含 `"ok": true` 的 JSON。

**窗口 2：启动独立前端**

```powershell
cd D:\Java\rep\platform-home-st\Platform.Modules\early-warning\frontend
npm install --workspaces=false --legacy-peer-deps --ignore-scripts
npm run dev:standalone
```

等待终端显示 `ready`，然后在同一台机器的浏览器打开 [http://localhost:5199/](http://localhost:5199/)。如果终端显示其他地址或端口，以终端显示的地址为准。独立模式默认将 OPC、预警和智能体三个数据域设为 Mock，前端会把请求代理到本机 `8299` 端口。

## 操作演示

1. 在驾驶舱列表中打开 **煤制烯烃全厂工艺智能预警驾驶舱**。
2. 检查顶部显示 **MOCK 全模拟** 和 **系统运行中**。点击数据源按钮可查看三个域，确认 **OPC 实时流**、**预警事件**、**智能体分析**均选中 **Mock**。没有真实服务时请保持这三个选项为 Mock。
3. 切换全厂、装置和单元视图，使用 3D / 2D 切换；在单元 3D 视图中点击设备，可查看模拟点位及历史趋势。点位值会随模拟节拍变化。
4. 点击顶部铃铛触发氧煤比模拟预警，观察预警和分析区域；再次点击铃铛恢复正常状态。也可在界面中打开 **智能问答**，输入问题体验模拟回复。
5. 返回列表可新建、重命名或删除演示驾驶舱。列表和预警状态存放在 Mock 服务的内存中，重启服务后会恢复初始数据；请勿将演示中创建的数据当作持久记录。

问答回复来自模拟服务，分析演示还包含前端预设内容，不依赖真实 AI 服务。默认展示的部分画面内容是示例数据，并非全部由实时点位驱动。

## 停止与重置

使用批处理启动时，双击 `stop-mock-demo.bat` 停止；手动启动时，在两个窗口分别按 `Ctrl+C`。重新启动 Mock 服务可重置其内存中的驾驶舱列表、预警和故障状态；刷新浏览器以重新加载页面。

## 常见问题

| 现象 | 检查方法 |
| --- | --- |
| `node` 或 `npm` 无法识别 | 安装符合上述版本要求的 Node.js，重新打开 PowerShell。 |
| 找不到 `ws` 或前端依赖 | 按“准备”中的步骤安装依赖，确认运行命令时位于指定目录。 |
| 地址无法打开或端口被占用 | 检查两个窗口是否仍在运行，并查看终端报错；使用启动输出中的前端地址。 |
| 页面打开但显示重连或链路断开 | 先检查 `http://127.0.0.1:8299/health`，确认 Mock 服务启动；检查三个数据域是否为 Mock，然后刷新页面。列表初始卡片本身不能证明 Mock 服务已连接。 |
| 3D 画面不显示 | 使用支持 WebGL 的浏览器并检查硬件加速；可先切换到 2D 视图。 |

若需要故障注入、接口和自定义 Mock 地址，请参阅 [Mock 服务与本地开发](../03-mock-server-and-local-dev.md)。该文档面向开发和测试人员。
