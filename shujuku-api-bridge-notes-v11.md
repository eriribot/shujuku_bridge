# shujuku API Bridge Notes v11

时间：2026-06-30  
范围：`src/testcard/App.vue`、真实 SillyTavern `http://127.0.0.1:8000/` 调试  
状态：v10 伪同层桥接已能跑通关键链路，但暴露出“数据承接层理念不对”的根因。v11 记录当前可用成果、失败点、以及下一步更适合真同层/伪同层共用的新方案。

## 一句话结论

当前实现不是“真同层”，而是：

```text
真实酒馆楼层桥接 + testcard 本地伪同层呈现
```

这条路可以让 shujuku 和酒馆助手进入真实发送/规划/生成链路，但会天然出现：

- 生成正文实际先出现在酒馆真实 assistant 楼层；
- testcard 再从真实楼层抽取正文复制回本地 UI；
- 刷新/重绘后真实桥楼层会重新被酒馆渲染，除非持续隐藏；
- 当归框早期显示的是未规划快照，不能把 `旁支 0` 当最终失败；
- 最终规划完成后，真实 user 桥楼层里 `<supplement>` 可变成 7 条，UI 必须用最终 `plannedUserText` 回填。

因此，当前补丁是止血，不是最终架构。

## 已经打通的地方

### 1. 真实发送门控能进 shujuku

当前链路：

```text
testcard 输入
  -> createChatMessages 写真实 user 桥楼层
  -> 给 user 桥楼层写 extra._acu_same_layer / _acu_same_layer_exchange_id
  -> eventSource.emit(MESSAGE_SENT, userId)
  -> /trigger await=true
  -> 酒馆原生生成真实 assistant 楼层
  -> shujuku 按真实 GENERATION_ENDED 自动填表
```

这个方向已经证明可行：shujuku 不是完全绕不开，只要它看到真实楼层和真实事件，就会进入规划/填表链。

### 2. user 桥楼层会被 shujuku 包装成规划文本

真实 chat 里成功样例：

```text
<本轮用户输入>
测试输入
</本轮用户输入>

<recall>
合计：0条
</recall>

<supplement>
# 补充信息（7条）
- ...
</supplement>
```

这说明“当归 7”不是靠 testcard 手搓出来的，而是 shujuku 真实规划后写进了真实 user 桥楼层。UI 应从这个最终 `plannedUserText` 渲染，而不是从原始输入提前渲染。

### 3. AI 正文可以从真实 assistant 楼层抽回 testcard

`waitForTavernReply()` 现在主要靠两类兜底：

- 监听 `STREAM_TOKEN_RECEIVED` / `MESSAGE_RECEIVED` / `GENERATION_ENDED` 等事件；
- 每 600ms 轮询 `SillyTavern.chat`，找 `afterId` 之后的真实 assistant 正文。

v10 已证明事件不稳定，不能只信事件；必须轮询真实 chat。

### 4. 已避免 testcard 二次触发填表

不能再走：

```text
shujuku 原生 GENERATION_ENDED 自动填表
+ testcard 手动 triggerUpdate({ sameLayerMessages })
```

这会导致 runtime revision 冲突、checkpoint 丢失、V2 replay 异常。当前保留策略是只等 shujuku 原生自动填表。

### 5. 当前止血补丁

`App.vue` 当前补了这些防漏逻辑：

- `activeTransientHideFromId`：生成期间临时隐藏 `afterId..lastId` 的真实桥楼层；
- `watchSameLayerDom()`：用 `MutationObserver` 在酒馆重绘后继续隐藏带 `_acu_same_layer` 标记的楼层；
- `removeDisplayedFloors()`：不再直接 `remove()`，而是 `display:none` 并打 `data-acu-same-layer-hidden`；
- `buildUserPreviewHtml()`：无规划块时显示 `...`，不再把未规划快照显示成确定的 `0`；
- `previewSource`：桥接完成后把最终 `plannedUserText` 回填给 user 当归框。

## 失败和暴露的问题

### 1. “刷新消息漏楼层”不是偶发 UI bug

根因：

```text
真实 chat 里仍然存在桥楼层
酒馆刷新/重绘时按真实 chat 重新渲染
testcard 之前只做了一次 DOM remove
```

所以刷新后楼层会回来。只删 DOM 永远不可靠，除非持续监听 DOM 并按真实 chat 标记隐藏。

### 2. 生成正文会先出现在真实酒馆楼层

这是当前桥接路线的本质：

```text
/trigger await=true -> 酒馆正常生成 assistant 楼层
testcard -> 再从真实 assistant 楼层抽正文
```

所以用户看到“正文在酒馆真实楼层生成，然后又被抽回同层卡”是正常现象，不是单点 bug。这说明当前只是伪同层。

### 3. `旁支 0` 可能只是生成中快照

当前现象：

```text
生成中：当归框还只有原始输入，旁支显示 0 或旧快照
规划后：真实 user 桥楼层出现 <supplement> 7条
回填后：当归框应显示拾遗 7
```

因此不能把生成中 `旁支 0` 当作最终失败。UI 必须明确区分：

- 未规划态；
- 规划完成态；
- 失败态。

v11 里先用 `...` 代替未规划态的 0。

### 4. 失败轮可能删除桥 user，导致后续无法复盘

`cleanupFailedBridgeFloors()` 仍会删除没有 shujuku 存储数据的失败桥楼层。调试时这会让失败现场消失，后续只能靠 trace 和控制台。

下一步如果继续排查，应临时禁止失败删除，至少保留最后一轮桥楼层。

### 5. 当前页面状态可能切到欢迎页

一次刷新后，127 页面回到了欢迎页，testcard message iframe 不存在。这会导致无法继续自动回归同层卡。接手者要先确认当前聊天已经打开到含 testcard 的那条消息。

## 真实根因：数据承接层理念不对

现在做法是：

```text
真实酒馆楼层：给 shujuku / 酒馆助手看
testcard 本地 messages：给用户看
```

这造成两个世界：

- shujuku 和酒馆助手认真实 chat；
- 用户看的同层 UI 是另一份本地状态；
- 两边靠抽取/复制/隐藏桥起来。

所以刷新、重绘、流式生成、规划快照都会产生错位。

真同层需要反过来：

```text
唯一事实源 = 酒馆真实 message
同层 UI = 真实 message 的渲染外壳
shujuku / 酒馆助手 / 用户看到的是同一份消息数据
```

## 新概念：通用承接层

下一版建议不要继续堆“隐藏真实楼层 + 本地复制 UI”。应该做一个通用 message adapter，兼容真同层和伪同层。

### 核心概念

```text
SameLayerEnvelope
```

每条同层消息在真实酒馆 message 里保存一个结构化 envelope：

```ts
extra: {
  _acu_same_layer: true,
  _acu_same_layer_exchange_id: string,
  _acu_same_layer_role: 'user' | 'assistant',
  _acu_same_layer_state: 'draft' | 'planning' | 'generating' | 'done' | 'failed',
  _acu_same_layer_payload: {
    rawInput?: string,
    plannedUserText?: string,
    recallCount?: number,
    supplementCount?: number,
    assistantText?: string,
    shujuku?: {
      hasCheckpoint?: boolean,
      writeCount?: number
    }
  }
}
```

真实 message 的 `mes/message` 字段保留给酒馆和模型上下文需要的文本；`extra._acu_same_layer_payload` 给 UI 渲染和状态恢复使用。

### 真同层模式

真同层模式下：

```text
真实 message 本身就是展示消息
UI 只是替换/增强该 message 的渲染
不再另存 testcard 本地 messages
刷新后从 SillyTavern.chat 里的 envelope 重建 UI
```

优点：

- 刷新不漏，因为没有第二套本地 UI；
- shujuku、酒馆助手、用户都围绕同一条真实 message；
- 规划状态、正文、checkpoint 都可挂在同一个 exchange 上。

风险：

- 必须掌握酒馆消息渲染钩子；
- 不能随便隐藏/删除真实 message；
- 要避免 UI HTML 污染模型上下文。

### 伪同层模式

伪同层模式下：

```text
真实桥楼层仍存在
但本地 UI 只从真实 envelope 读状态
不再维护独立真相
```

也就是说，即使仍用 iframe/testcard 展示，也不应该以 localStorage messages 为主，而应该：

```text
render = deriveUiFrom(SillyTavern.chat.filter(_acu_same_layer_exchange_id))
```

这样刷新后只要真实 chat 还在，UI 就能恢复；如果真实桥楼层被删，UI 也明确知道数据源没了。

## 推荐下一步路线

### 第一步：停止把 localStorage messages 当事实源

保留 localStorage 只做 UI 缓存，不做状态真相。启动时从真实 chat 扫描 `_acu_same_layer_exchange_id` 重建 testcard UI。

### 第二步：同层 envelope 化

写入 user 桥楼层时，不只写：

```ts
extra._acu_same_layer = true
```

还要写：

```ts
extra._acu_same_layer_payload.rawInput
extra._acu_same_layer_state = 'planning'
```

规划完成后把 `plannedUserText` 和 count 回写同一 exchange。

### 第三步：assistant 也纳入 envelope

生成真实 assistant 后，不只从中抽正文给本地 UI，还要把 assistant 楼层标记成同 exchange：

```ts
extra._acu_same_layer_role = 'assistant'
extra._acu_same_layer_payload.assistantText = finalText
extra._acu_same_layer_state = 'done'
```

这样刷新后能恢复完整一轮。

### 第四步：渲染层只读 envelope

当归框、正文、计数都从 envelope 推导，不从临时变量推导。

```text
rawInput -> 未规划态
plannedUserText -> 规划完成态
assistantText -> 生成完成态
```

### 第五步：再决定真同层还是伪同层

同一个 envelope 可支持两种 UI：

- 真同层：直接改酒馆消息 DOM 渲染；
- 伪同层：testcard iframe 读 envelope 渲染。

先把数据承接层统一，再讨论 UI 外观。

## 调试脚本

在宿主页面执行：

```js
() => {
  const st = window.SillyTavern?.getContext?.() || window.SillyTavern || {};
  const chat = Array.isArray(st.chat) ? st.chat : [];
  return chat.map((m, i) => ({
    i,
    is_user: m?.is_user,
    name: m?.name,
    len: String(m?.mes ?? m?.message ?? '').length,
    same: !!(m?.extra?._acu_same_layer || m?.extra?._acu_same_layer_exchange_id),
    exchange: m?.extra?._acu_same_layer_exchange_id,
    state: m?.extra?._acu_same_layer_state,
    payload: m?.extra?._acu_same_layer_payload,
    start: String(m?.mes ?? m?.message ?? '').slice(0, 160),
  }));
}
```

检查 DOM 是否漏：

```js
() => [...document.querySelectorAll('#chat .mes, .mes[mesid]')].map(el => ({
  mesid: el.getAttribute('mesid'),
  display: getComputedStyle(el).display,
  hiddenBySameLayer: el.getAttribute('data-acu-same-layer-hidden'),
  text: el.innerText?.slice(0, 120),
}));
```

检查 testcard iframe：

```js
() => {
  const frame = [...document.querySelectorAll('iframe')].find(iframe => {
    try { return !!iframe.contentWindow?.__testcard_state; } catch { return false; }
  });
  return {
    found: !!frame,
    render: frame?.contentWindow?.render_game_to_text?.(),
    previewText: [...(frame?.contentDocument?.querySelectorAll('iframe.TestCard__messagePreview') || [])].map(f => {
      try { return f.contentDocument?.body?.innerText; } catch { return ''; }
    }),
  };
}
```

## 当前代码状态

`src/testcard/App.vue` 里当前关键点：

- `buildUserPreviewHtml()`：当归框渲染，未规划显示 `...`，规划后解析 `<recall>` / `<supplement>`；
- `waitForTavernReply()`：事件 + chat poll 等待真实 assistant；
- `resolveStableFromPoll()`：避免第一段流式文本过早 resolve；
- `activeTransientHideFromId`：生成中隐藏 `afterId..lastId`；
- `watchSameLayerDom()`：刷新/重绘后继续隐藏已标记楼层；
- `sendThroughTavernBridge()`：真实 user 桥楼层 + `MESSAGE_SENT` + `/trigger await=true`；
- `DELETE_BRIDGE_FLOORS_AFTER_UPDATE = false`：成功后默认保留真实桥楼层。

## 接手注意事项

1. 不要把生成中的 `旁支 0` 当最终失败，必须看最终真实 user 桥楼层里的 `<supplement>`。
2. 不要把 DOM remove 当数据删除；刷新漏楼层说明真实 chat 仍有该楼层。
3. 不要恢复 `triggerUpdate({ sameLayerMessages })`，会和 shujuku 自动填表冲突。
4. 不要在 shujuku 落盘前删除真实 assistant 楼层，它可能带 checkpoint。
5. 下一步重点不是继续美化 UI，而是把同层状态写进真实 message envelope。

## 最短结论

当前 v10/v11 证明：

```text
真实楼层桥可以打通 shujuku。
本地伪 UI 可以抽正文显示。
但本地伪 UI 不是最终同层。
最终应做统一 envelope 承接层，让真同层和伪同层都从同一份真实 message 数据渲染。
```
