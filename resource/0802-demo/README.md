# 0802 煤制烯烃 Demo 建站和复核

[安装清单](installation.json) 只描述这一块屏。开发者维护[卡片](../../templates/coal-to-olefins.json)、[类型与参数](../../templates/coal-to-olefins.scenes.json)及[画面位置](../../templates/coal-to-olefins.positions.json)。自动化工程师核实清单、资产、参数目录、采集来源和投用范围。新增另一座工厂或第二套装置时按[通用建站流程](../../specs/003-code-driven-scenes/quickstart.md)建实例，不能套用本清单的资产和 Tag ID。

## 本机可核对的范围

| 对象 | 业务归属 | 采集归属和来源 |
| --- | --- | --- |
| `S0011` 全厂、`S0012` 气化装置、`S0013–S0018` 六个单元 | 全厂和单元为分组，装置为资产 285 | 不启用未核实的汇总点 |
| `S0019` 气化炉，类型 101 | 资产 286，气化炉运行参数 | 285 采集。炉温 `728 / TT701103_AI1 / °C`，氧煤比 `876 / OX_COAL_R1 / Nm³/m³` |
| `S0020` 合成气洗涤塔，类型 102 | 独立洗涤塔资产和参数模板 | 285 采集。有效气产量 `614 / FT701115_AI1 / Nm³/h` |
| `S0021–S0032` 十二台设备 | 逐台建档。两台锁斗同型，两台变换炉同型 | 未投用，不向相邻设备借点 |

表中为本机首次转换后的短号。重建屏或从旧版另建整树时，以服务返回的实例号为准。对照表和脚本确认了 3 个采集映射，另有 10 个演示参数和 8 个待确认参数。平台端只投用有依据的 3 项。独立 Mock 可展示全部 21 项，不进入 Equipment。现场仍须确认工艺口径，特别是有效气产量的计量边界。

## 操作顺序

1. 从本仓库根目录运行 PowerShell 7.2 以上版本。需使用匹配的 Equipment、EW API 和三份模板，默认网关为 `https://localhost:8041/`。将当前有权操作目标屏、资产及参数目录的访问令牌仅注入进程环境变量 `EARLY_WARNING_DEMO_TOKEN`。本机自签证书可加 `-SkipCertificateCheck`，远端必须使用可信 HTTPS。令牌不写入命令行和文件。
2. 先只读核对。检查目标屏、版本、草稿、资产根、源 Tag、缺失模板和单位。首次准备要求屏处于已核实的单设备通讯验证基线。现场结构不匹配时停止，另行编制该现场清单。
3. 在任何写入前，备份并校验目标 EarlyWarningDb 和 EquipmentDb，保存对应的应用包及三份模板。约定操作窗口，防止同时改草稿和 Tag。以实际输出替换变量。

```powershell
$tool = 'resource/0802-demo/Invoke-0802Demo.ps1'
pwsh -NoProfile -ExecutionPolicy Bypass -File $tool -Action Inspect
pwsh -NoProfile -ExecutionPolicy Bypass -File $tool -Action Prepare -ExpectedVersion $version -ExpectedDraftId $draftId
```

4. `Prepare` 补齐缺少的专用子资产和参数模板。仅给这 3 个 Tag 补缺失的单位，保留原服务器继承方式及地址。保存完整实例草稿，逐行复查 Equipment 批次预览后应用未绑定项。**Equipment 变更即时生效**，跨服务步骤不在同一个事务内。屏仍为原生效版。记录新草稿、批次号和绑定修订。遇到中断先只读检查并查询批次，再用当前版本和草稿重跑，已有正确记录会复用。冲突和未知绑定不覆盖。
5. 用 `Prepare` 输出的**新**草稿号和 `bindingRevision` 发布。检查 14 台计划和已建、2 台设备投用、3 个需求已绑定，逐条确认设备、模板、参数、实际 Tag、有效服务器和单位。模板修订、运行摘要和发布检查修订用途不同。

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File $tool -Action Publish -ExpectedVersion $version -ExpectedDraftId $newDraftId -ExpectedBindingRevision $bindingRevision
pwsh -NoProfile -ExecutionPolicy Bypass -File $tool -Action Verify
```

6. `Publish` 和只读 `Verify` 均检查全屏与单设备运行配置、模型位置、实例身份、发布版本及逐点引用。只在草稿与目标安装清单相符时运行这套复核。现场须另查实时数值、源时间、质量、历史和异常恢复，记录验收人员和证据。该工具不向 OPC 写值。
7. 清除当前进程里的临时令牌。后续扩容用 `GET/PUT scene-plan` 保留原 GUID、计划清单和固有位置，核对并投用新设备。不要用首次建站脚本覆盖后续合法改动。

## 回退

在匹配的服务版本上先运行 `Inspect`，核对生效版和草稿，留存尚未发布的修改。`Restore` 会用指定的旧版覆盖当前草稿，复查后发布成**新版本**。仅在确定要回退时执行。

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File $tool -Action Restore -ExpectedVersion $currentVersion -ExpectedDraftId $currentDraftId -RestoreVersion $previousVersion
```

回退屏不会撤销 Equipment 的资产、模板、参数绑定和单位。若需回退 Equipment，核对批次及后续变更，按目标资产重新预览逆向变更。只有在无法通过业务操作恢复时才评估成对恢复备份，先保全切换后新增的数据。历史 SQL 带有特定环境的写操作，不用于本流程。

[本机核验记录](../../specs/003-code-driven-scenes/validation/0802.md) · [脚本](Invoke-0802Demo.ps1) · [参数归属](../../specs/003-code-driven-scenes/coal-to-olefins.md)
