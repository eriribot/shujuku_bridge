# shujuku API Bridge Notes v10

时间：2026-06-30  
范围：`src/testcard/App.vue`、127 页面调试链路  
状态：伪同层桥接继续推进。当前最重要结论是：**酒馆生成事件不可靠，必须用真实 chat 轮询兜底；testcard 不再二次触发 shujuku 填表。**

## 一句话结论

当前仍然不是最终“真同层呈现”，而是：

```text
真楼层桥 + 伪同层呈现 + shujuku 自动填表
```

- 真楼层桥：testcard 后台写真实 user 楼层，补 `MESSAGE_SENT`，再 `/trigger await=true` 让酒馆生成真实 assistant 楼层。
- 伪同层呈现：testcard 自己的 UI 显示本轮 user/assistant；真实桥楼层只隐藏 DOM，默认不删除。
- shujuku 填表：不再由 testcard 调 `triggerUpdate({ sameLayerMessages })`，而是让 shujuku 监听真实 `GENERATION_ENDED` 自动填表。
- v10 的关键修正：`MESSAGE_RECEIVED` / `GENERATION_ENDED` / `STREAM_TOKEN_RECEIVED` 可能丢，`/trigger await=true` 也可能先返回空字符串，所以 `waitForTavernReply()` 必须轮询 `SillyTavern.chat` 找真实 assistant 楼层。

## v10 最重要修改

### 1. 修复“规划成功后卡在生成正文”

这轮最关键的发现不是 UI 问题，而是事件链不稳定：

```text
MESSAGE_SENT 能发出
GENERATION_STARTED 能收到
/trigger await=true 可能返回 ""
STREAM_TOKEN_RECEIVED / MESSAGE_RECEIVED / GENERATION_ENDED 不一定能被 testcard 收到
真实 assistant 楼层可能几十秒后才出现在 SillyTavern.chat
```

所以旧逻辑会误判“酒馆没有正文”，导致 UI 卡在规划成功/生成正文阶段，或者提前清理失败桥楼层。

现在 `waitForTavernReply()` 做了三层兜底：

1. 继续监听 `STREAM_TOKEN_RECEIVED`、`MESSAGE_RECEIVED`、`GENERATION_ENDED`、`GENERATION_STARTED`、`GENERATION_STOPPED`。
2. 每 600ms 扫一次 `SillyTavern.chat`，找 `afterId` 之后的非 user 正文；命中时以 `chat_poll` 结束等待。
3. `/trigger` 返回空字符串时，如果已经收到 `GENERATION_STARTED`，不再 1.8 秒快速失败，而是继续等真实 AI 楼层。

### 2. 停止 testcard 二次填表

v9 后半段已经发现 RuntimeRevision 冲突：

```text
[TableUpdateCommit] applyUnifiedGroupFillResponses:snapshot failed
RuntimeRevision 表 ... 已变化
[V2 Replay] 未找到 full checkpoint
```

根因是同一轮被填表两次：

```text
shujuku 原生 GENERATION_ENDED 自动填表
testcard 又 triggerUpdate({ sameLayerMessages })
```

v10 继续保持这个修正：`sendThroughTavernBridge()` 只创建真实桥楼层和等待回复，不再主动调用 `triggerUpdate({ sameLayerMessages })`。代码里保留日志：

```text
[testcard same-layer] 跳过 triggerUpdate(sameLayerMessages)，等待 shujuku 自动填表链路。
```

### 3. 真实桥楼层默认只隐藏，不删除

当前：

```ts
const DELETE_BRIDGE_FLOORS_AFTER_UPDATE = false;
```

原因：shujuku 当前会把 checkpoint / V2 replay / 表格状态和最新 AI 楼层关联。生成后马上删除真实桥楼层，容易让后续回放和持久化链路失去依据。

现在策略是：

- 成功桥楼层：DOM 隐藏，真实 chat 数据保留。
- 失败桥楼层：如果没有 `TavernDB_ACU_IsolatedData` 等 shujuku 数据，可以删除；如果有 DB 数据，保护不删。
- 以后只有确认 shujuku 已完整落盘后，才能重新考虑删除真实桥楼层。

### 4. 清掉本地孤儿 user

“玩家 #8674e3 测试输入还在”的原因是：上一轮生成中断时，本地 UI 已经写入 user，但 assistant 没回来。

现在 `restoreFromLocal()` 会丢弃没有同 exchange assistant 的本地 user，避免刷新后旧测试输入继续卡在 UI。

### 5. 暴露桥接 trace，方便 127 页面直接看状态

iframe 内现在暴露：

```js
window.__testcard_state
window.__testcard_debug.dump()
window.render_game_to_text()
```

用途：

- 看最近桥接事件：`bridge_user_created`、`message_sent_emitted`、`generation_started`、`resolve_probe`、`chat_poll`、`failed_bridge_cleanup`。
- 看 UI 消息、错误、最近 trace。
- 给 Playwright / DevTools 快速判断是否还卡住。

## 当前数据流程图

### 图版

```mermaid
flowchart TD
  A[用户在 testcard 输入] --> B[testcard 本地 messages 先写 user]
  B --> C[createChatMessages 写真实 user 桥楼层<br/>refresh:none]
  C --> D[eventSource.emit MESSAGE_SENT]
  D --> E[shujuku 真实发送门控开始规划]
  D --> F[/trigger await=true<br/>酒馆原生生成]
  F --> G[GENERATION_STARTED 可能收到]
  F --> H[/trigger 可能提前返回空字符串]
  F --> I[真实 assistant 楼层稍后写入 SillyTavern.chat]
  G --> J[waitForTavernReply 监听事件]
  H --> J
  I --> K[chat_poll 每 600ms 扫 chat]
  J --> L{是否拿到正文}
  K --> L
  L -->|拿到| M[复制正文回 testcard 本地 assistant UI]
  M --> N[plannedUserText 渲染 planned context]
  I --> O[shujuku 在 GENERATION_ENDED 自动填表]
  O --> P[DB / 表格 / checkpoint 由 shujuku 持久化]
  M --> Q[隐藏真实桥楼层 DOM]
  Q --> R[默认保留真实 chat 楼层<br/>不删除 checkpoint 来源]
  L -->|120 秒无正文| S[报错并清理失败桥楼层]
  S --> T[有 shujuku 数据的楼层保护不删]
```

### 文本版

```text
testcard 本地 user
  ↓
createChatMessages 写真实 user 桥楼层
  ↓
emit MESSAGE_SENT，让 shujuku/酒馆助手看到真实发送
  ↓
/trigger await=true 让酒馆原生生成
  ↓
事件监听 + chat_poll 同时等待正文
  ↓
真实 assistant 楼层出现在 SillyTavern.chat
  ↓
waitForTavernReply 取正文
  ↓
testcard 本地 UI 写 assistant
  ↓
plannedUserText 渲染 planned context
  ↓
shujuku 根据真实 GENERATION_ENDED 自动填表
  ↓
真实桥楼层 DOM 隐藏，但默认保留 chat 数据
```

## 关键代码位置

`src/testcard/App.vue`

| 代码点 | 作用 |
| --- | --- |
| `bridgeTrace = ref<any[]>([])` | 记录桥接链路事件，供 127 页面排查。 |
| `DELETE_BRIDGE_FLOORS_AFTER_UPDATE = false` | 成功桥楼层默认只隐藏，不删除。 |
| `restoreFromLocal()` | 启动时清掉没有 assistant 的本地孤儿 user。 |
| `pushBridgeTrace()` | 所有关键链路统一打 trace。 |
| `waitForTavernReply()` | 等酒馆真实回复；v10 核心修复在这里。 |
| `findReplyFromChat()` | 从 `SillyTavern.chat` 找 `afterId` 后的真实 assistant 正文。 |
| `pollTimerId` / `chat_poll` | 每 600ms 轮询真实 chat，兜底丢失的生成事件。 |
| `scheduleNoReplyFail()` | `/trigger` 空返回后，如果已经开始生成，不再快速失败。 |
| `armNoTokenWatchdog()` | 生成开始后 120 秒仍无正文才报错。 |
| `cleanupFailedBridgeFloors()` | 失败时只删除无 shujuku 数据的桥楼层。 |
| `sendThroughTavernBridge()` | 主桥接流程；不再调用 `triggerUpdate({ sameLayerMessages })`。 |
| `window.__testcard_debug.dump()` | DevTools 读取 iframe 内部 trace。 |

## 数据链路监听脚本

这是这轮最有价值的检查工具。它直接 hook 宿主页面的 `SillyTavern.eventSource`，记录关键事件、事件参数、chat 长度和最后一条 chat。用它能分清楚到底是：

- 酒馆没开始生成；
- 开始生成但没有正文事件；
- `/trigger` 提前空返回；
- 事件没到 testcard，但真实 AI 楼层已经写进 `SillyTavern.chat`；
- shujuku 填表链路是否在真实楼层之后继续跑。

### 使用顺序

1. 保持当前开发方式：`pnpm watch`。
2. 打开 `http://127.0.0.1:8000`，确保 testcard iframe 已加载最新 blob。
3. 打开宿主页面 DevTools Console。注意脚本要在宿主页面执行，不是在 iframe 内单独执行。
4. 先粘贴“安装监听脚本”。
5. 发送一条 testcard 消息，可以手点 UI，也可以用下面的“提交测试消息脚本”。
6. 生成过程中执行“读取监听日志”，观察最后 80 条。
7. 如果 UI 卡住，再执行“读取 testcard 状态脚本”，看 iframe 内 `bridgeTrace` 和本地错误。

### 安装监听脚本

```js
() => {
  const st = window.SillyTavern?.getContext?.() || window.SillyTavern || {};
  const eventSource = st.eventSource;
  const eventTypes = st.eventTypes || {};
  if (!eventSource || typeof eventSource.on !== 'function') return { ok: false, reason: 'eventSource.on missing' };

  if (window.__bridgeProbe?.stops) {
    for (const stop of window.__bridgeProbe.stops) { try { stop(); } catch {} }
  }

  const compact = (value) => {
    if (value == null) return value;
    if (typeof value === 'string') return value.length > 240 ? value.slice(0, 240) + '...' : value;
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.slice(0, 5).map(compact);
    if (typeof value === 'object') {
      const out = {};
      for (const key of ['message_id','id','role','is_user','name','type','mes','message','text','content','token','data']) {
        if (key in value) out[key] = compact(value[key]);
      }
      return Object.keys(out).length ? out : String(value);
    }
    return String(value);
  };

  const logs = [];
  const stops = [];
  const add = (label, type) => {
    if (!type) return;
    const handler = (...args) => {
      const chat = Array.isArray(st.chat) ? st.chat : [];
      logs.push({
        at: new Date().toISOString(),
        label,
        type,
        args: args.map(compact),
        chatLength: chat.length,
        last: compact(chat[chat.length - 1]),
      });
      if (logs.length > 300) logs.splice(0, logs.length - 300);
    };
    eventSource.on(type, handler);
    stops.push(() => {
      if (typeof eventSource.removeListener === 'function') eventSource.removeListener(type, handler);
      else if (typeof eventSource.off === 'function') eventSource.off(type, handler);
    });
  };

  for (const name of ['MESSAGE_SENT','GENERATION_STARTED','STREAM_TOKEN_RECEIVED','MESSAGE_RECEIVED','GENERATION_ENDED','GENERATION_STOPPED']) {
    add(name, eventTypes[name] || name.toLowerCase());
  }

  window.__bridgeProbe = {
    logs,
    stops,
    dump: () => logs.slice(),
    clear: () => { logs.length = 0; },
  };

  return {
    ok: true,
    eventTypes: Object.fromEntries(
      ['MESSAGE_SENT','GENERATION_STARTED','STREAM_TOKEN_RECEIVED','MESSAGE_RECEIVED','GENERATION_ENDED','GENERATION_STOPPED']
        .map(name => [name, eventTypes[name] || name.toLowerCase()])
    ),
  };
}
```

### 读取监听日志

```js
() => window.__bridgeProbe?.dump?.()?.slice(-80)
```

### 清空监听日志

```js
() => {
  window.__bridgeProbe?.clear?.();
  return { ok: true };
}
```

### 停止监听

```js
() => {
  for (const stop of window.__bridgeProbe?.stops || []) {
    try { stop(); } catch {}
  }
  delete window.__bridgeProbe;
  return { ok: true };
}
```

### 读取 testcard iframe 状态

```js
() => {
  const frame = [...document.querySelectorAll('iframe')].find(iframe => {
    try { return !!iframe.contentWindow?.__testcard_state; } catch { return false; }
  });
  const w = frame?.contentWindow;
  const st = window.SillyTavern?.getContext?.() || window.SillyTavern || {};
  const chat = Array.isArray(st.chat) ? st.chat : [];
  return {
    found: !!frame,
    render: w?.render_game_to_text?.(),
    debugDump: w?.__testcard_debug?.dump?.()?.slice(-80),
    messages: w?.__testcard_state?.messages?.value?.map(m => ({
      role: m.role,
      text: String(m.text).slice(0, 200),
      exchangeId: m.exchangeId,
    })),
    error: w?.__testcard_state?.lastPersistError?.value,
    chatLength: chat.length,
    tail: chat.slice(-10).map((m, i) => ({
      idx: chat.length - 10 + i,
      is_user: m?.is_user,
      role: m?.role,
      name: m?.name,
      len: String(m?.mes ?? m?.message ?? '').length,
      start: String(m?.mes ?? m?.message ?? '').slice(0, 200),
      extra: m?.extra,
      hasIso: !!m?.TavernDB_ACU_IsolatedData,
    })),
  };
}
```

### 提交测试消息脚本

会真的往当前聊天发消息。只在需要复现链路时用。

```js
async () => {
  const frame = [...document.querySelectorAll('iframe')].find(iframe => {
    try { return !!iframe.contentWindow?.__testcard_state; } catch { return false; }
  });
  if (!frame) return { ok: false, reason: 'testcard frame not found' };
  const doc = frame.contentDocument;
  const input = doc.querySelector('input[aria-label="输入消息"], input[type="text"]');
  const form = doc.querySelector('form');
  input.value = '测试输入';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  return { ok: true };
}
```

## 怎么读脚本结果

### 正常但慢的情况

```text
MESSAGE_SENT
GENERATION_STARTED
中间可能没有 STREAM_TOKEN_RECEIVED / MESSAGE_RECEIVED / GENERATION_ENDED
chatLength 过一段时间增加
最后一条 chat 是非 user，mes/message 有正文
testcard bridgeTrace 出现 chat_poll 且 replyLength > 0
```

这说明事件确实丢了，但 v10 的 `chat_poll` 兜底生效。

### `/trigger` 空返回但不该失败

如果日志里看到 `/trigger await=true` 返回空，且已经有 `GENERATION_STARTED`，这不是立即失败条件。现在应该继续等真实 chat 楼层。

只有满足下面条件才算真失败：

```text
GENERATION_STARTED 后 120 秒仍没有 stream 正文
SillyTavern.chat 里也没有 afterId 之后的非 user assistant 正文
```

### shujuku 表格仍然失败

如果 testcard 已经拿到 assistant 正文，但 shujuku 仍报：

```text
[V2 Replay] 未找到 full checkpoint
RuntimeRevision 已变化
```

优先检查：

1. 是否还有别的地方手动调用 `triggerUpdate({ sameLayerMessages })`。
2. 真实 assistant 楼层是否被删除。
3. 最新 AI 楼层里是否有 `TavernDB_ACU_IsolatedData` 或相关 checkpoint。
4. shujuku 自己的 `GENERATION_ENDED` 自动链路是否重复触发。

## 验收清单

1. 刷新 127 页面，确保加载 watch 产物。
2. 安装 `__bridgeProbe`。
3. 发送一条 testcard 消息。
4. 期望本地 UI 先出现 user，随后出现 assistant；旧的“玩家测试输入”刷新后不应残留。
5. 期望 `__testcard_debug.dump()` 里能看到：

```text
bridge_user_created
message_sent_emitted
slash_start
generation_started
resolve_probe/chat_poll
```

6. 如果宿主没发 `MESSAGE_RECEIVED` / `GENERATION_ENDED` 给 testcard，但 `chat_poll` 最后拿到正文，这是 v10 预期。
7. 期望 shujuku 自动填表，不应再看到 testcard 手动 `triggerUpdate({ sameLayerMessages })` 的二次填表。
8. 成功桥楼层默认不删除，只隐藏 DOM。
9. failed cleanup 只能删无 shujuku 数据的桥楼层，有 DB 数据的楼层必须保护。

## 给下一轮的注意事项

- 不要把“事件没收到”当成“酒馆没生成”。先看 `SillyTavern.chat`。
- 不要恢复 `triggerUpdate({ sameLayerMessages })`，除非已经彻底关掉 shujuku 的自动 `GENERATION_ENDED` 填表，否则会再次制造 RuntimeRevision 冲突。
- 不要急着删除真实桥楼层。当前 shujuku 的 checkpoint 和 V2 replay 仍依赖真实 AI 楼层。
- 如果要继续向“真同层呈现”推进，先保证 v10 的伪同层桥完整稳定：生成、规划、表格落盘、刷新恢复、失败清理都稳定后，再把 testcard 本地 UI 替换成固定真实展示楼层。
