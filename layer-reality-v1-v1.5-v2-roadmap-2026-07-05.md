# LayerReality 同层桥接演进方案：V1 -> V1.5 -> V2

日期：2026-07-05

## 1. 文档目的

本文记录当前同层卡、shujuku/ACU 原生数据流、LayerReality 设想之间的阶段性结论。

当前优先级是先把 V1 稳定升级到 V1.5。V2 只记录后续架构方向，不进入当前实现范围。

## 2. V1 已确认事实

V1 的核心不是 iframe 内部状态，也不是 testcard 自己模拟 shujuku，而是把一轮同层交互变成 SillyTavern 宿主能看见的真实聊天楼层。

权威数据源永远是：

```ts
SillyTavern.getContext().chat
```

同层 UI、IndexedDB、localStorage 只能作为镜像和恢复缓存，不能成为 qrf、assistant 正文或数据库更新的权威来源。

V1 的真实链路：

```txt
同层 UI 输入
-> 创建真实隐藏 user bridge floor
-> emit MESSAGE_SENT(userMessageId, 'extension')
-> triggerSlash('/trigger await=true')
-> shujuku 原生剧情规划写入 qrf_plot*
-> Tavern 生成 assistant bridge floor
-> 同层 UI 镜像真实 host user/assistant 数据
-> GENERATION_ENDED 后 shujuku 自动总结/填表
```

真实楼层布局：

```txt
真实隐藏 user bridge floor
- is_user === true
- is_hidden === true
- extra._acu_true_same_layer === true
- 保存 qrf_plot
- 保存 qrf_plot_tasks
- 保存 qrf_plot_preset

真实隐藏 assistant bridge floor
- is_user === false
- is_hidden === true
- extra._acu_true_same_layer === true
- 保存 assistant 正文 mes

可见 same-layer host floor
- extra._testcard_same_layer_host === true
- 只承载同层 UI
- 不能标记 _acu_true_same_layer
```

## 3. 证据数字的定位

已有证据中的时间数字只作为回归样本，不作为硬性 SLA：

```txt
precise probe:
- user floor: chat[16]
- qrf 写入约 11615.8ms
- assistant 首段约 73529.4ms

真实按钮路径:
- user floor: chat[18]
- qrf 写入约 12406.3ms
- UI success/qrf_plot_saved 约 12653.9ms
- assistant 约 19455.5ms
```

真正的约束不是固定毫秒数，而是 shujuku 数据流顺序和数据落点：

```txt
当前 user floor 创建成功
-> shujuku 能识别这次 MESSAGE_SENT
-> qrf_plot* 写回当前 user floor
-> UI 镜像当前 user floor 的 qrf
-> assistant 正文落到真实 assistant floor
-> assistant 后再触发总结/填表链路
```

因此，规划耗时可以更长。V1.5 不能因为超过历史样本时间就提前判失败。

## 4. V1 -> V1.5 当前目标

V1.5 只解决同层桥接稳定性和视觉零层体验，不做 V2 的 ShadowStore、Projection、WriteRouter 或 shujuku gateway 重构。

V1.5 的目标：

- 保持真实隐藏 user/assistant floor 作为权威。
- 增加单回合队列，避免多轮同层输入互相抢状态。
- 只观察当前 `chat[userMessageId]` 的 qrf。
- qrf 成功后尽早让 UI 进入 `qrf_plot_saved`。
- 剧情规划失败时释放队列，不死等。
- assistant 后的总结/填表继续走 shujuku 原生链路。
- 视觉零层自研实现，不复制“明月高悬”的代码、命名、CSS 类或结构。

## 5. V1.5 单回合队列

V1.5 引入轻量 `TurnGateQueue`。这个队列只负责串行同层 bridge exchange，不替代 shujuku 的剧情规划、生成或数据库更新。

建议状态：

```txt
idle
-> queued
-> user_floor_created
-> planning_observing
-> planning_saved
-> assistant_waiting
-> assistant_saved
-> settled
```

降级或失败状态：

```txt
planning_failed_released
assistant_missing_released
aborted
```

核心规则：

- 同一时间只允许一个 active bridge exchange。
- 新输入先进入 `queued`，等上一轮 `settled` 或释放后再执行。
- 队列不生成 qrf，不写数据库，不改 shujuku 原生规划结果。
- 队列失败时要释放，而不是卡死 UI 或阻塞下一轮。

## 6. V1.5 qrf 观察规则

V1.5 的剧情规划成功只看当前 user bridge floor：

```ts
chat[userMessageId].qrf_plot
chat[userMessageId].qrf_plot_tasks
chat[userMessageId].qrf_plot_preset
```

允许：

- 创建 user floor 后，把 `hostMessageId` 写入同层 UI 用户卡。
- 只轮询 `chat[userMessageId]`。
- 当前 user floor 出现 `qrf_plot*` 后，镜像到 UI。
- UI 用户卡进入 `success/qrf_plot_saved`。

禁止：

- 扫描旧 user floor 推断规划成功。
- 用 assistant 正文当作规划成功。
- 用表格快照、总结内容或本地缓存伪装 qrf。
- 因为历史样本时间已过就判定规划失败。

## 7. V1.5 失败释放策略

剧情规划失败时，V1.5 默认“放行/释放”，而不是等待人工确认。

默认策略：

```txt
shujuku 规划成功
-> qrf_plot* 写入当前 user floor
-> UI 标记 qrf_plot_saved
-> 等 assistant

shujuku 规划失败或没有产生 qrf
-> UI 标记 degraded/no_qrf
-> 释放 TurnGateQueue
-> 不删除真实 bridge floor
-> 不阻断 shujuku 后续正文链路
```

需要区分：

- 普通非循环路径：规划失败后继续原始输入/原链路，不死锁。
- loop retry 路径：仍尊重 shujuku 现有循环重试逻辑。
- 用户手动 abort：可以停止生成并标记 `aborted`。

## 8. V1.5 与 shujuku 原生门控的关系

V1.5 不另造业务时钟，而是贴住 shujuku 已有机制：

```txt
generationGate_ACU
- 识别真实用户发送与最近生成上下文

planningGuard_ACU
- 标记剧情规划进行中
- 避免规划触发的生成结束事件误伤自动填表

_qrf_plot_pending_hash
- 把本轮原始输入和当前 user message 精确绑定

savePlotToLatestMessage_ACU(true)
- qrf_plot*
- qrf_plot_tasks
- qrf_plot_preset
- 实际写回入口

GENERATION_ENDED
- assistant 后触发总结/填表链路

settings_ACU.tableMaxRetries
- 表格填充重试次数，默认 3

runTableUpdateCommit_ACU
- 表格持久化唯一安全提交入口
```

V1.5 的队列只观察这些真实状态，不越权接管这些业务入口。

## 9. V1.5 总结/填表规则

同层卡不直接写数据库。

assistant 生成后，仍由 shujuku 原链路处理：

```txt
GENERATION_ENDED
-> handleNewMessageDebounced_ACU
-> triggerAutomaticUpdateIfNeeded_ACU / processUpdates_ACU
-> collectGroupFillResponse_ACU
-> runTableUpdateCommit_ACU
```

重试规则：

- 复用 `settings_ACU.tableMaxRetries`。
- 默认 3 次。
- 作用于 AI 填表响应、解析、统一提交失败等 shujuku 现有更新编排。
- 三次失败后只报告表更新失败，不回滚 qrf 或 assistant 正文。

## 10. V1.5 视觉零层

V1.5 可以吸收“真实楼层存在、视觉上只显示零层”的思想，但必须自研实现。

要求：

- 真实 bridge floors 保留在 host chat 中。
- bridge user/assistant floors 在 DOM 和消息元数据层隐藏。
- visible same-layer host floor 只显示 UI 镜像。
- 不删除 bridge floors。
- 不复用“明月高悬”的命名、类名、CSS 结构或可识别实现。

推荐隐藏策略：

```txt
host message metadata:
- is_hidden: true
- extra._acu_true_same_layer: true

visible host card:
- extra._testcard_same_layer_host: true

runtime display:
- 隐藏新插入的 bridge DOM
- 隐藏持久化 bridge DOM
- 只在 testcard host floor 内隐藏 ACU 辅助 UI 泄漏
```

## 11. V1.5 验收标准

V1.5 验收按数据流和落点，不按固定耗时。

必须验证：

- 新输入创建真实隐藏 user bridge floor。
- `MESSAGE_SENT(userMessageId, 'extension')` 后 shujuku 能识别本轮 user message。
- qrf 只来自当前 `chat[userMessageId]`。
- 当前 user floor 出现 `qrf_plot*` 后，UI 进入 `qrf_plot_saved`。
- bridge user/assistant floors 被隐藏但未删除。
- assistant 正文落在真实 assistant bridge floor。
- assistant 后自动填表仍由 shujuku 原生 `GENERATION_ENDED` 链路触发。
- 规划失败不会卡死队列。
- 后续同层输入不会被上一轮未清理状态污染。

可继续保存证据数字，但含义是“顺序样本”：

```txt
qrf 应早于 assistant
UI success 应早于或独立于 assistant 完整生成
visible bridge-floor samples 应为 0
```

## 12. V1.5 非目标

V1.5 不做：

- ShadowStore。
- ChatProjection。
- WriteRouter。
- shujuku gateway 重构。
- 自定义数据库写入。
- 自定义 qrf 生成。
- 删除真实 bridge floors。
- 用 IndexedDB/localStorage 取代真实 chat 权威。
- 复制“明月高悬”的实现、命名、类名或 CSS 结构。

## 13. V1.5 -> V2 后续方向

V2 不是继续把复杂度堆进 testcard runtime，而是把 LayerReality 放到 shujuku gateway/runtime 边界。

V2 目标：

- 从“真实楼层 + UI 镜像”升级为“真实楼层 + ShadowStore + Projection”。
- 读路径可以看到合成后的 LayerReality 视图。
- 写路径仍保留 shujuku 原生语义。
- qrf、assistant、summary/table commit 都有明确路由。
- testcard 只消费投影，不拥有数据库规则。

## 14. V2 分层设想

### 14.1 ChatProjection

读路径适配层：

```txt
real chat floors
+ shadow turns
+ bridge metadata
-> projected chat view
```

用途：

- 给同层 UI 展示当前回合。
- 给未来多层/伪楼层提供一致读模型。
- 避免 UI 自己扫描和拼装楼层。

### 14.2 ShadowStore

保存虚拟/投影状态：

```txt
exchangeId
storeKey
userMessageId
assistantMessageId
planningState
qrf mirror
assistant mirror
tableUpdateState
lastError
```

ShadowStore 是投影和恢复辅助，不取代真实 shujuku 数据落点。

### 14.3 WriteRouter

写路径路由层：

```txt
qrf write
assistant write
table commit
summary/vector update
```

V2 的关键不是“所有东西都写 shadow”，而是每类数据有清晰路由：

- qrf：必须保持可被 shujuku 历史读取。
- assistant：必须保持可被 host chat、regex depth、worldbook 识别。
- table/summary：必须走 `runTableUpdateCommit_ACU`。
- shadow：保存投影状态、配对关系、恢复信息。

## 15. V1.5 到 V2 的迁移原则

- V1.5 不实现 V2，但不能堵死 V2。
- 先稳定 exchange id、store key、host message id、状态枚举。
- V2 复用 V1.5 的回合状态，不重新定义同层交互协议。
- V2 第一阶段先做只读 Projection，不先改写入。
- 写路径改造必须从 qrf 和 table commit 两个关键落点开始验证。

## 16. V2 非目标

V2 不做：

- 绕过 shujuku 原生规划。
- 绕过 `GENERATION_ENDED` 填表链路。
- 删除真实 bridge floors。
- 把 IndexedDB/localStorage 当权威数据源。
- 让 testcard 拥有数据库写入规则。

## 17. 当前结论

短期先做 V1.5：

```txt
真实楼层桥接
+ 单回合队列
+ 当前 user floor qrf 观察
+ 失败释放
+ 自研视觉零层隐藏/镜像
+ 复用 shujuku 原生总结/填表链路
```

中期再做 V2：

```txt
ChatProjection
+ ShadowStore
+ WriteRouter
+ shujuku gateway/runtime 边界适配
```

这样可以先把 V1 的真实链路稳定成可用的 V1.5，再让 V2 作为架构升级自然接上，而不是在 V1.5 没落地时提前扩大范围。
