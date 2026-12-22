# 驾驶舱隐患投影与实时通知任务

以下任务已实施，除非标注为待办。跨仓库项由其所属仓库交付。

## 1 · EW 读取基线

- [x] T001 给 `CockpitQueries` 增加授权资产集合的快照、历史回归用例。覆盖未绑定后代、同资产多场景、历史归属变更、过期版本及局部上游故障（FR-001、FR-002、FR-006）。
- [x] T002 共用生效场景的资产解析（`HazardProjection`），发布不再校验或使用 `HazardBinding`。`FloatAssistantHazardClient` 的列表、详细归属和历史请求由 HTTP 契约测试核对。只读外部 API 的响应结构保持不变（FR-001、FR-002）。

## 2 · 跨仓库交付依赖

- [x] T003 [Float Assistant] 内部列表必传正整数资产 ID，新增 `hazards/{hazardId}` 详情，事件历史在一致读取内校验准确资产（FR-002）。
- [x] T004 [Float Assistant、平台] `HazardChangedV1` 契约与拓扑登记在平台核心；Float Assistant 以 `HazardChangeOutbox` 事务发件箱覆盖 API 写入与引擎事件入库，由持有领导权的引擎实例发布，失败行单独退避并保持其他行的轮询（FR-003、FR-007）。
- [x] T005 [平台] EW Hub 沿用既有 `early-warning-route`，网关与资源服务对含 `/hubs/` 的路径读取查询令牌；Auth 为 EW 服务主体授予 `float-assistant:internal`；通知降级由 `/health/notifications` 单独报告。到期断开由 EW 订阅登记实现。多实例分发不在本期范围（FR-004、FR-006）。

## 3 · EW 通知与展示

- [x] T012 复现并验证同一画面版本下不同资产范围的通知隔离、重订阅时撤销旧提示、单个连接阻塞后的后续投递（FR-006a）。

- [x] T006 新增 `HazardChangedConsumer`、`HazardsHub`、订阅登记与通知合并，移除原始 OPC 隐患消费者、内存覆盖及其旧队列绑定。覆盖重复与无效事件、无订阅、按资产隔离、消费者依赖解析、权限撤销、授权不可用、Hub 释放后令牌过期、单连接发送失败、容量上限与总线启动失败（FR-001、FR-003、FR-004、FR-006、FR-007）。
- [x] T007 隐患 Provider 接入授权订阅和查询失效。覆盖初次订阅回读、重连回读、已连接时重试订阅、在途读取时合并连续通知、画面与版本切换、已打开历史重置游标、订阅终止和重启、漏通知轮询兜底（FR-004、FR-005、FR-007）。
- [x] T008 现场模式不提供模拟诊断与隐患演练入口，保留 Mock 演示行为。覆盖非气化隐患的单元归属与氧煤比独立判断。画面根节点以 `data-hazard-notify` 暴露通知通道状态（FR-006、FR-008）。

## 4 · 验证与发布准备

- [x] T011 接入驾驶舱入口授权，覆盖有状态用户请求、Hub 协商、授权恢复、空闲连接撤权和发送期间撤权。真实网关联调按 T009 的 V11 执行（FR-004）。
- [ ] T009 按 [验收手册](quickstart.md) 在隔离联调环境执行后端、前端验证，记录提交到界面时延和掉线恢复结果（SC-001 至 SC-005）。自动化用例已通过，真实 HTTP、RabbitMQ 与 YARP/SignalR 联调待执行。
- [ ] T010 文档、发布顺序与通知降级入口已对齐。待办：确认 `early-warning.opc-event` 队列无其他用途后由平台清理，隐患及历史数据不受影响（SC-002、SC-003）。

自动化验证记录见 [验收手册](quickstart.md)的交付记录。完成 T009 后，按仓库指南安排受影响目标的发布验证。

- [x] T013 [US3] 在 useScreenWarnings 和驾驶舱验证手动回读、过期显示和权限失效，验证通知丢失后的恢复。

- [x] T014 校验独立的 Early Warning 入口数量，覆盖 HTTP、Hub 协商和订阅复核（FR-004、V11）。
- [x] T015 在 EarlyWarningLicenseTests.cs 验证临时 503、明确拒绝和原 15 秒快照截止对用户及订阅的影响（Core FR-049）。

- [x] T016 在 EarlyWarning.Api.csproj 切换授权客户端，验证 EarlyWarningLicenseTests.cs、订阅复核与发布依赖（FR-004）。
