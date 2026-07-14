# shujuku API Bridge Notes v12

时间：2026-06-30  
范围：`src/testcard/App.vue`、`src/testcard/index.ts`、`dist/testcard/index.html`  
约束：不修改 `SillyTavern-release`。本轮只改 testcard 与构建产物。

## 2026-06-30 用户补充记录：当前仍未达标

重要：用户明确指出，当前 testcard 仍不是真正的同层卡，只能算“伪同层/宿主 DOM 挂载实验”。

当前实现虽然不再把 Vue UI 留在 iframe 内，而是通过 `index.ts` 挂到了宿主 `.mes[mesid]` 的 DOM 下，但它仍然表现为：

```text
酒馆原始消息楼层
  -> testcard 自己追加的 UI/消息列表
  -> 一问一答仍以普通气泡/当归卡片堆在这个 UI 内
```

这不是用户要的最终形态。

用户给出的目标形态是：

```text
整条同层卡记录被“角色卡自己的美化页面”完整包裹
  -> 页面本身承担对话/记录/翻页/原纸/护眼/夜读/对话记录等 UI
  -> 一问一答不是裸露在酒馆消息楼层里的普通气泡
  -> 用户输入和 AI 回复都应成为美化页面内部的记录项
  -> 参阅/流转/旁支/拾遗等交互应在这个美化页面内部可点开、可切换、可查看
```

参考截图中的目标页面特征：

- 顶部有日期、时间、地点、班级/状态等整体包装。
- 有“原纸 / 护眼 / 夜读 / 对话记录 / 已落笔”等标签。
- 有分页/楼层索引，如 239、240、241，前页/后页按钮。
- 正文记录在页面内部滚动/翻页，而不是散落在酒馆原生楼层气泡中。
- 当归卡、assistant 回复、下一轮当归卡，都应该是这个自美化页面里的内容单元。

因此，后续接手者不要把“`.TestCard` 在宿主 document 里”误判为已经完成真同层。它只是去掉了 iframe UI 容器，不等于达到目标真同层页面。

## 一句话结论

v12 从 v10/v11 的“真实酒馆楼层桥接 + 本地伪同层呈现”改成了最小解耦链路：

```text
testcard Vue UI
  -> IndexedDB/localStorage 保存同层消息
  -> AutoCardUpdaterAPI.planUserInput() 规划用户输入
  -> generateRaw/generate 静默生成 AI 正文
  -> AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages }) 用内存消息填表
```

主发送链路不再调用：

```text
createChatMessages()
triggerSlash('/trigger')
sendThroughTavernBridge()
```

2026-06-30 后续修正：旧桥函数已从运行代码和 debug 对象移除，不再保留 `legacyBridge` 回退入口。旧 `_acu_same_layer` 楼层只允许被隐藏/清理，不允许恢复成 UI 消息或再次参与发送。

## v12.1 宿主 DOM 挂载实验，不是最终真同层

之前的 v12 仍由 testcard 前端 iframe 直接承载 Vue UI，属于“楼层 iframe 内的同层 UI”，不是宿主消息 DOM 的真正同层卡。

当前改为：

```text
酒馆助手 iframe 加载 testcard index.html
  -> src/testcard/index.ts 定位当前 .mes[mesid]
  -> 在宿主消息 .mes_text 内创建 .TestCardSameLayerHost
  -> 把 Vue App 挂载到宿主 document 的 .TestCardSameLayerHost
  -> 把 iframe 内联 style 复制到宿主 document.head
  -> 将加载器 iframe 缩成 1px/透明/不可交互
```

验证点：

```js
document.querySelector('.TestCard')?.ownerDocument === document
document.querySelector('.TestCard')?.closest('.mes')?.getAttribute('mesid')
document.querySelector('iframe[id^="TH-message"]')?.contentDocument?.querySelector('.TestCard') === null
```

因此 `.TestCard`、当归 `<details>`、输入框和 shujuku 面板现在与选项面板处在同一个宿主 DOM 文档中；iframe 只作为启动器，不再作为 UI 容器。

但用户已经确认：这仍然只是伪同层。原因是它仍在酒馆消息楼层里追加了一套 testcard 面板，一问一答没有被“卡面自己的完整记录页面”包裹。

后续方向不是继续证明 DOM 是否在 iframe 外，而是重做 UI 信息架构：

```text
当前结构：
  酒馆楼层 -> TestCard 面板 -> messages 列表 -> user DangGui / assistant 气泡

目标结构：
  酒馆楼层 -> 自美化记录页面 Shell
    -> 页面顶部状态区
    -> 模式标签/记录类型标签
    -> 页码/记录索引/前后页
    -> 当前记录正文区
    -> 当归/参阅/旁支/拾遗等可展开交互
    -> 用户输入与 assistant 回复作为页面内部记录片段
```

## 这次要解决的症状

1. 当归渲染看不全。
2. 旧桥楼层刷新后泄露。
3. 旁支无法点开。
4. 刷新后同层 UI 消息变 0，但 shujuku 表里仍有数据。
5. 用户补充：`参阅` 打不开。
6. 用户补充：当前一问一答仍是伪同层，不是被自美化页面包裹的真同层。

v12 的处理方式不是继续补 DOM 隐藏，而是切断“生成真实桥楼层再抽回 UI”的根因。

## 当前未解决问题

### 1. `参阅` 打不开

截图中当归卡有这一行：

```text
忆　流转　参阅 ...
```

当前实现里这一行只是静态 `<div class="DangGui__row">`，右侧有三角符号，但没有 `<details>`、按钮事件、状态切换，也没有把 `recall` 内容渲染成可展开区域。

现状：

```vue
<div class="DangGui__row">
  <span><b>忆</b>　流转　参阅 {{ getRecallLabel(message) }}</span>
  <span class="DangGui__play">▶</span>
</div>
```

因此“参阅打不开”是代码层面的事实，不是 CSS 或 iframe 问题。

后续修复建议：

- 将参阅行也改成 `<details>`，类似当前旁支/拾遗。
- 新增 `getRecallLines(message)`，从 `<recall>...</recall>` 中提取条目。
- 参阅展开区应显示 recall 明细，而不是只显示数量。
- 如果目标美化页面里有专门的“对话记录/原纸/护眼/夜读”面板，则参阅不应只是当归卡内部 details，而应接入页面级交互。

### 2. 一问一答仍是伪同层

当前视觉结构仍然是：

```text
assistant 欢迎气泡
user 当归卡
assistant 普通气泡
user 当归卡
assistant 普通气泡
...
```

这与用户截图中的目标不一致。目标不是“在酒馆楼层里渲染一串卡片”，而是“整个同层记录被卡面自己的页面包裹”。也就是说，一问一答应该是页面内部的数据与视图，而不是 `.TestCard__messages` 里一条条气泡。

当前代码对应：

```vue
<section class="TestCard__messages">
  <article v-for="message in messages" class="TestCard__message">
    user -> DangGui
    assistant -> header + p
  </article>
</section>
```

这个模型适合调通数据链路，但不适合最终真同层页面。

后续应考虑把 `messages` 改造成页面内部的 records/pages：

```ts
type SameLayerRecord = {
  id: string;
  exchangeId?: string;
  pageNo: number;
  kind: 'dialogue' | 'note' | 'danggui' | 'assistant';
  userText?: string;
  assistantText?: string;
  recall?: string[];
  supplement?: string[];
  createdAt: number;
};
```

并由一个页面 Shell 统一展示，而不是一条 message 一个外层气泡。

### 3. 当前宿主 DOM 挂载不是最终答案

`index.ts` 当前做了：

```text
定位 iframe 所在 .mes
创建 .TestCardSameLayerHost
把 Vue app mount 到 .TestCardSameLayerHost
隐藏 iframe
复制 style 到宿主 head
```

这解决的是“UI 不在 iframe 里”的问题，但没有解决“UI 形态是真同层页面”的问题。

继续沿这个方向能减少 iframe 裁切和事件隔离，但不能自动得到目标页面。真正的工作在 `App.vue` 的组件结构和状态模型。

### 4. 刷新/清理后的显示状态仍需谨慎

当前清理按钮会清 localStorage、删除当前 key 的 IndexedDB、清空消息再恢复欢迎文案。它适合调试，但如果最终页面需要保留历史记录/页码/落笔状态，不能简单沿用“清空 messages”。

后续要区分：

- 清理旧桥楼层。
- 清理当前 UI 缓存。
- 清理 shujuku 表数据。
- 清理目标页面内部记录。

这四件事不能继续混在同一个按钮里。

## 当前实现细节：哪些代码在做什么

### `src/testcard/index.ts`

职责：启动器。

关键函数：

- `getCurrentMessageId()`：优先读 iframe 内/宿主的 `getCurrentMessageId()`，失败则从 `window.frameElement.closest('.mes').getAttribute('mesid')` 推断。
- `findMessageElement()`：根据 message id 找宿主 `.mes[mesid]`。
- `createHost()`：在宿主 `.mes_text` 内创建 `.TestCardSameLayerHost`。
- `teleportInlineStyles()`：复制 iframe 内联 `<style>` 到宿主 `document.head`，并先删除旧的 `style[data-testcard-true-same-layer-style]` 防止热重载重复堆叠。
- `hideLoaderIframe()`：把酒馆助手创建的 message iframe 缩到 1px、透明、不可交互。
- `mount()`：把 Vue `App` 挂到宿主 host。

注意：

- 这仍依赖酒馆助手先创建 iframe，所以 iframe 不是不存在，而是变成加载器。
- 如果 `frameElement.closest('.mes')` 找不到，会抛错，不会回退到 iframe 内渲染。
- 样式复制是全局 `<style>` 复制，未来如果页面样式扩大，要小心污染宿主页面。

### `src/testcard/App.vue`

职责：当前 UI、IndexedDB/localStorage、静默生成、shujuku 填表。

关键状态：

```ts
messages: Ref<UiMessage[]>
draft: Ref<string>
realWriteCount: Ref<number>
lastPersistError: Ref<string>
apiBusy/sendBusy
```

关键存储：

```text
IndexedDB:
  db    testcard-same-layer-v1
  store runs
  key   testcard:<currentChatKey>:<currentMessageId>

localStorage:
  __testcard_messages:<sameLayerStoreKey>
  __testcard_messages
```

关键函数：

- `persistSameLayerState()`：写 IndexedDB/localStorage，并给当前宿主楼层写 `_acu_true_same_layer` 薄索引。
- `restoreSameLayerState()`：优先从 IndexedDB 恢复，再 fallback localStorage。
- `planUserInputForSameLayer()`：调用 `AutoCardUpdaterAPI.planUserInput()`，失败回退原始输入。
- `generateSameLayerReply()`：优先 `generateRaw({ should_silence: true })`，否则 `generate({ should_silence: true })`。
- `toShujukuSameLayerMessages()`：把当前内存 UI 消息转成 shujuku 可吃的 `sameLayerMessages`。
- `runSameLayerShujukuUpdate()`：调用 `AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages })`。
- `cleanupSameLayerFloors()`：清理旧桥楼层和当前缓存。

已移除：

- `sendThroughTavernBridge()`
- `createChatMessages + triggerSlash('/trigger')` 主链路
- `legacyBridge` debug 对象
- 从旧真实桥楼层恢复 UI 的路径

### 当前 DOM/样式模型

当前 `.TestCard` 已挂到宿主文档：

```js
document.querySelector('.TestCard')?.ownerDocument === document
document.querySelector('.TestCard')?.closest('.mes')?.getAttribute('mesid')
```

但这只证明“不是 iframe 内 UI”，不能证明“目标真同层已完成”。

## 当前数据链路

### 1. UI 渲染

用户消息不再用 iframe `srcdoc` 预览，而是直接渲染 Vue DOM：

```text
UiMessage(role=user)
  -> <section class="DangGui">
  -> <details class="DangGui__branch">
```

影响：

- 当归高度由真实 DOM 自然撑开，不再被 iframe 固定高度裁切。
- 旁支使用浏览器原生 `<details>`，不再依赖 iframe 内外事件。
- 用户消息外层改为全宽透明容器，避免被原来的 88% 气泡宽度裁掉。

### 2. 持久化

主存储改为 IndexedDB：

```text
db:    testcard-same-layer-v1
store: runs
key:   testcard:<currentChatKey>:<currentMessageId>
```

记录结构：

```ts
type SameLayerRunRecord = {
  key: string;
  messages: StoredUiMessage[];
  realWriteCount?: number;
  updatedAt: number;
};
```

localStorage 仍作为兜底：

```text
__testcard_messages:<sameLayerStoreKey>
__testcard_messages
```

刷新恢复顺序：

```text
read IndexedDB by current store key
  -> fallback localStorage by current key
  -> fallback old __testcard_messages
  -> welcome message
```

### 3. 当前酒馆楼层 extra

v12 只给当前宿主楼层写一个很薄的索引，不把正文塞回聊天记录：

```ts
extra._acu_true_same_layer = true
extra._acu_true_same_layer_store_key = storeKey
extra._acu_true_same_layer_updated_at = Date.now()
```

目的：

- 标记当前同层界面对应哪个 IndexedDB run。
- 不再把 user/assistant 正文作为真实聊天楼层保存源。
- 避免刷新后从真实 chat 反向恢复出伪同层楼层。

## 当前发送流程

`send()` 当前流程：

```text
1. 读取 draft
2. push user UiMessage(raw input)
3. persistSameLayerState()
4. planUserInputForSameLayer(input)
5. 用 plannedUserText 更新 user.previewSource
6. persistSameLayerState()
7. generateSameLayerReply(input, plannedUserText)
8. push assistant UiMessage(reply)
9. persistSameLayerState()
10. runSameLayerShujukuUpdate(current exchange only)
```

关键点：

- `generateSameLayerReply()` 会优先调用 `generateRaw({ should_silence: true })`。
- 如果没有 `generateRaw`，回退 `generate({ should_silence: true })`。
- 函数查找同时看 `parent/window`，兼容 testcard 在 iframe 或同层环境中的 API 暴露差异。
- shujuku 填表只传本轮 exchange 的 user+assistant，不传全历史，避免重复填表。

## shujuku 输入格式

`runSameLayerShujukuUpdate()` 会构造：

```ts
{
  message_id: -(index + 1),
  is_user: true | false,
  role: 'user' | 'assistant',
  name: PLAYER_NAME | CARD_NAME,
  mes: text,
  message: text,
  extra: {
    _acu_true_same_layer: true,
    _acu_true_same_layer_store_key: storeKey,
  },
}
```

然后调用：

```ts
AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages });
AutoCardUpdaterAPI.refreshDataAndWorldbook?.();
```

这条路依赖 shujuku 现有 `normalizeSameLayerMessages_ACU()`，不需要改 shujuku。

## 已解决的问题

### 1. 当归看不全

原因：旧实现是 iframe 预览，高度和滚动由外层猜测。  
v12：改为真实 Vue DOM，自然高度展开。

### 2. 旁支无法点开

原因：旧实现旁支在 iframe 里，交互容易被预览容器和高度处理吞掉。  
v12：使用原生 `<details>`，点击 `summary` 展开。

注意：这里只说“旁支/拾遗”这一行。用户新指出的“参阅”不是同一个交互；当前 `参阅` 行仍是静态 div，未解决。

### 3. 楼层泄露

原因：v11 主链路仍创建真实 user/assistant 桥楼层。  
v12：主链路不再创建聊天楼层，所以没有新桥楼层可泄露。

### 4. 刷新后 UI 变 0

原因：旧恢复依赖真实桥楼层或单一 localStorage key，隔离不稳定。  
v12：按当前聊天和当前消息分桶，从 IndexedDB 恢复 UI 消息。

## 仍需注意

### 1. 旧泄露楼层不会自动消失

历史聊天里 v10/v11 已经创建过的 `_acu_same_layer` 桥楼层仍可能存在。

当前处理：

- `watchSameLayerDom()` 仍会隐藏旧 `_acu_same_layer` 楼层。
- “清理同层楼层”按钮会删除无 shujuku 数据的旧桥楼层。
- 带 `TavernDB_ACU_IsolatedData` / `TavernDB_ACU_TagData` 的旧楼层会保留并隐藏，避免误删数据库数据。

### 2. 当前同层实验不把剧情写进 SillyTavern chat

这是 v12 的刻意取舍。为了先止住泄露，消息权威源改成 IndexedDB。

后续如果要让 SillyTavern 原生聊天记录也完整保存，需要重新设计“无可见楼层的记录层”，不要回到 v11 那种“真实楼层生成再隐藏”的方案。

### 3. shujuku 上下文来自 sameLayerMessages

当前手动填表只传本轮 exchange。这样避免重复处理旧消息，但也意味着 shujuku 的增量上下文主要看本轮 pair。

如果后续发现需要更多上下文，优先考虑传最近 N 轮同层消息，而不是恢复真实桥楼层。

### 4. `planUserInput()` 失败会回退原始输入

`planUserInputForSameLayer()` 当前失败策略：

```text
规划失败 -> console.warn -> 使用 raw input
```

这是最小可用策略。若需要强一致，可以改成规划失败直接阻止发送。

## Debug 入口

浏览器控制台：

```js
window.__testcard_state
window.__testcard_debug
window.render_game_to_text()
```

`__testcard_debug` 当前包含：

```ts
{
  persistSameLayerState,
  restoreSameLayerState,
  generateSameLayerReply,
  runSameLayerShujukuUpdate,
}
```

不再包含：

```text
legacyBridge
sendThroughTavernBridge
bridgeTrace
restoreFromBridgeFloors
```

如果浏览器里还能看到这些字段，说明加载的不是当前构建产物，先检查热重载/缓存。

## 验证记录

已执行：

```bash
npm run build
```

结果：通过。  
构建产物：`dist/testcard/index.html` 已更新。

额外检查：

- `send()` 内没有调用 `sendThroughTavernBridge()`。
- `App.vue` / `index.ts` / `dist/testcard/index.html` 运行代码内没有 `createChatMessages()` / `triggerSlash()` / `sendThroughTavernBridge()`。
- `SillyTavern-release` 文件未修改。

用户复核后的真实状态：

- 旧桥链路确实已从 testcard 运行代码移除。
- `.TestCard` 已从 iframe 内移到宿主 DOM。
- 但这仍不满足最终真同层视觉/交互目标。
- `参阅` 仍打不开。
- 一问一答仍是普通消息列表式伪同层，而不是被自美化页面完整包裹。

## 下一个人接手时先看这里

优先检查这几个函数：

```text
send()
persistSameLayerState()
restoreSameLayerState()
generateSameLayerReply()
runSameLayerShujukuUpdate()
toShujukuSameLayerMessages()
```

如果出现“又漏楼层”，先确认是不是旧聊天历史里的 v10/v11 桥楼层，不要先改 CSS。v12 主发送链路理论上不会创建新楼层。

如果出现“刷新后没恢复”，先查：

```text
getSameLayerStoreKey()
getCurrentChatKey()
getCurrentMessageIdForStore()
IndexedDB testcard-same-layer-v1 / runs
```

如果出现“填表不更新”，先查：

```text
AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages })
sameLayerMessages 是否包含本轮 user 和 assistant
shujuku 是否处于 isAutoUpdatingCard_ACU busy 状态
```

如果出现“用户说这不是真同层”，不要再只检查 iframe/DOM ownerDocument。应检查 UI 是否已经变成目标页面 Shell：

```text
是否有整体自美化页面包裹？
是否有日期/地点/标签/页码/前后页？
一问一答是否在页面内部作为记录项，而不是普通气泡列表？
参阅/流转/旁支/拾遗是否可展开？
对话记录 tab 是否能切换到完整记录？
```

## 不要回退到这些方案

- 不要恢复 `createChatMessages + /trigger` 作为主发送链路。
- 不要靠 `display:none` 解决新楼层泄露。
- 不要把同层正文塞进 `chat[0]` 或 `chatMetadata` 当主存储。
- 不要伪造 `window.SillyTavern_API_ACU`。
- 不要修改 `SillyTavern-release` 来适配 testcard。

v12 的核心价值就是：先把同层 UI、存储、生成、shujuku 填表从真实聊天楼层里解耦出来。
