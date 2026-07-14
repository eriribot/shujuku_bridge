# testcard 真同层卡 — 手帐纸面重构方案

> 编写时间：2026-07-01  
> 范围：`src/testcard/App.vue`、`src/testcard/index.ts`、`dist/testcard/index.html`  
> 约束：不修改 `SillyTavern-release`、不修改 `shujuku-main`。

---

## 目录

1. [背景与问题分析](#1-背景与问题分析)
2. [重设计划](#2-重设计划)
3. [数据流图](#3-数据流图)
4. [代码结构与函数清单](#4-代码结构与函数清单)
5. [修改对照](#5-修改对照)
6. [交接清单](#6-交接清单)
7. [后续待做](#7-后续待做)
8. [2026-07-01 本轮实装记录与注意事项](#8-2026-07-01-本轮实装记录与注意事项)

---

## 1. 背景与问题分析

### 1.1 三个项目的角色

| 项目 | 路径 | 角色 |
|------|------|------|
| **shujuku** (`acu-star-database-iii`) | `shujuku-main/shujuku-main/` | SillyTavern 扩展，管理数据表/世界书同步/模板变量 |
| **islandmilfcode** | `web/tavern_helper_template-main/src/islandmilfcode/` | 完整自美化前端壳（阅读器/手机/存档），直接调 `generateRaw` |
| **testcard (bridge)** | `tavern_helper_template-main/src/testcard/` | 同层卡桥接实验，连接 shujuku API 的测试台 |

### 1.2 之前失败的根因

**v10/v11**：创建真实酒馆桥楼层 → 楼层泄露  
**v12**：切断桥楼层，但 UI 仍是消息气泡列表（"伪同层"）  
**所有版本共同问题**：数据流断裂（islandmilfcode 不通知 shujuku，shujuku 不读取 islandmilfcode）

### 1.3 本次方案的核心思路

> **islandmilfcode 做壳（UI），shujuku 做核（数据），testcard 做桥（集成测试）**

1. 把 testcard 的 UI 从"气泡列表"重构成 islandmilfcode 风格的"手帐纸面"
2. 保留 testcard 已有的 shujuku API 集成代码不动
3. 新增流式显示支持
4. 保持 index.ts 的宿主 DOM 挂载逻辑不变

---

## 2. 重设计划

### 2.1 架构决策

```
方案 C — 最小改建，最大效果

islandmilfcode 的 render.ts 输出 HTML 结构：
  paper-workspace
    ├── journal-header（日期/时间/地点/班级）
    ├── paper-theme-switch（原纸/护眼/夜读）
    ├── section-tab（对话记录）
    ├── paper-reader（翻页阅读器）
    │   ├── reader-preview（前一条预览）
    │   ├── reader-card（当前卡片）
    │   └── reader-preview（后一条预览）
    ├── paper-composer-card（作曲栏）
    └── composer-actions（发送按钮）

testcard 用 Vue 3 template 复刻这个结构，
保留所有 shujuku 集成逻辑，新增流式显示。
```

### 2.2 不改的部分

| 文件 | 原因 |
|------|------|
| `src/testcard/index.ts` | iframe 宿主挂载逻辑不变 |
| `src/testcard/index.html` | 入口不变 |
| `src/testcard/store.ts` | 项目级 Pinia store，未使用 |
| shujuku API 调用（`planUserInputForSameLayer` / `runSameLayerShujukuUpdate` / `generateSameLayerReply`） | 数据链路已验证 |
| 持久化（IndexedDB + localStorage） | v12 已稳定 |
| 清理旧楼层（`cleanupSameLayerFloors`） | 历史遗留处理 |

### 2.3 改的部分

| 文件 | 改动 |
|------|------|
| `src/testcard/App.vue` | template → 手帐纸面；style → 主题 CSS；新增流式 hooks |
| `dist/testcard/index.html` | 构建产物，`npm run build` 自动更新 |

### 2.4 新增的部分

- 流式显示（`setupStreamingHooks` / `ensureStreamingMessage`）
- 纸面主题切换（原纸/护眼/夜读）
- 翻页阅读器（前页/后页/序号/预览）
- 状态栏（日期/时间/地点/班级）

---

## 3. 数据流图

### 3.1 完整消息流向

```
用户输入 → textarea
    │
    ▼
send()                                                    [App.vue:send]
    │
    ├── push user UiMessage                               [pushMessage]
    ├── persistSameLayerState()                           [IndexedDB]
    │
    ├── planUserInputForSameLayer(input)
    │     └─▶ AutoCardUpdaterAPI.planUserInput()
    │          └─▶ shujuku 返回规划文本
    │
    ├── 更新 userMessage.previewSource
    ├── persistSameLayerState()
    │
    ├── 新增 streaming placeholder assistant
    ├── generateSameLayerReply(input, plannedText)
    │     ├── buildGenerationSystemPrompt()
    │     └─▶ win.generateRaw({ ordered_prompts })
    │          └─▶ SillyTavern → AI API → 返回文本
    │
    ├── 流式事件 (STREAM_TOKEN_RECEIVED_FULLY)
    │     └─▶ 实时更新 assistant.text
    │
    ├── 生成结束 (GENERATION_ENDED)
    │     └─▶ 最终更新 assistant.text + streaming=false
    │
    ├── persistSameLayerState()
    │
    ├── runSameLayerShujukuUpdate()
    │     ├── toShujukuSameLayerMessages()
    │     └─▶ AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages })
    │          └─▶ shujuku 写表 + 同步世界书
    │
    └── recomputeRealWriteCount()
```

### 3.2 持久化架构

```
┌──────────────────────────────────────────────────┐
│              权威数据源                            │
│                                                    │
│  memory: messages.value (UiMessage[])              │
│    ↓ serialize              ↑ restore              │
│  ┌────────────────────────────────┐               │
│  │  IndexedDB                     │               │
│  │  db: testcard-same-layer-v1    │               │
│  │  store: runs                   │               │
│  │  key: testcard:{chatKey}:{msgId}│              │
│  └────────────────────────────────┘               │
│    ↓ fallback                   ↑                  │
│  ┌────────────────────────────────┐               │
│  │  localStorage                  │               │
│  │  __testcard_messages:{key}     │               │
│  └────────────────────────────────┘               │
│                                                    │
│  shujuku 侧 (同一消息通过 API 同步):               │
│  AutoCardUpdaterAPI.triggerUpdate()                │
│    → shujuku 表 + 世界书                           │
└──────────────────────────────────────────────────┘
```

### 3.3 事件流（流式显示）

```
酒馆后台生成
    │
    ├── STREAM_TOKEN_RECEIVED_FULLY
    │     generationId startsWith "testcard-"
    │     └─▶ update streaming assistant text in place
    │         └─▶ Vue 响应式 → 自动重渲染
    │
    └── GENERATION_ENDED
          generationId startsWith "testcard-"
          └─▶ finalize streaming: streaming=false
              └─▶ 保存 rawText
```

---

## 4. 代码结构与函数清单

### 4.1 `App.vue` — 模板（template）

```
main.paper-workspace
  ├── .washi-strip--top                和纸胶带装饰条
  ├── .washi-strip--side              和纸胶带装饰条
  ├── header.journal-header           日期/时间/地点/班级
  │   ├── .journal-date-block
  │   │   ├── .journal-weekday        星期几
  │   │   ├── .journal-date           日期 + 时间
  │   │   └── .journal-location       地点
  │   └── .journal-header__actions    全屏按钮 + 贴纸
  ├── .paper-theme-switch             原纸/护眼/夜读
  ├── .section-tab                    对话记录标签
  ├── section.paper-reader            翻页阅读器
  │   ├── .paper-reader__lane--top    上一条预览
  │   ├── article.reader-card         当前卡片
  │   │   ├── .reader-card__chrome    序号 + 前/后页按钮 + 记录中
  │   │   └── .reader-card__body      正文内容
  │   │       ├── DangGui (role=user) 当归卡片
  │   │       └── p.reader-card__text (role=assistant)
  │   └── .paper-reader__lane--bottom 下一条预览
  ├── .section-tab                    状态标签
  ├── .reader-error                   错误提示
  ├── .section-tab                    继续书写标签
  └── .paper-composer-card            作曲栏
      ├── .composer-input             textarea
      └── .composer-actions           发送/更新DB/清理按钮
```

### 4.2 `App.vue` — 状态变量

| 变量 | 类型 | 作用 |
|------|------|------|
| `messages` | `ref<UiMessage[]>` | 同层卡消息列表 |
| `draft` | `ref<string>` | 输入框内容 |
| `realWriteCount` | `ref<number>` | shujuku 填表次数 |
| `lastPersistError` | `ref<string>` | 最后一条错误信息 |
| `apiBusy` | `ref<boolean>` | shujuku API 忙碌中 |
| `sendBusy` | `ref<boolean>` | 发送/生成中 |
| `theme` | `ref<PaperTheme>` | 当前纸面主题（classic/eye-care/night） |
| `fullscreen` | `ref<boolean>` | 全屏模式 |
| `currentIndex` | `ref<number>` | 当前阅读器选中的消息索引 |
| `streaming` | `ref<boolean>` | 是否正在流式生成中 |

### 4.3 `App.vue` — 计算属性

| 计算属性 | 类型 | 作用 |
|---------|------|------|
| `readerMessages` | `ComputedRef<UiMessage[]>` | 别名 messages |
| `currentMessage` | `ComputedRef<UiMessage|null>` | 当前索引的消息 |
| `prevMessage` | `ComputedRef<UiMessage|null>` | 前一条消息 |
| `nextMessage` | `ComputedRef<UiMessage|null>` | 后一条消息 |
| `canFlipPrev` | `ComputedRef<boolean>` | 能否翻到前页 |
| `canFlipNext` | `ComputedRef<boolean>` | 能否翻到后页 |
| `weekday` | `ComputedRef<string>` | 当前星期 |
| `dateStr` / `timeStr` | `ComputedRef<string>` | 当前日期时间 |
| `locationText` / `playerClass` | `ComputedRef<string>` | 静态占位值 |

### 4.4 函数清单（按功能分组）

#### 导航 / UI

| 函数 | 作用 |
|------|------|
| `focusMessage(index)` | 跳转到指定索引的消息 |
| `toggleFullscreen()` | 切换全屏模式 |
| `previewText(msg)` | 生成预览文本（截断 60 字） |
| `renderContent(msg)` | 渲染正文（剥除 `<content>` 标签） |

#### 当归卡片辅助

| 函数 | 作用 |
|------|------|
| `extractBlock(value, tag)` | 提取 `<tag>...</tag>` 内容 |
| `extractRawInputForPreview(value)` | 提取 `<本轮用户输入>` |
| `countPlannedLines(block)` | 统计规划行数 |
| `summarizeBlock(block, limit)` | 摘要块内容 |
| `previewSourceOf(message)` | 获取预览源文本 |
| `hasPlannedBlocks(message)` | 是否包含 recall/supplement 块 |
| `dangGuiInput(message)` | 当归主文本 |
| `recallLabel(message)` | 残篇标签 |
| `supplementLabel(message)` | 拾遗标签 |
| `supplementLines(message)` | 拾遗行列表 |

#### 宿主 API 访问

| 函数 | 作用 |
|------|------|
| `getHostWindow()` | 获取宿主 window |
| `getHostSillyTavern()` | 获取 SillyTavern 上下文 |
| `getHostFunction(name)` | 获取宿主函数引用 |
| `getShujukuApi()` | 获取 `AutoCardUpdaterAPI` |
| `getHostChatArray()` | 获取 ST chat 数组 |
| `getLastMessageIdSafe()` | 获取最后消息 ID |
| `getChatMessageById(messageId)` | 获取指定消息 |

#### 持久化

| 函数 | 作用 |
|------|------|
| `serializeMessagesForStore()` | 序列化消息列表 |
| `normalizeStoredMessage(message)` | 反序列化单条消息 |
| `applyStoredMessages(stored)` | 应用恢复的消息 |
| `getCurrentChatKey()` | 获取当前聊天标识 |
| `getCurrentMessageIdForStore()` | 获取当前消息 ID |
| `getSameLayerStoreKey()` | 合成存储 key |
| `openSameLayerDb()` | 打开 IndexedDB |
| `writeSameLayerDb(record)` | 写入 IndexedDB |
| `readSameLayerDb(key)` | 读取 IndexedDB |
| `deleteSameLayerDb(key)` | 删除 IndexedDB 记录 |
| `saveToLocal()` | 写入 localStorage |
| `restoreFromLocal()` | 从 localStorage 恢复 |
| `persistSameLayerState()` | 保存完整状态 |
| `restoreSameLayerState()` | 恢复完整状态 |
| `persistCurrentSameLayerExtra(storeKey)` | 写 ST 楼层 extra 索引 |

#### 生成

| 函数 | 作用 |
|------|------|
| `planUserInputForSameLayer(input)` | 调用 shujuku 规划输入 |
| `generateSameLayerReply(input, plannedText)` | 调用 generateRaw/generate |
| `buildGenerationSystemPrompt(input, plannedText)` | 构建系统提示词 |
| `cleanGeneratedReply(value)` | 清理 AI 返回文本 |
| `isMeaningfulReply(value)` | 检查回复是否有效 |
| `textFromAny(value)` | 从任意对象提取文本 |

#### shujuku API

| 函数 | 作用 |
|------|------|
| `toShujukuSameLayerMessages(sourceMessages)` | 消息 → shujuku 格式 |
| `runSameLayerShujukuUpdate(sourceMessages)` | 调用 triggerUpdate |
| `hasShujukuStorage(message)` | 检查消息是否有 shujuku 数据 |
| `getLatestCompletedExchangeMessages()` | 获取最新完成的 exchange 消息 |
| `recomputeRealWriteCount()` | 重算填表计数 |
| `countShujukuWrites()` | 从 shujuku API 读实际填表次数 |

#### 流式

| 函数 | 作用 |
|------|------|
| `setupStreamingHooks()` | 注册 STREAM_TOKEN_RECEIVED_FULLY / GENERATION_ENDED |
| `streamEventStops` | 事件解绑回调数组 |

#### 清理

| 函数 | 作用 |
|------|------|
| `cleanupSameLayerFloors()` | 清理旧桥楼层 + 本地缓存 |
| `isLegacySameLayerMessage(message)` | 判断是否为旧桥楼层 |
| `removeDisplayedFloors(ids)` | 隐藏指定楼层 |
| `hideKnownSameLayerFloors()` | 隐藏所有已知旧桥楼层 |
| `watchSameLayerDom()` | MutationObserver 监听新楼层 |

#### 生命周期

| 函数 | 时机 | 作用 |
|------|------|------|
| `onMounted()` | 组件挂载 | 恢复状态、注册流式 hooks、注册 shujuku callback |
| `onUnmounted()` | 组件卸载 | 清理流式事件、清理 MutationObserver |

### 4.5 `index.ts` — 宿主挂载层（未修改）

| 函数 | 作用 |
|------|------|
| `getCurrentMessageId()` | 获取当前宿主楼层 ID |
| `findMessageElement()` | 定位宿主 `.mes` 元素 |
| `createHost()` | 在 `.mes_text` 内创建 `.TestCardSameLayerHost` |
| `hideLoaderIframe()` | 隐藏 iframe 加载器 |
| `teleportInlineStyles()` | 复制样式到宿主 head |
| `mount()` | Vue app.mount(host) |
| `unmountExisting()` | 卸载旧实例 |

---

## 5. 修改对照

### 5.1 旧 testcard App.vue vs 新 App.vue

| 维度 | 旧版 (v12) | 新版 |
|------|-----------|------|
| 外层容器 | `TestCard` (简单圆角容器) | `paper-workspace` (手帐纸面 + 点阵背景 + 装订线) |
| 消息展示 | `TestCard__messages` (纵向气泡列表) | `paper-reader` (翻页阅读器，一页一条) |
| 用户消息 | `DangGui` 当归卡片 | 同左（保留） |
| AI 消息 | 白色气泡 + header + p | `reader-card__body` + `reader-card__text` |
| 输入框 | 单行 input | textarea 多行 |
| 主题 | 无 | 原纸/护眼/夜读 三主题 |
| 翻页 | 无 | 前页/后页按钮 + 序号 + 预览卡 |
| 状态栏 | 无 | 日期/时间/地点/班级 |
| 流式 | 无 | `STREAM_TOKEN_RECEIVED_FULLY` + `GENERATION_ENDED` |
| 全屏 | 无 | 全屏按钮 |
| 装饰 | 无 | 和纸胶带 + 虚线分隔线 |
| shujuku 集成 | 全部保留 | 全部保留（一行未删） |

### 5.2 与 islandmilfcode 的对照

| 功能 | islandmilfcode | testcard (新) |
|------|---------------|---------------|
| 纸面主题 | ✅ classic/eye-care/night | ✅ 同左 |
| 翻页阅读器 | ✅ 带动画 | ✅ 无翻页动画，简化版 |
| 预览卡 | ✅ | ✅ |
| 日期头 | ✅ 读 statusData | ✅ 静态 Date.now() |
| 当归卡片 | ✅ | ✅ 保留原有 |
| 手机系统 | ✅ | ❌ 暂不加入 |
| 内存数据库 | ✅ | ❌ 暂不加入 |
| 副 API | ✅ progress/scene-presence/summary | ❌ 暂不加入 |
| save-store | ✅ | ✅ testcard 自有 IndexedDB |
| composables | ✅ | ✅ Vue 响应式 |

---

## 6. 交接清单

### 6.1 验证方法

```javascript
// 浏览器控制台验证
// 1. 检查宿主 DOM 挂载
document.querySelector('.paper-workspace')?.ownerDocument === document
document.querySelector('.paper-workspace')?.closest('.mes')?.getAttribute('mesid')

// 2. 检查 Vue App 已挂载
document.querySelector('#testcard-composer') !== null

// 3. 检查 shujuku API 可用
window.__testcard_debug.generateSameLayerReply
window.__testcard_debug.runSameLayerShujukuUpdate

// 4. 检查流式事件注册
// 在酒馆生成时查看控制台，应能看到流式实时更新

// 5. 检查持久化
window.__testcard_state.messages.value.length > 0  // 刷新后消息不丢失
```

### 6.2 构建

```bash
cd tavern_helper_template-main
npm run build
# 产物：dist/testcard/index.html（全内联，约 100KB）
```

### 6.3 已知限制

1. **静态状态数据**：日期/时间/地点/班级目前是 `new Date()` 和占位字符串，未接入 shujuku 的 `statusData`。后续可从 `AutoCardUpdaterAPI.exportTableAsJson()` 读取真实数据。
2. **无翻页动画**：islandmilfcode 的 `page-flip-forward/backward` CSS 动画未移植，但框架已预留 `data-flip` 属性。
3. **无吐槽浮动面板**：`<tucao>` 标签内容只是存储在 `rawText` 中，未单独渲染成浮动面板。
4. **无快速回复选项**：`<options>` / `>选项一：` 等未解析渲染。
5. **无编辑/回溯/重生成**：islandmilfcode 的 reader-context-menu（编辑/回溯/重生成/删除）未移植。

### 6.4 后续优先事项

**P0（数据完善）：**
- [ ] 从 shujuku API 读取真实 statusData 填充状态栏（时间/地点/事件）
- [ ] 生成结束后自动翻到最新消息（当前需手动点后页）

**P1（交互完善）：**
- [ ] 添加编辑按钮（✎）打开行内编辑
- [ ] 添加右击菜单（回溯/重生成/删除）
- [ ] 解析 `<tucao>` 并渲染为吐槽面板
- [ ] 解析 `>选项一：` 等快速回复选项

**P2（视觉完善）：**
- [ ] 移植翻页动画 CSS keyframes
- [ ] 添加 `记录中…` 动画效果

### 6.5 检查清单（上线前）

- [ ] 发送消息 → AI 回复 → 消息显示在阅读器中
- [ ] 翻页（前页/后页）正常
- [ ] 主题切换（原纸/护眼/夜读）正常
- [ ] 流式显示实时更新
- [ ] 刷新页面 → 消息从 IndexedDB 恢复
- [ ] shujuku triggerUpdate 正常调用
- [ ] 清理按钮工作正常
- [ ] 在 iframe 内正常挂载到宿主 DOM
- [ ] `.paper-workspace` 的 `ownerDocument === document`

---

## 7. 后续待做

### 7.1 与 islandmilfcode 的长期关系

```
当前状态：两个独立的同层卡实现
  - islandmilfcode: 完整但未接 shujuku
  - testcard: 接了 shujuku 但 UI 简化

理想终态：合并
  把 testcard 的 shujuku 集成逻辑移植到 islandmilfcode，
  让 islandmilfcode 在生成结束后调用 triggerUpdate。
```

### 7.2 与 bridgeapi 仓库的关系

`E:\bridgeapi_shujuku` 中的 `tavern_helper_template-main/` 是工作副本，
`E:\web\tavern_helper_template-main` 是 islandmilfcode 完整项目。

两个项目的 testcard 目录独立维护，当前的改动仅在 `E:\bridgeapi_shujuku` 中。如要将成果同步到 `E:\web` 侧的 islanmilfcode，需要手动复制 `App.vue` 和调整导入路径。

---

## 8. 2026-07-01 本轮实装记录与注意事项

> 记录时间：2026-07-01 11:00 左右  
> 范围：`src/testcard/App.vue`、`dist/testcard/index.html`  
> 重要结论：本轮主要修 UI、显示层与生成调用方向；**没有真正接入 shujuku 的剧情规划弹窗，也没有发现可直接调用的“规划正文 API”**。

### 8.1 本轮实际修改位置

| 位置 | 修改内容 | 目的 |
|------|----------|------|
| `App.vue` template / 当归卡片 | `忆 / 流转 / 参阅` 从普通 `div` 改成 `details + summary`，新增 `recallLines()` 展示 recall 摘要 | 让“忆”可展开，避免看起来像按钮但打不开 |
| `App.vue` template / assistant 卡片 | 在正文下新增 `.reader-options` 选项面板，调用 `replyOptions(currentMessage)` 渲染按钮 | 渲染 `<options>` 或 `>选项一：...` 输出 |
| `renderContent()` | 优先抽取 `<content>` / `<正文>` / `<message>`，并剥离 `<options>` 与选项行 | 正文只显示正文，不把选项混进正文 |
| `parseOptionLines()` / `replyOptions()` | 支持 `<options>` 内纯文本多行、`>选项一：` 格式、宽松 `>` 格式 | 兼容截图里的“选项面板(5)”这种五选项输出 |
| `planUserInputForSameLayer()` | 兼容 `plannedText` / `restoreText` / `text` / `message` / `content`，并打印 `[testcard] planUserInput result` | 便于确认 shujuku API 是否真的返回规划文本 |
| `generateSameLayerReply()` | 改成优先调用 `generate({ user_input })`，使用当前酒馆预设；不再自造 `systemPrompt` + `generateRaw({ ordered_prompts })` | 正文生成回到角色卡/预设自己控制 |
| `send()` | 调用 `generateSameLayerReply(plannedUserText || input)`，并把 assistant 的 `text` 与 `rawText` 分开保存 | `text` 用于展示正文，`rawText` 用于保留 options 等原始标签 |
| CSS `.paper-workspace` | CSS 变量从 scoped `:root` 移到 `.paper-workspace` 自身，主题选择器改成 `.paper-workspace.paper-theme--...` | 修复 scoped CSS 下变量不稳定的问题 |
| CSS 高度规则 | 去掉 `vh/dvh` 主体依赖，改成宽度驱动的 `clamp(...vw...)` | 避免酒馆 iframe / 同层挂载时高度异常 |
| CSS `.reader-options*` | 新增选项面板样式 | 让选项在纸张里像 islandmilfcode 一样显示 |
| 生命周期 | 把嵌在 async `onMounted()` 里的 `onUnmounted()` 清理改成顶层统一清理 | 消除 Vue 生命周期警告，避免热重载清理不稳 |

### 8.2 当前真实数据流程图

```text
用户在 testcard textarea 输入
    │
    ▼
send()
    │
    ├─ 创建 user UiMessage
    │    ├─ text = 原始输入
    │    └─ previewSource = 原始输入
    │
    ├─ persistSameLayerState()
    │    ├─ localStorage
    │    └─ IndexedDB: testcard-same-layer-v1 / runs
    │
    ├─ planUserInputForSameLayer(input)
    │    └─ AutoCardUpdaterAPI.planUserInput(input, {
    │         originalUserInput: input,
    │         hasExistingUserMessage: false
    │       })
    │
    ├─ 若 API 返回 plannedText/restoreText/其他文本字段
    │    └─ userMessage.text 与 previewSource 更新为 plannedUserText
    │
    ├─ 创建 assistant streaming placeholder
    │
    ├─ generateSameLayerReply(plannedUserText || input)
    │    └─ generate({
    │         should_silence: true,
    │         should_stream: false,
    │         generation_id: "testcard-...",
    │         user_input: plannedUserText || input
    │       })
    │       ※ 使用当前酒馆预设，不再注入 testcard 自造 system prompt
    │
    ├─ cleanGeneratedReply(rawResult)
    │    └─ assistant.text = 可见正文
    │
    ├─ assistant.rawText = 原始生成结果
    │    └─ 保留 <options>、>选项一： 等给 replyOptions() 渲染
    │
    ├─ persistSameLayerState()
    │
    ├─ runSameLayerShujukuUpdate(本轮 user + assistant)
    │    └─ AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages })
    │       └─ shujuku 填表 / 写数据 / 同步世界书
    │
    └─ recomputeRealWriteCount()
```

### 8.3 当前没有发生的流程

```text
没有发生：

testcard send()
  └─ 打开 shujuku 剧情规划弹窗
       └─ 用户在弹窗中确认/编辑规划正文
            └─ testcard 接收“规划后的正文请求”
                 └─ generate(...)
```

也就是说，现在 testcard 只调用了：

```text
AutoCardUpdaterAPI.planUserInput(...)
AutoCardUpdaterAPI.triggerUpdate(...)
```

但实际观察结果是：

- 没看到 shujuku 的剧情规划弹窗。
- 当归卡仍显示“等待规划”，说明 `recall` / `supplement` 没有从规划结果里回来，或前端没有拿到规划结果。
- 当前 shujuku 对外 API 里没有确认到一个明确的“规划正文 API”，即没有一个可以直接传入正文并返回完整 `<本轮用户输入> + <recall> + <supplement>` 的稳定接口。

### 8.4 为什么现在会“看起来没走规划”

目前 `planUserInputForSameLayer()` 调用的是：

```ts
AutoCardUpdaterAPI.planUserInput(input, {
  originalUserInput: input,
  hasExistingUserMessage: false,
});
```

这个接口在 shujuku 侧属于外部 API 包装。它可能返回：

- `{ ok: true, plannedText: "..." }`
- `{ ok: false, skipped: true, plannedText: 原文 }`
- `{ ok: false, reason: "no_plan", plannedText: 原文 }`
- `{ ok: false, reason: "exception", plannedText: 原文 }`
- `{ aborted: true, restoreText: "..." }`

如果返回的是原文，或被跳过，前端依然会继续生成正文，因此表面上像“规划没走”。

本轮已加日志：

```text
[testcard] planUserInput result:
```

后续判断是否真的走规划，应先看控制台这个对象，而不是只看当归卡 UI。

### 8.5 当前版本的限制

1. **没有接入 shujuku 剧情规划弹窗**
   - testcard 没有显式调用“打开规划弹窗”的接口。
   - `planUserInput()` 是否弹窗取决于 shujuku 内部实现和当前配置。
   - 当前实测没有弹窗。

2. **没有独立“规划正文 API”**
   - 当前可用的是 `planUserInput()`，它更像“用户输入规划/优化入口”。
   - 没有确认到一个稳定 API 可以强制执行剧情规划并返回完整规划块。

3. **当归卡只读前端已有文本**
   - `recallLabel()` / `supplementLabel()` 只解析 `previewSource` 里的 `<recall>`、`<supplement>`。
   - 如果 shujuku 没返回这些标签，当归卡只能显示 `...` / `等待规划`。

4. **正文生成已经回到当前预设**
   - testcard 不再负责构造完整 system prompt。
   - 如果预设本身不输出 `<options>`，纸面就不会出现选项。
   - 如果预设输出 `<options>`，`replyOptions()` 才会渲染。

5. **选项按钮目前只填入输入框**
   - 点击选项会执行 `draft = option`。
   - 不会自动发送，避免误触直接推进剧情。

6. **酒馆热重载可能不更新已挂载实例**
   - DevTools 实测过当前页面可能仍是旧实例。
   - `dist/testcard/index.html` 已更新，不代表当前聊天楼层一定已经重新挂载最新代码。

### 8.6 后续真正要解决的问题

P0：确认 shujuku 是否存在可外部调用的剧情规划弹窗 / 规划正文 API。

需要在 shujuku 侧查：

```text
AutoCardUpdaterAPI 是否有：
  - openPlanningUI
  - runPlanning
  - planMessage
  - optimizeUserInput
  - runOptimizationLogicWithUI
  - 或其他能强制打开剧情规划弹窗的外部方法
```

如果没有，需要在 shujuku 侧新增一个明确 API，例如：

```ts
AutoCardUpdaterAPI.planSameLayerInput(input, {
  showUi: true,
  hasExistingUserMessage: false,
})
```

建议返回结构：

```ts
{
  ok: boolean;
  rawInput: string;
  plannedText: string;
  recall: string;
  supplement: string;
  displayText: string; // 可直接给 DangGui previewSource 使用
  reason?: string;
}
```

P1：testcard 侧接入这个新 API。

```text
send()
  ├─ planSameLayerInput(input, { showUi: true })
  ├─ userMessage.previewSource = result.displayText
  ├─ generate({ user_input: result.plannedText || input })
  └─ triggerUpdate(...)
```

P2：当归卡显示从“解析字符串”升级为“结构化字段优先”。

```ts
UiMessage.extra.sameLayerPlan = {
  rawInput,
  recall,
  supplement,
}
```

这样即使 displayText 格式变化，UI 也不会坏。
