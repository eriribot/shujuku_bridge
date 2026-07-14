# testcard 同层卡 — 交接文档

> 编写时间：2026-07-01
> 范围：`src/testcard/App.vue`（主程序）、`src/testcard/index.ts`（宿主挂载）
> 状态：**未达标 — 三个根因未修复**，见"未解决的失败点"章节

---

## 目录

1. [项目上下文](#1-项目上下文)
2. [数据通路总览](#2-数据通路总览)
3. [代码位置与函数清单](#3-代码位置与函数清单)
4. [完整数据流（按步骤）](#4-完整数据流按步骤)
5. [shujuku API 调用细节](#5-shujuku-api-调用细节)
6. [SillyTavern API 调用细节](#6-sillytavern-api-调用细节)
7. [未解决的失败点](#7-未解决的失败点) ⬅️ 重点
8. [修改历史与尝试](#8-修改历史与尝试)
9. [建议的下一步](#9-建议的下一步)

---

## 1. 项目上下文

`testcard` 是位于 `E:\bridgeapi_shujuku\tavern_helper_template-main\src\testcard\` 的 SillyTavern 第三方脚本（通过"酒馆助手"加载）。目标是做出"真同层卡"——一个不被当成酒馆楼层的、独立的、手帐风格的 UI 页面，用来读 / 写同层对话记录 + 与 shujuku 插件联动做剧情规划 + AI 续写 + 数据表更新。

### 三个相关项目

| 项目 | 位置 | 角色 |
|------|------|------|
| **SillyTavern** | `E:\bridgeapi_shujuku\SillyTavern-release\` | 宿主；提供 `generate` / `generateRaw` / `generateQuietPrompt` / `chat[]` / `getChatMessages` 等 API |
| **shujuku** (`acu-star-database-iii`) | `E:\bridgeapi_shujuku\shujuku-main\shujuku-main\` | SillyTavern 扩展；提供 `AutoCardUpdaterAPI`（planUserInput、triggerUpdate、exportTableAsJson、importTableAsJson 等） |
| **testcard** | `E:\bridgeapi_shujuku\tavern_helper_template-main\src\testcard\` | 前端 UI（手帐纸面风格）；通过前两者的 API 拼装同层卡 |

---

## 2. 数据通路总览

```
用户输入
  │
  ▼
[testcard UI] send()                          src/testcard/App.vue:959
  │
  ├── 1. push user UiMessage → messages[]     App.vue:951
  ├── 2. persistSameLayerState() → IndexedDB  App.vue:570
  │
  ├── 3. planUserInputForSameLayer(input)      App.vue:773
  │     └─▶ AutoCardUpdaterAPI.planUserInput()
  │          └─▶ runOptimizationLogicWithUI_ACU()    [shujuku]
  │               ├─ 读 statusData / plotSettings
  │               ├─ 调酒馆 generateRaw() 多个任务（标签摘取等）
  │               └─▶ 聚合成 finalMessage = plannedText
  │     ◀──  plannedText
  │
  ├── 4. generateSameLayerReply(input, plannedText)  App.vue:806
  │     │
  │     ├─ 优先 win.generateQuietPrompt({ quietPrompt: plannedText })
  │     │    └─▶ ST Generate('quiet', ...)
  │     │         ├─ 走 ST 完整 prompt 拼接链路
  │     │         ├─ 触发 shujuku CHAT_COMPLETION_SETTINGS_READY 钩子
  │     │         │   └─ 注入世界书 / 剧情规划 / 模板变量
  │     │         ├─ 调外部 AI API
  │     │         └─▶ 返回 AI 回复（不创建楼层）
  │     │
  │     ├─ fallback: win.generateRaw({ ordered_prompts })
  │     │    └─▶ 直发 AI API，绕过 ST 事件链
  │     │
  │     └─ fallback: win.generate({ user_input })
  │          └─▶ ST Generate('normal')，会创建 user+assistant 楼层
  │
  ├── 5. 接收 AI 回复，更新 assistant message
  │
  ├── 6. runSameLayerShujukuUpdate(currentExchange)  App.vue:868
  │     ├─ toShujukuSameLayerMessages() → sameLayerMessages  App.vue:846
  │     └─▶ AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages })
  │          └─▶ shujuku 写表 + 同步世界书
  │
  └── 7. recomputeRealWriteCount()  App.vue:760
```

---

## 3. 代码位置与函数清单

### `src/testcard/index.ts`（未改）

| 行 | 函数 | 作用 |
|----|------|------|
| 21-42 | `getCurrentMessageId()` | 获取当前宿主楼层 ID |
| 44-55 | `findMessageElement()` | 定位 `.mes` 元素 |
| 57-72 | `createHost()` | 在 `.mes_text` 内创建 `.TestCardSameLayerHost` |
| 74-86 | `hideLoaderIframe()` | 隐藏 iframe 加载器 |
| 88-100 | `teleportInlineStyles()` | 复制 style 到宿主 head |
| 102-109 | `unmountExisting()` | 卸载旧 Vue 实例 |
| 111-131 | `mount()` | Vue app.mount(host) |

### `src/testcard/App.vue`

#### 状态变量（Vue 3 `ref`）

| 行 | 变量 | 类型 | 作用 |
|----|------|------|------|
| 236 | `messages` | `ref<UiMessage[]>` | 同层卡消息列表 |
| 237 | `draft` | `ref<string>` | 输入框 |
| 238 | `realWriteCount` | `ref<number>` | shujuku 填表次数 |
| 239 | `lastPersistError` | `ref<string>` | 错误显示 |
| 240 | `apiBusy` | `ref<boolean>` | shujuku API 忙 |
| 241 | `sendBusy` | `ref<boolean>` | 发送/生成中 |
| 242-249 | `theme` / `fullscreen` / `currentIndex` / `streaming` | `ref` | UI 状态 |

#### 常量

| 行 | 常量 | 作用 |
|----|------|------|
| 261 | `LS_KEY` = `'__testcard_messages'` | localStorage 兜底 key |
| 262 | `IDB_NAME` / `IDB_STORE` | IndexedDB |
| 264-265 | `DEFAULT_PLAYER_NAME` / `DEFAULT_CARD_NAME` | 默认作者/角色名 |

#### 辅助函数

| 行 | 函数 | 作用 |
|----|------|------|
| 285-300 | `pushWelcomeMessage()` | 初始化欢迎消息 |
| 306-315 | `getHostWindow()` | 宿主 window |
| 317-330 | `getHostSillyTavern()` | SillyTavern 上下文 |
| 332-345 | `getHostFunction(name)` | 宿主函数引用 |
| 347-351 | `getShujukuApi()` | `window.AutoCardUpdaterAPI` |
| 353-360 | `getHostChatArray()` | ST `chat[]` |
| 362-370 | `getLastMessageIdSafe()` | 最后消息 ID |
| 372-380 | `getChatMessageById(id)` | 指定消息 |
| 382-393 | `getAllChatMessagesSafe()` | 所有消息 |
| 395-400 | `saveHostChatSafe()` | saveChat() |
| 402-404 | `isLegacySameLayerMessage()` | 旧桥楼层判断 |
| 406-420 | `removeDisplayedFloors(ids)` | 隐藏楼层 |
| 422-432 | `hideKnownSameLayerFloors()` | 隐藏所有旧桥楼层 |
| 434-453 | `watchSameLayerDom()` | MutationObserver |
| 455-462 | `serializeMessagesForStore()` | 序列化 |
| 464-475 | `normalizeStoredMessage()` | 反序列化单条 |
| 477-484 | `applyStoredMessages(stored)` | 应用恢复 |
| 486-503 | `getCurrentChatKey()` | 聊天标识 |
| 505-512 | `getCurrentMessageIdForStore()` | 消息 ID |
| 514-515 | `getSameLayerStoreKey()` / `getLocalKey()` | 存储 key |
| 517-528 | `openSameLayerDb()` | 打开 IDB |
| 530-538 | `writeSameLayerDb()` | 写 IDB |
| 540-553 | `readSameLayerDb()` | 读 IDB |
| 555-562 | `deleteSameLayerDb()` | 删 IDB |
| 564-575 | `saveToLocal()` | 写 localStorage |
| 577-588 | `restoreFromLocal()` | 读 localStorage |
| 590-608 | `persistCurrentSameLayerExtra()` | 写 ST 楼层 extra |
| 610-621 | `persistSameLayerState()` | 保存完整状态 |
| 623-634 | `restoreSameLayerState()` | 恢复状态 |

#### 当归/UI 辅助

| 行 | 函数 | 作用 |
|----|------|------|
| 662-668 | `previewText(msg)` | 预览截断 |
| 670-674 | `renderContent(msg)` | 渲染正文（剥 `<content>`） |
| 676-680 | `extractBlock(value, tag)` | 提取 XML 块 |
| 682-685 | `extractRawInputForPreview()` | 提取 `<本轮用户输入>` |
| 687-693 | `countPlannedLines(block)` | 统计规划行数 |
| 695-699 | `summarizeBlock(block, limit)` | 摘要块 |
| 701-702 | `previewSourceOf(message)` | 预览源 |
| 704-707 | `hasPlannedBlocks(message)` | 是否含 recall/supplement 块 |
| 709-710 | `dangGuiInput(message)` | 当归主文本 |
| 712-716 | `recallLabel(message)` | 残篇标签 |
| 718-722 | `supplementLabel(message)` | 拾遗标签 |
| 724-725 | `supplementLines(message)` | 拾遗行 |

#### 核心 AI 调用函数

| 行 | 函数 | 作用 | 状态 |
|----|------|------|------|
| 727-750 | `cleanGeneratedReply(value)` | 清理 `<content>` / `<message>` 标签 | OK |
| 752-768 | `textFromAny(value)` / `isMeaningfulReply(value)` | 文本提取+有效性检查 | OK |
| **773-799** | **`planUserInputForSameLayer(input)`** | **调 shujuku 剧情规划 API** | **🟡 需诊断** |
| **806-841** | **`generateSameLayerReply(userInput, plannedUserText)`** | **调 ST 生成 AI 回复** | **🟡 走错 API 通路** |
| 843-863 | `toShujukuSameLayerMessages(sourceMessages)` | 转 sameLayerMessages 格式 | OK |
| **868-880** | **`runSameLayerShujukuUpdate(sourceMessages)`** | **调 shujuku 填表 API** | OK |
| 882-893 | `hasShujukuStorage(message)` | 检查消息是否有 shujuku 数据 | OK |
| 895-905 | `getLatestCompletedExchangeMessages()` | 最新完成的 exchange | OK |
| 907-908 | `recomputeRealWriteCount()` | 重算填表数 | OK |
| 909-913 | `countShujukuWrites()` | 从 shujuku 读实际数 | OK |
| **900-955** | **`setupStreamingHooks()`** | **流式事件订阅** | **🟡 需诊断** |

#### 用户操作

| 行 | 函数 | 作用 | 状态 |
|----|------|------|------|
| **959-991** | **`send()`** | **主发送流程** | **🟡 三个问题根源** |
| 996-1007 | `runApiShujukuUpdate()` | 手动填表按钮 | OK |
| **1021-1109** | **`cleanupSameLayerFloors()`** | **清理** | **🟡 缺 #3** |

#### 生命周期

| 行 | 函数 | 作用 |
|----|------|------|
| 1114-1150 | `onMounted` 回调 | 挂载时恢复状态、注册流式 hooks、注册 shujuku callback |
| 1152-1155 | `onUnmounted` 回调 | 清理流式事件、清理 MutationObserver |

---

## 4. 完整数据流（按步骤）

### Step 1: 用户点"发送"

- 入口：`App.vue:959 send()`
- 流程：
  1. 校验输入（`if (!input || sendBusy.value || apiBusy.value) return;`）
  2. 标记 `sendBusy = true` / `streaming = true` / `draft = ''`
  3. 生成 `exchangeId` (UUID) 和 `userMessageId`
  4. push `user` 角色 UiMessage → `messages[]` (含 `text: input` 和 `previewSource: input`)
  5. `currentIndex.value = messages.length - 1`
  6. `await persistSameLayerState()` → 写 IndexedDB + localStorage + 写 ST 楼层 `extra._acu_true_same_layer`

### Step 2: 调 shujuku 剧情规划

- 入口：`App.vue:773 planUserInputForSameLayer(input)`
- 实现：
  ```js
  const result = await api.planUserInput(input, {
    originalUserInput: input,
    hasExistingUserMessage: false
  });
  ```
- shujuku 端（`presentation/bootstrap/api-groups/core-data-api.ts:58`）：
  - 调用 `runOptimizationLogicWithUI_ACU(message, options)` → `runPlotTasksRuntime_ACU`
  - 内部按 `plotSettings` 跑多个 AI 任务（标签摘取、剧情规划等）
  - 返回 `{ ok, plannedText, rawInput, reason?, skipped? }`
- **🟡 已知失败**：如果 `plotSettings.enabled === false`，shujuku 直接返回 `{ ok: false, skipped: true, reason: 'disabled' }`，plannedText 为空。
- 当前实现：
  - 把 `result.plannedText` 取出来，赋给 `userMessage.text` 和 `userMessage.previewSource`
  - 失败则 `lastPersistError` 写 reason，但代码已经 `return input`（用原始输入）

### Step 3: 生成 AI 回复

- 入口：`App.vue:806 generateSameLayerReply(userInput, plannedUserText)`
- 优先级：
  1. `win.generateQuietPrompt({ quietPrompt: plannedUserText })` — **首选**
  2. `win.generateRaw({ ordered_prompts })` — fallback
  3. `win.generate({ user_input })` — fallback
- 期望效果：
  - quiet 路径走 ST `Generate('quiet')` → 触发 shujuku 钩子 → 不创建楼层
- **🟡 已知失败**：quiet 路径走 text completion API（main_api !== 'openai'），**不触发 ChatCompletion PromptManager 和 shujuku 的 `CHAT_COMPLETION_SETTINGS_READY` 钩子**——见 `script.js:5467-5469` 和 `Generate` 内部对 `type === 'quiet'` 的分支。

### Step 4: 接收 AI 回复

- rawText → `cleanGeneratedReply()` 剥 `<content>` 标签
- 写入 `assistantMsg.text` / `assistantMsg.rawText`
- `streaming = false`

### Step 5: shujuku 填表

- 入口：`App.vue:868 runSameLayerShujukuUpdate(currentExchange)`
- 流程：
  1. `toShujukuSameLayerMessages(currentExchange)` → 转成 shujuku 格式
  2. `await api.triggerUpdate({ sameLayerMessages })` — shujuku 内部走 `proceedWithCardUpdate_ACU` → `buildBatchMergeBase_ACU` → `prepareAIInput_ACU` → `callCustomOpenAI_ACU`（**再次调 AI** 解析表更新）→ `parseAndApplyTableEditsToData_ACU` → `updateReadableLorebookEntry_ACU`
  3. `await api.refreshDataAndWorldbook?.()`
  4. `recomputeRealWriteCount()`

### Step 6: 持久化

- 写入 IndexedDB + localStorage

---

## 5. shujuku API 调用细节

通过 `window.AutoCardUpdaterAPI`（或 `host.AutoCardUpdaterAPI`）访问。

### 5.1 `planUserInput(userInput, options)`

- **位置**：`shujuku-main/shujuku-main/src/presentation/bootstrap/api-groups/core-data-api.ts:58`
- **签名**：
  ```ts
  planUserInput(userInput: any, options?: { originalUserInput?: string; hasExistingUserMessage?: boolean })
  ```
- **实际返回**：
  ```ts
  // 成功
  { ok: true, plannedText: string, rawInput: string }
  // 跳过（剧情规划未启用 / in-flight / retrying）
  { ok: false, skipped: true, plannedText: input, reason: 'disabled' | 'inflight' | 'retrying' }
  // 用户中止
  { ok: false, aborted: true, manual: bool, restoreText: string, plannedText: input, reason: 'aborted' }
  // 失败
  { ok: false, errorType: string, errorMessage: string, ... }
  ```
- **🟡 失败点 1**：当 `plotSettings.enabled === false` 时静默返回 `skipped`。testcard 应通过 `result.reason` 判断并**告知用户**。当前已加日志，但 UI 上仍是"等待规划"。

### 5.2 `triggerUpdate({ sameLayerMessages })`

- **位置**：`shujuku-main/shujuku-main/src/presentation/bootstrap/api-groups/core-data-api.ts:153`
- **作用**：在 shujuku 内部走 `proceedWithCardUpdate_ACU` 流程：构建基线 → 调 AI 解析 → 写表 → 同步世界书。
- 调用前检查 `isAutoUpdatingCard_ACU` 防止重入。

### 5.3 `exportTableAsJson()` / `importTableAsJson(json, options)` / `restoreTableAsJson(json)`

- **位置**：同文件 97-150 行
- `exportTableAsJson()` 返回 `currentJsonTableData_ACU`（当前所有表）
- `importTableAsJson(jsonString, { persist: false })` 不写入 ST 楼层，纯内存
- `importTableAsJson(jsonString, { persist: true })` 走 commit 流程，**会**写 ST 楼层
- `restoreTableAsJson(jsonString)` 等价于 `importTableAsJson(jsonString, { mode: 'restore', persist: false })`

### 5.4 `refreshDataAndWorldbook()`

- **位置**：`worldbook-ai-api.ts:43`
- 调 `refreshMergedDataAndNotifyWithUI_ACU()` — 重新读 chat 楼层，合并表数据，重新生成世界书条目。

### 5.5 `registerTableUpdateCallback(cb)` / `unregisterTableUpdateCallback(cb)`

- shujuku 内部状态变化时通知外部

---

## 6. SillyTavern API 调用细节

通过 `window.generate` / `window.generateRaw` / `window.generateQuietPrompt` 访问。

### 6.1 `win.generate({ user_input, should_silence, should_stream, generation_id })`

- 内部走 `sendTextareaMessage()` → `Generate('normal', options)`
- **会**创建 user 楼层 + assistant 楼层（`sendMessageAsUser` 在 `!dryRun` 时执行）
- **会**触发所有事件：`GENERATION_STARTED` → `GENERATION_AFTER_COMMANDS` → `GENERATE_BEFORE_COMBINE_PROMPTS` → `CHAT_COMPLETION_PROMPT_READY` → `CHAT_COMPLETION_SETTINGS_READY`（shujuku 钩子在这里）→ `GENERATION_ENDED`
- **会**读取 ST `chat[]` 历史（`getChatMessages`）作为 prompt 上下文
- **会**读取角色卡 / 世界书 / 状态

### 6.2 `win.generateRaw({ prompt | ordered_prompts, should_stream })`

- 内部走 `generateRawData()` → 直发外部 AI API
- **不**走 ST 完整流程
- **不**读 `chat[]` 历史
- **不**触发 `CHAT_COMPLETION_*_READY` 事件
- **不**走 PromptManager
- 但仍然使用当前 ST 配置的 API（main_api, model 等）

### 6.3 `win.generateQuietPrompt({ quietPrompt, quietToLoud, skipWIAN, ... })`

- 内部走 `Generate('quiet', { quiet_prompt, force_name2: true, ... })`
- **走** ST 完整流程（和 normal 类型一样）
- **不**创建 user 楼层（`type == 'quiet'` 分支跳过 `sendMessageAsUser`）
- **不**创建 assistant 楼层（`type == 'quiet'` 分支直接 `return getMessage`，跳过 `saveReply`）
- 🟡 **但**：quiet 路径走 text completion API（main_api !== 'openai'），**不触发 ChatCompletion PromptManager 和 shujuku 的 `CHAT_COMPLETION_SETTINGS_READY` 钩子**。所有 shujuku 的世界书 / 剧情注入都不会发生。

---

## 7. 未解决的失败点 ⬅️ 重点

### 失败点 1：第一次剧情规划没进行

**症状**：当归卡显示 `忆　流转　参阅 ... ▶ 等待规划`、`注　旁支　拾遗 ... ▶ 等待规划`，shujuku 剧情规划似乎没跑。

**根因**：最可能的情况是 **shujuku 的 `plotSettings.enabled` 默认是 false**。当 disabled 时，`runOptimizationLogicWithUI_ACU` 内部走 `runPlotTasksRuntime_ACU` → 第一个动作就是检查 enabled 标志：

```ts
// shujuku-main/.../service/runtime/plot-runtime/plot-task-engine.ts
if (!plotSettings.enabled) {
  return { success: false, skipped: true, reason: 'disabled' };
}
```

testcard 调 `planUserInput` 收到 `{ ok: false, skipped: true, reason: 'disabled' }`，把 `result.plannedText` 当空字符串，**回退到原始输入**。所以 shujuku 端没有任何规划任务执行——剧情规划根本没发生。

**次要根因**：当归卡的 `dangGuiInput` / `hasPlannedBlocks` 等是从 `message.previewSource` 解析 `<recall>...<recall>` / `<supplement>...<supplement>` 标签的——这些是**旧版 shujuku 协议**的输出格式，新版 shujuku 改用 `$6` 占位符，不再把内容塞回用户消息的 XML 标签里。testcard UI 永远看不到这些标签，所以**永远显示"等待规划"**——但这跟"规划有没有运行"是两回事。

**当前已加诊断**（`planUserInputForSameLayer` 第 785-789 行）：`lastPersistError.value = \`剧情规划跳过: ${reason}\`;`，刷新页面后**应该在 `reader-error` 处看到**类似 `剧情规划跳过: disabled` 的提示。

**修复方法**：
1. 用户在 shujuku 扩展的设置面板中**手动开启剧情规划**（`plotSettings.enabled = true`）
2. 或者在 testcard UI 中加一个"先开启 shujuku 剧情规划" 的引导提示
3. 当归卡的"等待规划"标签逻辑要重写——应该显示"规划未启用"或"未触发规划"或具体 reason，而不是去解析不存在的 XML 标签

---

### 失败点 2：正文 API 通路不对 / 没用用户自己选的预设

**症状**：AI 回复看起来"不通"——既不像 shujuku 处理过的（无世界书 / 无剧情上下文），又可能用了非用户选中的 API。

**根因**：当前 `generateSameLayerReply` **首选** `win.generateQuietPrompt`，但 quiet 路径实际是 text-completion 路径：

```
generateQuietPrompt
  └─ Generate('quiet', { quiet_prompt: plannedText })
       ├─ 走 text completion 拼 prompt（不是 Chat Completion）
       ├─ 不触发 ChatCompletion PromptManager
       └─ 不触发 shujuku 的 CHAT_COMPLETION_SETTINGS_READY 钩子
            └─ 也就没有 shujuku 注入世界书 / 剧情 / 模板变量
```

`CHAT_COMPLETION_SETTINGS_READY` 钩子（`shujuku service/runtime/helpers-remaining.ts:90`）是在 `Generate()` 走 ChatCompletion PromptManager 路径时**才会触发**的。quiet 路径绕开了。

也就是说：**shujuku 的世界书/剧情注入对 quiet 路径完全无效**。shujuku 的剧情规划结果（plannedText）只是被作为一段 quiet prompt 字符串发出去——AI 收到的就是 `[quiet_prompt 段 + 角色卡 description + 名字]`，**没有任何 shujuku 增强**。

**用户预设的问题**：`generateQuietPrompt` 走 ST 的 main_api（用户选的 OpenAI 兼容 / Claude / etc.），**用对了用户预设**。但 prompt 拼接方式是 ST 自己的 text completion 模板（"角色卡 + 系统提示 + 名字:"），**不是 Chat Completion 模板**——而 shujuku 的所有增强是为 Chat Completion 写的。所以**正文实际上绕过了 shujuku 的所有增强**。

**修复方法**（按 ponail 原则，**修根不修表**）：

**正确方案**：用 `win.generate({ user_input: plannedText })` 走 Chat Completion 路径，**让它创建 user+assistant 楼层**，生成结束后**立刻从 `chat[]` 末尾删掉 user+assistant 这两层**：

```js
const reply = await win.generate({ user_input: plannedText });
const chat = getHostChatArray();
const lastIndex = chat.length - 1;
// assistant 在 lastIndex，user 在 lastIndex - 1
await win.setChatMessages(
  [{ message_id: lastIndex, deleted: true }, { message_id: lastIndex - 1, deleted: true }],
  { refresh: 'none' }
);
// 或 win.deleteChatMessages([lastIndex, lastIndex - 1], { refresh: 'none' })
```

**为什么之前方案行不通**：
- `generateRaw` → 直发 API，绕开 shujuku 钩子 ✗
- `generateQuietPrompt` → text completion，不触发 shujuku ChatCompletion 钩子 ✗
- `generate` → 走 Chat Completion（触发 shujuku）但创建楼层 → **必须删除楼层**（这才是唯一可行路径）

`should_silence: true` 在 ST 端**不识别**（grep 全文件无引用）——不会减少楼层创建。

**dryRun 路径**：`Generate('quiet')` 内部实际是 dryRun 风格（不调 sendMessageAsUser，不调 saveReply），但走 text completion。这意味着**ST 根本没有为 Chat Completion + quiet 留出接口**。

---

### 失败点 3：清理时没清 shujuku 填的表格

**症状**：`cleanupSameLayerFloors` 清理后，shujuku 侧的 `currentJsonTableData_ACU`（用户填的表）仍然保留。

**当前清理范围**（`App.vue:1021-1109`）：
1. localStorage `__testcard_messages*`
2. `chatMetadata.TavernDB_ACU_SameLayerBridge`
3. 带 `_acu_same_layer` 标记的旧桥楼层
4. localStorage + IndexedDB `testcard-same-layer-v1`

**缺失清理**：
- shujuku 表数据（`currentJsonTableData_ACU`）
- shujuku 世界书注入条目（`updateReadableLorebookEntry_ACU` 创建的那些 `<可读数据表>` / `<记忆>` / `<人物>` / `<摘要>` / `<大纲>`）

**修复方法**：

1. 清表数据：shujuku 没有直接的 resetTable API，但可以：
   ```js
   const api = getShujukuApi();
   // 导出当前表结构，构造空内容，然后 import
   const current = api.exportTableAsJson();
   const empty = {};
   for (const key of Object.keys(current)) {
     empty[key] = { ...current[key], content: [[]] }; // 保留表头，清空数据
   }
   await api.importTableAsJson(JSON.stringify(empty), { persist: false });
   ```

2. 清世界书条目：调 `api.deleteInjectedEntries()` —— **shujuku 有这个 API**！`worldbook-ai-api.ts:75`：
   ```js
   deleteInjectedEntries: async function() {
     try {
       await deleteAllGeneratedEntries_ACU();
       return true;
     } catch (e) { ... }
   },
   ```

3. 通知 shujuku 刷新：调 `api.refreshDataAndWorldbook?.()`

**完整清理逻辑**应该是：
```js
// 1. 清本地状态
cleanupLocalState();

// 2. 清 shujuku 表（用 export 保留表结构，import 空内容）
const api = getShujukuApi();
if (api?.exportTableAsJson && api?.importTableAsJson) {
  const current = api.exportTableAsJson();
  const empty = Object.fromEntries(
    Object.entries(current).map(([k, v]: any) => [k, { ...v, content: [[]] }])
  );
  await api.importTableAsJson(JSON.stringify(empty), { persist: false });
}

// 3. 清 shujuku 注入的世界书条目
if (api?.deleteInjectedEntries) {
  await api.deleteInjectedEntries();
}

// 4. 清 ST 旧桥楼层（已有）
// 5. 通知 shujuku 刷新
if (api?.refreshDataAndWorldbook) {
  await api.refreshDataAndWorldbook();
}
```

---

### 失败点 4（次要）：流式事件订阅可能不工作

**症状**：流式显示的 placeholder 可能更新不到——生成时只有最终文本写入。

**根因**（`App.vue:900-955 setupStreamingHooks`）：
- 监听 `STREAM_TOKEN_RECEIVED_FULLY` 和 `GENERATION_ENDED`
- 但 `win.generate()` 用的 generationId 是 ST 内部生成的，**不是 `testcard-XXX`**
- 过滤逻辑 `if (!generationId?.startsWith('testcard-')) return;` 会**过滤掉所有 ST 自身的流式事件**
- 实际只有 `generateRaw` 路径（fallback 2）用了我们自己的 generationId `testcard-XXX`——但 fallback 2 也不走 ST 事件链

**修复方法**：
- 既然 testcard 调 `win.generate`（preferred 方案），流式事件**只能用 ST 的 generationId**
- 应该在 `MESSAGE_RECEIVED` / `MESSAGE_UPDATED` 事件中检查 `chat` 末尾是不是自己发起的 exchange（用 `userInput` 匹配内容）
- 或者干脆**不用流式**——等 ST generate 返回最终结果后一次性写入（牺牲实时性）

---

## 8. 修改历史与尝试

| 版本 | 改动 | 结果 |
|------|------|------|
| v9 | 桥接实验初始版 | 失败 |
| v10/v11 | 真实桥楼层 + 抽取 UI | 失败：楼层泄露 |
| v12 | IndexedDB + 不创建桥楼层 + planUserInput + triggerUpdate | 接近成功，但 UI 是消息列表（伪同层） |
| 2026-07-01-1 | 重写 UI 为手帐纸面风格（islandmilfcode 复刻） | 视觉成功，但**未集成**数据流 |
| 2026-07-01-2 | 加 `buildGenerationSystemPrompt` 自己拼 system prompt + `generateRaw({ordered_prompts})` | **错误**：绕开 shujuku 钩子，AI 收不到增强 |
| 2026-07-01-3 | 改用 `generateQuietPrompt` | **错误**：quiet 路径走 text completion，不触发 shujuku ChatCompletion 钩子 |
| 当前 | 上述三选一仍不正确 | **待修复** |

---

## 9. 建议的下一步

按 ponail 原则（**修根不修表**），按优先级：

### P0 — 数据通路修正

1. **修复正文 API 通路**：
   - 把 `generateSameLayerReply` 改成调 `win.generate({ user_input: plannedText })`
   - 生成结束后**从 `chat[]` 末尾删除 user+assistant 两条**（用 `setChatMessages` + `{deleted: true}` 或 `deleteChatMessages`）
   - 验证：刷新页面，看到 AI 回复有 shujuku 增强效果

2. **诊断剧情规划未执行**：
   - 浏览器控制台查看 `[testcard] planUserInput result: ...`
   - 如果是 `reason: 'disabled'`，在 shujuku 扩展面板中**手动开启剧情规划**
   - 或者在 testcard UI 中加引导：检测到 `skipped: true` 时显示 "请先在 shujuku 插件设置中开启剧情规划"

3. **修复清理时清 shujuku 表**：
   - `cleanupSameLayerFloors` 增加 `importTableAsJson` 清空 + `deleteInjectedEntries` 步骤

### P1 — 当归卡重写

- 当归卡不再去解析 `<recall>...<recall>` / `<supplement>...<supplement>` 这种旧版协议
- 改为显示：
  - "剧情规划状态"：成功 / 跳过 / 失败
  - "规划摘要"：shujuku 聚合后的 finalMessage 摘要
  - "抽取的标签"：从 plannedText 中提取关键信息

### P2 — 流式显示

- 既然 testcard 调 `win.generate` 走 ST 路径，流式事件需要用 ST 的 generationId
- 或放弃流式，改为生成中显示 spinner + 生成完一次性写入

### P3 — UI 完善

- 当归卡 UI 与 islandmilfcode 的当归卡对齐
- 主题切换（夜读 / 护眼）实际测试
- 全屏模式测试

---

## 10. 调试命令速查

浏览器控制台：

```js
// 1. 检查 shujuku API
console.log(Object.keys(window.AutoCardUpdaterAPI || {}));

// 2. 检查 shujuku 表数据
window.AutoCardUpdaterAPI.exportTableAsJson();

// 3. 检查 ST 函数
console.log(typeof window.generate, typeof window.generateRaw, typeof window.generateQuietPrompt);

// 4. 手动调用规划（看返回）
await window.AutoCardUpdaterAPI.planUserInput('测试输入', { originalUserInput: '测试输入', hasExistingUserMessage: false });

// 5. 检查当前 chat 数组
window.SillyTavern.getContext().chat.length
window.SillyTavern.getContext().chat.slice(-2)

// 6. 手动清理
await window.AutoCardUpdaterAPI.importTableAsJson('{}', { persist: false });
await window.AutoCardUpdaterAPI.deleteInjectedEntries();
await window.AutoCardUpdaterAPI.refreshDataAndWorldbook();
```

testcard debug：

```js
// 7. 强制重发
window.__testcard_debug.runSameLayerShujukuUpdate(window.__testcard_state.messages.value);
window.__testcard_debug.generateSameLayerReply('输入', '输入');
```

---

## 11. 文件结构

```
E:\bridgeapi_shujuku\tavern_helper_template-main\
├── src/testcard/
│   ├── App.vue                                  ← 主程序（手帐 UI + 数据流）
│   ├── index.ts                                 ← 宿主挂载
│   ├── index.html                               ← 入口 HTML
│   ├── store.ts                                 ← 项目级 Pinia（未使用）
│   ├── shujuku-api-bridge-notes-v9.md           ← 早期笔记
│   ├── shujuku-api-bridge-notes-v10.md
│   ├── shujuku-api-bridge-notes-v11.md
│   ├── shujuku-api-bridge-notes-v12.md          ← 最新设计笔记
│   └── testcard-手帐纸面重构方案.md              ← 2026-07-01 重构方案
└── dist/testcard/
    └── index.html                               ← 构建产物（全内联）
```

```
E:\bridgeapi_shujuku\shujuku-main\shujuku-main\
├── src/
│   ├── service/ai/
│   │   ├── api-call.ts                          ← AI 调用编排（剧情规划 / 表更新）
│   │   └── prompt-builder/                      ← 表更新 AI 调用
│   ├── service/runtime/helpers-remaining.ts     ← handleChatCompletionReady_ACU（CHAT_COMPLETION_SETTINGS_READY 钩子）
│   ├── service/runtime/plot-runtime/            ← 剧情规划任务引擎
│   ├── service/worldbook/pipeline.ts           ← 世界书同步
│   └── presentation/bootstrap/
│       ├── api-groups/core-data-api.ts         ← planUserInput / triggerUpdate / exportTableAsJson
│       └── api-groups/worldbook-ai-api.ts       ← callAI / deleteInjectedEntries / refreshDataAndWorldbook
└── ...
```

```
E:\bridgeapi_shujuku\SillyTavern-release\
├── public/script.js
│   ├── sendTextareaMessage()                    ← script.js:1705
│   ├── Generate(type, options, dryRun)          ← script.js:4231 (~1300 行)
│   ├── generateRawData()                        ← script.js:3941
│   ├── generateRaw()                            ← script.js:4063
│   ├── generateQuietPrompt()                    ← script.js:3025
│   └── sendMessageAsUser()                      ← script.js:5815
└── ...
```
