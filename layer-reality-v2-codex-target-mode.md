# LayerReality / FakerLayer V2 目标模式交接文档

> 目的：把本轮对话压缩成一个可交给 Codex 分析和执行的工程目标文档。  
> 当前结论：先以 V1 真实桥楼层打通 shujuku 原生链路，再以“明月高悬-0层脚本”这类 host-side ZeroLock 证明宿主侧常驻运行时，最后渐进升级到 V2 ShadowLayer / FakerLayer。  
> 目标模式：Codex 不要只讨论概念，必须把每个抽象落到 hook surface、可观测信号、最小改动、回滚开关和验收证据。

---

## 0. 对科研 idea 的方法论约束

很多科研/工程 idea 的早期阶段必然依赖直觉跳跃、跨域类比和概念重组。  
本项目里的 “VPN / VLESS Reality / 模拟器 / fakerlayer / shadow floors” 类比是有价值的，因为它把问题从 UI 层提升到了协议层和运行时虚拟化层。

但进入工程验证时，必须补一层：

```txt
抽象概念
  -> hook surface list
  -> 读写路径
  -> 事件顺序
  -> id/depth 映射
  -> 持久化语义
  -> 失败检测
  -> 可回滚开关
  -> 证据文件
```

原则：

```txt
可以先大胆提出 V2。
但每个 V2 主张最终都要落到：
它 patch 哪个函数？
它代理哪类事件？
它让哪个插件看到什么数据？
插件写入时到底落到哪里？
刷新后权威源在哪里？
```

---

## 1. 本轮对话提炼

用户核心判断：

1. V1 要先走通真实链路。
2. V1 不应停留在“隐藏真实楼层”。
3. 最终更理想的是 V2：宿主不生成真实可见/持久楼层，而是在同层卡或 host runtime 内模拟 shadow floors。
4. 插件看到的是被投影的“正常楼层”，但实际读写落到 FakerLayer / ShadowLayer。
5. 这类似 VLESS + Reality：外部协议指纹正常，内部连接和路由被我们接管。
6. 新上传的“明月高悬-0层脚本”说明 host-side 常驻脚本可以接管 SillyTavern 楼层视觉、事件监听、0 层镜像和 DOM 隐藏，是 V2 的重要地基。

当前分析结论：

```txt
V1:
  Real hidden host user/assistant bridge floors
  shujuku 原生链路可跑
  qrf_plot* 写真实 user
  assistant.mes 写真实 assistant
  UI 镜像回第 0 层

V1.5:
  Visual ZeroLock / 明月高悬
  真实楼层仍存在
  通过 host-side CSS、MutationObserver、事件监听，把视觉锁定到 0 层

V2:
  ShadowLayer / FakerLayer / LayerReality
  不创建真实宿主 user/assistant 楼层
  用 projected chat + write router + event proxy 欺骗插件
  插件以为自己读写正常楼层，实际读写 shadow store
```

---

## 2. 已知文件与事实锚点

### 2.1 V1 协议事实

V1 协议要求：

```txt
SillyTavern.getContext().chat 是权威数据源。
同层 UI、IndexedDB、localStorage 只做镜像和恢复缓存。
每轮 same-layer exchange 创建：
  1. hidden real user bridge floor
  2. hidden real assistant bridge floor
  3. visible same-layer host floor
```

数据位置：

```txt
qrf/planning:
  real host user bridge floor
  qrf_plot
  qrf_plot_tasks
  qrf_plot_preset

正文:
  real host assistant bridge floor
  mes

可见卡片:
  UI mirror

本地缓存:
  IndexedDB/localStorage，只做恢复缓存
```

典型 V1 生成流：

```txt
same-layer UI input
-> create real hidden host user floor
-> emit MESSAGE_SENT(userMessageId, 'extension')
-> triggerSlash('/trigger await=true')
-> shujuku native planning hook writes qrf_plot* to user floor
-> Tavern generation creates assistant floor
-> same-layer UI mirrors host user qrf and assistant text
```

### 2.2 V1 已验证 / 已修复事实

已有运行态交接记录显示：

```txt
V1 真实桥楼层已恢复。
qrf_plot/qrf_plot_tasks/qrf_plot_preset 已真实写入同层桥接 user 楼层。
testcard UI 已能从 host bridge floors 回填。
生成期、刷新期真实楼层闪现被逐步压缩。
最终通过生成期临时 CSS，把可见采样压到 visibleSampleCount === 0。
```

但 V1 的用户体验边界仍存在：

```txt
如果整个 SillyTavern 页面首次加载，且宿主先渲染历史桥楼层，
testcard iframe 还没机会执行任何隐藏代码，
理论上仍可能有极短暂真实楼层显示窗口。

若要彻底消除这个窗口，需要 host-side 常驻脚本提前注入隐藏/锁定逻辑。
```

### 2.3 明月高悬脚本事实

上传的 `酒馆助手脚本-明月高悬-0层脚本.json` 是一个 host-side 酒馆助手脚本，具备：

```txt
UI 面板：
  高悬明月
  启用0层锁定
  隐藏0层以外楼层
  流式输出同步到0层
  发送后预览用户输入
  镜像来源：最新AI / 最新消息
  调试显示隐藏楼层

宿主操作：
  hostWindow = window.parent
  注入 host CSS
  操作 #chat 和 .mes
  创建 gxmy-zero-lock / data-gxmy-hide / data-gxmy-visual-zero 类似视觉锁定标记
  MutationObserver 监听 #chat 子节点变化

事件监听：
  MESSAGE_SENT
  MESSAGE_RECEIVED
  GENERATION_STARTED
  GENERATION_STOPPED
  GENERATION_ENDED
  STREAM_TOKEN_RECEIVED
  MESSAGE_UPDATED
  MESSAGE_DELETED
  USER_MESSAGE_RENDERED
  CHARACTER_MESSAGE_RENDERED
  CHAT_CHANGED
  MESSAGE_SWIPED
```

定级：

```txt
明月高悬 = V1.5 Visual ZeroLock
不是完整 V2。
它证明 host-side 常驻脚本能做视觉 0 层、事件同步、DOM 收纳。
但没有证据显示它实现了：
  ShadowStore
  ChatProjection
  WriteRouter
  MessageIdMapper
  qrf_plot* shadow 写入
  TavernHelper / SillyTavern getContext 代理
```

---

## 3. 目标定义

### 3.1 最终目标：LayerReality V2

设计并逐步实现一个 host-side FakerLayer / ShadowLayer runtime，使同层卡无需生成真实宿主 user/assistant 楼层，也能让 shujuku、ACU、正则、世界书和 TavernHelper 认为它们正在处理普通 SillyTavern 聊天。

一句话目标：

```txt
视觉上只有第 0 层。
宿主 chat 中不产生真实同层 user/assistant 楼层。
插件读取 projected chat。
插件写入 shadow floors。
同层 UI 展示 shadow transcript。
刷新后从 shadow store 恢复。
```

### 3.2 非目标

当前阶段不要做：

```txt
1. 不直接删除 V1 real bridge。
2. 不直接修改 shujuku 大量内部逻辑。
3. 不把 assistant 生成成功当作 qrf_plot 成功。
4. 不把表摘要兜底当作剧情规划或召回成功。
5. 不绕过 shujuku 原生 hook 自造 planUserInput。
6. 不全局隐藏普通宿主楼层的 ACU 选项面板。
7. 不直接依赖远程 CDN 版本作为核心 runtime。
```

---

## 4. Hook Surface List

Codex 需要先建立完整 hook surface list。没有 hook surface 表之前，不进入 V2 strict mode 编码。

### 4.1 Read Surfaces：插件读哪里

必须调查和分类：

```txt
SillyTavern.getContext().chat
TavernHelper.getChatMessages()
getChatArray()
message_id / mesid / DOM .mes[mesid]
chat[i].is_user
chat[i].mes
chat[i].extra
chat[i].qrf_plot
chat[i].qrf_plot_tasks
chat[i].qrf_plot_preset
世界书扫描源
正则 depth 输入源
shujuku latest user 定位
数据库填表读取源
assistant 正文替换读取源
```

问题：

```txt
这些 read surface 是否都能通过 patch/proxy 投影 shadow floors？
哪些模块在加载时就缓存了 chat 引用？
哪些模块每次动态调用 getContext？
哪些模块绕过 TavernHelper 直接读全局对象？
```

### 4.2 Write Surfaces：插件写哪里

必须调查和分类：

```txt
TavernHelper.createChatMessages()
TavernHelper.setChatMessages()
chat[i].mes = ...
chat[i].qrf_plot = ...
chat[i].qrf_plot_tasks = ...
chat[i].qrf_plot_preset = ...
chat[i].extra = ...
MESSAGE_UPDATED
saveChatToHost / saveChat
localStorage / IndexedDB
AutoCardUpdaterAPI 写表入口
assistant 正文替换入口
```

问题：

```txt
写入 qrf_plot* 的实际函数路径是什么？
savePlotToLatestMessage_ACU(true) 如何找楼层？
它是通过 hash、latest user、pending hash，还是 message id？
能否把目标定位到 virtual user id？
如果不能，是否需要在 projected chat 中模拟 pending hash？
```

### 4.3 Event Surfaces：事件流

必须调查和分类：

```txt
MESSAGE_SENT
MESSAGE_RECEIVED
MESSAGE_UPDATED
MESSAGE_DELETED
MESSAGE_EDITED
USER_MESSAGE_RENDERED
CHARACTER_MESSAGE_RENDERED
CHAT_CHANGED
GENERATION_STARTED
GENERATION_STOPPED
GENERATION_ENDED
STREAM_TOKEN_RECEIVED
MESSAGE_SWIPED
GENERATION_AFTER_COMMANDS
```

问题：

```txt
事件 payload 是否带 message id？
插件是否只依赖事件，还是事件后再读 chat？
virtualId 如何映射？
事件顺序是否要完全模拟普通发送？
如果 projected chat 只在事件处理期间生效，异步任务结束后是否会穿帮？
```

### 4.4 Generation Surfaces：生成链路

必须调查和分类：

```txt
triggerSlash('/trigger await=true')
TavernHelper.generate(...)
TavernHelper.generateRaw(...)
Connection Manager profile 调用
SillyTavern 原生生成提交点
stream token 更新点
assistant message 创建点
assistant mes 最终提交点
```

问题：

```txt
V2 是否仍调用原生生成？
如果调用原生生成，如何防止它创建真实 assistant 楼层？
能否只拦截生成结果而不写 host chat？
如果不能，V2 strict mode 需要替代哪一层 generation adapter？
```

### 4.5 DOM Surfaces：显示与泄漏

必须调查和分类：

```txt
#chat
#chat > .mes
.mes[mesid]
.mes_block
TavernHelper iframe 宿主楼层
ACU/shujuku option panel
变量更新面板
数据库更新面板
toast
```

V2 可复用明月高悬/ZeroLock 的部分：

```txt
host-side CSS
MutationObserver
stream preview
manual reveal
emergency disable
```

### 4.6 Storage Surfaces：刷新恢复

必须调查和分类：

```txt
SillyTavern chat persistence
card message extra
TavernHelper script storage
IndexedDB
localStorage
shadow store key
exchange id
virtual id map
```

问题：

```txt
V2 strict mode 下，shadow transcript 放哪里？
刷新后如何保证 shadow floors 在插件读取前就恢复？
能否 host-side script 比 testcard iframe 更早加载？
```

---

## 5. V2 架构草案

### 5.1 LayerReality Runtime 模块

```txt
LayerRealityRuntime
├─ HostBootstrap
│  ├─ 安装 host-side runtime
│  ├─ 注入 host CSS
│  ├─ 提供 emergency disable
│  └─ 管理 feature flags
│
├─ ZeroLockDisplayAdapter
│  ├─ 复用明月高悬视觉 0 层思路
│  ├─ 隐藏非 0 层 / 或隐藏泄漏 DOM
│  ├─ 生成期同步预览
│  └─ manual reveal/debug
│
├─ ShadowStore
│  ├─ virtual user floors
│  ├─ virtual assistant floors
│  ├─ qrf_plot*
│  ├─ assistant mes
│  ├─ exchange id
│  └─ persistence
│
├─ MessageIdMapper
│  ├─ virtualId -> shadow floor
│  ├─ projected index -> virtualId
│  ├─ virtual depth
│  └─ event id translation
│
├─ ChatProjection
│  ├─ project real chat + shadow floors
│  ├─ expose projected chat to read surfaces
│  ├─ maintain depth semantics
│  └─ prevent double prompt pollution
│
├─ WriteRouter
│  ├─ route qrf_plot* writes to shadow user
│  ├─ route assistant mes writes to shadow assistant
│  ├─ route extra/is_hidden updates
│  └─ emulate MESSAGE_UPDATED/save semantics
│
├─ EventProxy
│  ├─ emit virtual MESSAGE_SENT
│  ├─ translate ids in event payloads
│  ├─ keep event order compatible
│  └─ isolate projection lifetime
│
├─ GenerationAdapter
│  ├─ V1 hybrid: trigger real generation then mirror/diff
│  ├─ V2 strict: intercept/replace assistant creation
│  └─ stream token routing
│
└─ ShujukuCompatibility
   ├─ savePlotToLatestMessage_ACU compatibility
   ├─ qrf pending hash compatibility
   ├─ regex depth compatibility
   ├─ worldbook compatibility
   └─ table update compatibility
```

### 5.2 Shadow floor 数据结构草案

```ts
type ShadowMessageRole = 'user' | 'assistant';

interface ShadowFloor {
  virtualId: number;
  projectedIndex: number;
  exchangeId: string;
  storeKey: string;
  role: ShadowMessageRole;
  is_user: boolean;
  mes: string;
  name?: string;
  extra: Record<string, any>;
  qrf_plot?: string;
  qrf_plot_tasks?: Record<string, any>;
  qrf_plot_preset?: string;
  createdAt: number;
  updatedAt: number;
  source: 'layer-reality-shadow';
}

interface ShadowTurn {
  exchangeId: string;
  userVirtualId: number;
  assistantVirtualId?: number;
  userInputHash: string;
  status: 'created' | 'planning' | 'planned' | 'generating' | 'done' | 'failed';
}
```

### 5.3 Projected chat 规则

```txt
ProjectedChat = RealChatWithoutSameLayerBridge + ShadowFloorsForCurrentCard

约束：
1. 普通宿主楼层不能被污染。
2. 同层卡 shadow floors 在插件视角中必须像普通 user/assistant。
3. 同层 UI 自己的镜像不能再被 prompt / regex / shujuku 扫到第二次。
4. depth 必须与普通聊天一致。
5. 如果插件写 projected chat[i]，WriteRouter 必须知道 i 对应 shadow floor 还是真实 floor。
```

---

## 6. V1 -> V2 渐进路线

### Phase 0：保留 V1，补文档与观测

目标：不改行为，只补全 hook surface map。

任务：

```txt
1. 搜索 SillyTavern/TavernHelper/shujuku 中所有 chat 读写点。
2. 列出 savePlotToLatestMessage_ACU 的目标定位条件。
3. 列出 qrf_plot* 写入链路。
4. 列出 assistant.mes 生成和替换链路。
5. 列出正则/worldbook/数据库更新读取源。
```

输出：

```txt
docs/layer-reality/hook-surface-map.md
docs/layer-reality/shujuku-write-path.md
docs/layer-reality/event-order.md
```

### Phase 1：抽离 Visual ZeroLock

目标：把明月高悬思路吸收为本地可审计模块。

任务：

```txt
1. 不直接依赖远程 CDN。
2. 拆出 ZeroLockDisplayAdapter。
3. 保留 emergency disable。
4. 保留 manual reveal。
5. 保留生成期 stream preview。
6. 保留 MutationObserver / host CSS。
```

输出：

```txt
src/layer-reality/zero-lock-display-adapter.ts
src/layer-reality/host-bootstrap.ts
```

验收：

```txt
V1 real bridge 行为不变。
视觉闪现不回退。
普通楼层可通过 manual reveal 查看。
```

### Phase 2：ShadowStore 只读镜像

目标：仍使用 V1 真实桥楼层，但同时把每轮 user/assistant/qrf/mes 镜像到 ShadowStore。

任务：

```txt
1. 在 V1 成功后创建 shadow copy。
2. shadow copy 包含 qrf_plot* 与 assistant mes。
3. 刷新后 UI 可以从 ShadowStore 或真实 bridge 恢复，并做 diff。
```

输出：

```txt
src/layer-reality/shadow-store.ts
output/shadow-vs-real-diff.json
```

验收：

```txt
shadow transcript 与 real bridge transcript 一致。
qrf_plot* 一致。
assistant mes 一致。
```

### Phase 3：ChatProjection 只读实验

目标：在 feature flag 下，让部分 read surface 能看到 projected chat。

任务：

```txt
1. patch SillyTavern.getContext().chat 的读取结果。
2. patch TavernHelper.getChatMessages() 的读取结果。
3. 只读，不拦截写入。
4. 记录插件是否实际读取 projected floors。
```

验收：

```txt
读到 projected shadow floors 的调用点被日志证明。
关闭 flag 后完全恢复。
```

### Phase 4：WriteRouter 实验

目标：在 feature flag 下，把写入 virtual floor 的 qrf_plot* / mes 路由到 ShadowStore。

任务：

```txt
1. 代理 setChatMessages。
2. 代理 message object mutation 或提供 Proxy object。
3. 代理 MESSAGE_UPDATED/save 语义。
4. 捕捉 qrf_plot* 写入。
5. 捕捉 assistant.mes 写入。
```

验收：

```txt
shujuku 规划成功后，ShadowStore user floor 有 qrf_plot*。
assistant 完成后，ShadowStore assistant floor 有 mes。
真实宿主 chat 不新增同层 user/assistant。
```

### Phase 5：Hybrid V1 + Shadow 双跑

目标：同一轮同时跑 V1 real bridge 与 V2 shadow projection，对比结果。

任务：

```txt
1. V1 真实桥楼层仍作为保底。
2. V2 shadow 同时收集 projected 读写。
3. 比较 qrf、assistant、表更新、regex 结果。
```

验收：

```txt
V1 与 V2 shadow 结果一致率达到可接受水平。
任何差异都有具体 hook surface 归因。
```

### Phase 6：Strict Virtual Mode

目标：在一次性测试 profile 中，不创建真实同层 user/assistant 楼层，只使用 ShadowLayer。

前置条件：

```txt
1. Phase 5 连续多轮一致。
2. emergency disable 可用。
3. V1 fallback 可一键恢复。
4. 有完整日志。
```

验收：

```txt
宿主 chat.length 不因同层发送增加真实 user/assistant。
shujuku 规划能写入 ShadowStore user.qrf_plot*。
ShadowStore assistant 有 mes。
正则/世界书/数据库链路行为与 V1 对齐。
刷新后 UI 从 ShadowStore 恢复。
```

---

## 7. Codex 目标模式 Prompt

将下面这段作为 Codex 的任务提示：

```txt
你现在进入目标模式，目标不是泛泛讨论，而是为 LayerReality / FakerLayer V2 建立可执行工程路线。

背景：
- 当前 V1 已用真实 hidden host user/assistant bridge floors 跑通 shujuku 原生链路。
- V1 的权威数据是 SillyTavern.getContext().chat。
- qrf_plot/qrf_plot_tasks/qrf_plot_preset 存在 real host user bridge floor。
- assistant 正文存在 real host assistant floor 的 mes。
- 同层 UI 只是镜像。
- 用户希望升级到 V2：不创建真实宿主 user/assistant 楼层，而是用 ShadowLayer / ChatProjection / WriteRouter 让插件认为虚拟楼层是真实楼层。
- 上传的“明月高悬-0层脚本”是 V1.5 Visual ZeroLock，可作为 host-side DisplayAdapter 参考，但它不是完整 V2。

你的任务：
1. 先不要写 strict V2 实现。
2. 先阅读现有项目，建立 hook surface list。
3. 输出每个模块的 read surfaces / write surfaces / event surfaces / generation surfaces / DOM surfaces / storage surfaces。
4. 判断哪些 surface 可以代理，哪些可能绕过代理。
5. 设计 LayerReality Runtime 的最小模块边界。
6. 给出 V1 -> V2 的渐进迁移 PR 列表。
7. 每个 PR 必须有 feature flag、fallback、验收方法、日志证据。
8. 禁止删除 V1 real bridge。
9. 禁止把 fake planUserInput / 表摘要兜底当作成功。
10. 所有 qrf/正文成功判断必须能落到明确字段和明确消息对象/ShadowFloor。

第一阶段交付物：
- docs/layer-reality/hook-surface-map.md
- docs/layer-reality/v2-feasibility.md
- docs/layer-reality/v1-to-v2-migration.md
- src/layer-reality/types.ts 草案
- 不改变运行行为的观测日志 patch
```

---

## 8. 验收标准

### V1 保底验收

```txt
npm run build
node output/check-testcard-real-host-bridge.mjs
node output/check-testcard-same-layer-fixes.mjs
UTF-8 replacement character check
```

运行态：

```txt
beforeLength = SillyTavern.getContext().chat.length
发送唯一 input
chat[beforeLength].is_user === true
chat[beforeLength].qrf_plot* 出现
chat[beforeLength + 1].mes 有 assistant 正文
UI user card planStatus === success/qrf_plot_saved
visibleSampleCount === 0
刷新后 UI 能恢复
```

### V2 实验验收

```txt
strictVirtualMode === true
发送同层 input
真实 host chat 不新增同层 user/assistant
projected chat 中存在 virtual user/assistant
shujuku 规划能写入 ShadowStore user.qrf_plot*
assistant 正文写入 ShadowStore assistant.mes
正则/世界书/数据库行为与 V1 对齐
刷新后从 ShadowStore 恢复
关闭 flag 后 V1 real bridge 正常工作
```

---

## 9. 风险清单

```txt
1. shujuku 可能直接持有原始 chat 引用，导致 getContext patch 无效。
2. 某些插件可能在 runtime 安装前读取/缓存 chat。
3. 正则 depth 可能使用宿主真实 DOM/message index，而不是 projected chat。
4. 世界书扫描可能绕过 TavernHelper。
5. 原生生成可能强制创建 assistant host floor，strict V2 需要 GenerationAdapter。
6. message id / mesid / depth 不一致会导致 qrf 写错楼层。
7. 异步规划任务可能在 projection lifetime 结束后才写入。
8. WriteRouter 若覆盖不完整，会造成一部分写 shadow，一部分写 real，状态分裂。
9. shadow persistence 若晚于插件读取，会导致刷新后穿帮。
10. host-side patch 可能影响普通聊天，必须有 feature flag 和 emergency disable。
```

---

## 10. 推荐命名

```txt
LayerReality        推荐，表达 Reality/VLESS 类比
FakerLayer          可用，但容易被误解成 fake data
ShadowLayer         推荐，表达 shadow floors
ShadowChatProjection 推荐，表达 projected chat
ZeroLockDisplayAdapter  对应明月高悬视觉层
WriteRouter         必需模块名
MessageIdMapper     必需模块名
EventProxy          必需模块名
```

---

## 11. 一句话结论

```txt
V1 是桥：真实楼层负责协议和数据，第 0 层负责体验。
明月高悬是 V1.5：证明 host-side 视觉 0 层和事件监听可行。
V2 是虚拟网卡：插件读 projected chat，插件写 shadow store，宿主不再产生真实同层楼层。
下一步不是直接写 V2，而是先建立 hook surface map，然后用 V1 双跑验证 ShadowLayer。
```
