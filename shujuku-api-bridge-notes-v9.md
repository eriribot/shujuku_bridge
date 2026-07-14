# shujuku API Bridge Notes v9

时间：2026-06-29
范围：`src/testcard/App.vue`
状态：成功推进了一大步，但还没有闭环。

## 一句话结论

当前方案不是纯“真同层”，也不是纯“伪同层”。

准确说是：**真楼层桥 + 伪同层呈现**。

- 真楼层桥：发送时会在酒馆聊天里临时创建真实 user 楼层，触发 `MESSAGE_SENT`，再走酒馆原生 `/trigger await=true` 生成真实 assistant 楼层，让 shujuku/酒馆助手能 hook 到正常链路。
- 伪同层呈现：最终展示给用户的正文会复制回 testcard 本地 UI；桥接产生的真实楼层会被 DOM 移除并尝试删除。
- 填表目标：shujuku 填表走 `triggerUpdate({ sameLayerMessages })`，也就是用刚复制出来的内存楼层副本，而不是长期保留真实桥楼层。

所以现在是“借真楼层过 hook，最后伪装成同层”。不是把所有正文永久写在同一个真实酒馆楼层里。
## 当前阶段目标：先彻底打通伪同层

现在先不要把“真同层呈现”作为本轮闭环目标。真同层最终需要一个真实展示楼层承载最终 UI，但这会引入新的写回和渲染生命周期问题。当前更稳的路线是先把伪同层完整打通：

- HTML/Vue 只负责同层外观和本地消息显示。
- TS 桥接代码负责临时创建真实酒馆楼层、触发 shujuku hook、读取 AI 回复、启动填表。
- 真实桥楼层只承担“过酒馆链路”的任务，不作为最终呈现层。
- testcard 本地 UI 承担最终呈现，直到伪同层的生成、规划、填表、清理全部稳定。

这不是否定真同层，而是先把底座跑通。只有伪同层数据流稳定后，再把“本地 UI 呈现”替换成“写回真实展示楼层”，风险才可控。

## 当前伪同层完整数据流

目标数据流如下：

```text
用户输入
  ↓
testcard 本地 UI 先记录 user 消息
  ↓
createChatMessages 写入临时真实 user 桥楼层（refresh:none）
  ↓
eventSource.emit(MESSAGE_SENT) 补真实发送事件
  ↓
/trigger await=true 走酒馆原生生成
  ↓
酒馆生成临时真实 assistant 桥楼层
  ↓
waitForTavernReply 读取 assistant 正文
  ↓
cloneSameLayerMessages 复制本轮真实 user/assistant 为 sameLayerMessages
  ↓
formatRegexPreview(plannedUserText) 渲染规划预览
  ↓
AutoCardUpdaterAPI.triggerUpdate({ sameLayerMessages }) 启动 shujuku 填表
  ↓
testcard 本地 UI 写入 assistant 正文并存 localStorage
  ↓
确认 shujuku 填表完成后，再隐藏/删除临时真实桥楼层
```

当前代码已经大体按这个方向跑，但最后两步还没有完全稳定：

- 现在 `send()` 是等 `sendThroughTavernBridge()` 完整返回后才把 assistant 消息写进本地 UI，所以用户看到的是“全生成完才出现”。
- 现在 `deleteBridgeFloors()` 在 `finally` 里执行，可能早于 shujuku 填表真正完成。
- 用户已经看到 shujuku 更新开始，但疑似后续超时/消失，优先怀疑就是桥楼层生命周期和 shujuku 异步完成点没对齐。

## 当前数据归属

| 数据 | 当前应该存放的位置 | 说明 |
| --- | --- | --- |
| 用户可见聊天 | testcard 本地 `messages` + `localStorage` | 这是伪同层呈现层。 |
| 规划预览 | `regexPreviewHtml` iframe | 用桥接后的 `plannedUserText` 渲染，不再用原始输入提前渲染。 |
| shujuku 填表输入 | `sameLayerMessages` 内存副本 | 从真实桥楼层复制出来，字段要尽量贴近真实 chat。 |
| 临时 user/assistant 桥楼层 | 酒馆真实 chat | 只为触发 hook 和生成，不应长期作为用户最终可见层。 |
| DB/表格结果 | shujuku 自己的持久化位置 | 必须等这里确认完成后，才能安全清理桥楼层。 |

## 伪同层闭环的完成标准

先按下面标准验收伪同层，不要提前切真同层呈现：

1. 发送一次消息后，本地 UI 只出现一组 user/assistant，不重复、不露出第 0 层/真实桥楼层。
2. 规划面板显示的是规划后的上下文，旁支/流转不是提前渲染出来的 0。
3. `triggerUpdate({ sameLayerMessages })` 能开始，并且能确认 DB/表格最终落盘。
4. 临时真实桥楼层能被清理，但清理发生在 shujuku 填表完成之后。
5. 刷新 testcard 后，本地 UI 可从 localStorage 恢复；shujuku 表格数据不丢。
6. 如果第 3 步不稳定，先暂停真实删除，只做 DOM 隐藏，用来验证是不是删除时机导致的失败。

## 和真同层呈现的关系

真同层呈现后续仍然可做，但不应该和当前伪同层闭环混在一起。

后续真同层只需要替换最后的呈现目标：

```text
现在：assistant 正文 → testcard 本地 UI/localStorage
以后：assistant 正文 → 固定真实展示楼层的 mes/message
```

前面的桥接链路仍然有价值：真实 user 桥楼层、`MESSAGE_SENT`、`/trigger await=true`、`sameLayerMessages`、shujuku 填表这些都可以保留。也就是说，现在打通伪同层不是废路，而是真同层呈现前的必要验证底座。

## 本轮改动概要

本轮核心改动是把原来的“只拿 AI 回复字符串”改成了“先让酒馆真实生成，再复制本轮真实楼层作为同层副本，然后用副本喂给 shujuku 填表，最后清理真实桥楼层”。

这解决/改善了之前几个关键问题：

- shujuku 现在能进入规划链路。
- 规划面板不再一直是 0，截图里已经出现 `拾遗 7`、`流年 303` 这类非零规划结果。
- 表格更新流程已经能启动，截图里出现了 `第 1/1 批：第 1/3 次调用AI进行增量更新...`，可视化面板也能看到新增行的迹象。
- AI 正文能够回到同层 UI，说明正文回传不再是完全断路。

但仍然存在明显问题：

- 消息要等整轮生成完成后才一起出现，不是理想的流式/即时体验。
- 显示位置还不完全对，目前算小问题。
- 表格更新疑似没有最终落盘，或开始后超时/消失。
- 桥接真实 assistant 楼层的删除时机可能太早，可能影响 shujuku 后续异步持久化/刷新。
- 现在只是“成功进链路”，还不是“可靠完成填表”。

## 关键代码位置

### 类型返回值

`src/testcard/App.vue:59`

```ts
type BridgeResult = {
  reply: string;
  plannedUserText: string;
};
```

意义：`sendThroughTavernBridge()` 不再只返回正文字符串，而是同时返回：

- `reply`：AI 正文，给同层 UI 显示。
- `plannedUserText`：经过真实桥楼层/规划链路后的用户文本，用来渲染规划预览。

### 规划预览入口

`src/testcard/App.vue:210`

```ts
const formatRegexPreview = (rawUserText: string): string => {
  const rendered = formatRegexUserInput(rawUserText, 'display', 0);
  return rendered === rawUserText ? '' : extractHtmlFromMarkdownFence(rendered);
};
```

意义：规划面板不再拿最原始输入直接展示，而是在桥接返回后，用 `plannedUserText` 再走酒馆正则格式化。

### 标记真实桥楼层

`src/testcard/App.vue:241`

```ts
const markSameLayerFloors = async (fromId: number, exchangeId: string) => {
```

作用：给本轮真实 user/assistant 楼层写入：

```ts
extra: {
  _acu_same_layer: true,
  _acu_same_layer_exchange_id: exchangeId,
}
```

这些标记用于后续识别、隐藏、删除桥楼层。

### 克隆同层消息副本

`src/testcard/App.vue:257`

```ts
const cloneSameLayerMessages = (fromId: number, exchangeId: string): any[] => {
```

作用：读取 `fromId..lastId` 的真实酒馆消息，把 `mes/message` 统一补齐，并追加同层标记，生成 `sameLayerMessages` 内存副本。

重要点：这里兼容了 `mes` 和 `message` 字段，因为酒馆原始 chat 常用 `mes`，部分 helper API 返回 `message`。

### 启动 shujuku 同层填表

`src/testcard/App.vue:277`

```ts
const startSameLayerUpdate = (sameLayerMessages: any[]): Promise<any> => {
  if (!sameLayerMessages.length) throw new Error('同层桥没有可填表的消息副本。');
  const api = getShujukuApi();
  if (typeof api?.triggerUpdate !== 'function') throw new Error('AutoCardUpdaterAPI.triggerUpdate 不可用。');
  return Promise.resolve(api.triggerUpdate({ sameLayerMessages }));
};
```

作用：不直接跑普通 `triggerUpdate()`，而是把本轮复制出来的 `sameLayerMessages` 传给 shujuku。

当前风险：`triggerUpdate({ sameLayerMessages })` 的 Promise 是否真的等到所有异步填表/落盘完成，还没确认。用户观察到“开始了但后面超时/没有了”，这里是优先排查点。

### 隐藏/删除真实桥楼层

`src/testcard/App.vue:284`

```ts
const removeDisplayedFloors = (ids: number[]) => {
```

作用：直接从当前 iframe document 和宿主 document 里移除对应 `mesid` 的 DOM，避免桥楼层露出。

`src/testcard/App.vue:296`

```ts
const deleteBridgeFloors = async (sameLayerMessages: any[]) => {
```

作用：通过 `deleteChatMessages(ids, { refresh: 'none' })` 删除真实桥楼层，然后再移除 DOM。

当前风险：这个删除在 `sendThroughTavernBridge()` 的 `finally` 中执行，可能早于 shujuku 后续异步持久化/刷新完成。若 shujuku 后续还要回读真实 chat，删除可能导致表格更新开始后消失或超时。

### 等待酒馆真实回复

`src/testcard/App.vue:318`

```ts
const waitForTavernReply = (afterId: number, startGeneration: () => Promise<void>): Promise<string> => {
```

作用：监听 `MESSAGE_RECEIVED` 和 `GENERATION_ENDED`，再执行 `/trigger await=true`，读取真实 assistant 回复。

同时新增了一个 200ms 的 DOM 隐藏轮询：

```ts
hideTimerId = window.setInterval(() => {
  const lastId = getLastMessageIdSafe();
  if (lastId >= afterId) {
    const ids: number[] = [];
    for (let id = afterId; id <= lastId; id += 1) ids.push(id);
    removeDisplayedFloors(ids);
  }
}, 200);
```

意义：生成过程中尽量隐藏真实桥楼层，降低楼层露出概率。

### 桥接主流程

`src/testcard/App.vue:389`

```ts
const sendThroughTavernBridge = async (input: string, exchangeId: string): Promise<BridgeResult> => {
```

现在的真实流程：

1. `createChatMessages()` 后台写真实 user 楼层，`refresh: 'none'`。
2. `emitHostMessageSent(userId)` 补 `MESSAGE_SENT`，让 shujuku/酒馆助手把它当真实发送。
3. `/trigger await=true` 走酒馆原生生成。
4. `waitForTavernReply()` 读取真实 assistant 回复。
5. `cloneSameLayerMessages(beforeId + 1, exchangeId)` 复制本轮真实楼层。
6. `markSameLayerFloors()` 给真实楼层打标。
7. `removeDisplayedFloors()` 先从 DOM 里移除真实桥楼层。
8. `startSameLayerUpdate(sameLayerMessages)` 让 shujuku 使用内存副本填表。
9. `finally` 里 `deleteBridgeFloors(sameLayerMessages)` 删除真实桥楼层。
10. 返回 `{ reply, plannedUserText }` 给 testcard UI。

这是当前“真楼层桥 + 伪同层呈现”的核心。

### send() 的 UI 回写

`src/testcard/App.vue:441-444`

```ts
regexPreviewHtml.value = '';
const { reply, plannedUserText } = await sendThroughTavernBridge(input, exchangeId);
if (!reply) throw new Error('酒馆生成完成，但未读到 AI 回复楼层。');
regexPreviewHtml.value = formatRegexPreview(plannedUserText);
```

意义：规划预览改成桥接完成后再显示，所以用户看到的是“生成完才来”。这解释了当前现象：所有消息/规划结果不是边生成边出现，而是在桥接 Promise 完成后统一进入 UI。

### 手动更新 DB 按钮

`src/testcard/App.vue:461`

```ts
const runApiShujukuUpdate = async () => {
```

`src/testcard/App.vue:468`

```ts
await api.triggerUpdate();
```

注意：手动“更新DB”按钮仍走普通 `triggerUpdate()`，没有传 `sameLayerMessages`。它不是本轮桥接填表路径。

### 清理入口

`src/testcard/App.vue:481`

```ts
const cleanupSameLayerFloors = async () => {
```

作用：清 localStorage、桥 metadata、以及带 `_acu_same_layer` 标记的楼层。

## 当前用户实测现象记录

### 已成功的部分

1. 规划链路能跑起来。

之前旁支/流转一直为 0，是因为 UI 预览早于真实规划渲染。现在桥接完成后再渲染预览，截图里已经能看到 `拾遗 7`、`流年 303`，说明规划结果至少能进到预览。

2. shujuku 填表流程能启动。

截图显示：

```text
第 1/1 批：第 1/3 次调用AI进行增量更新...
```

并且可视化面板能看到新行/表格动静。这说明已经不是“完全没 hook 到”。

3. AI 正文能回到同层 UI。

之前是生成了但正文不给同层 API，最后超时。现在至少正文能被 `waitForTavernReply()` 拿到并复制进 testcard 本地 UI。

### 仍失败/未闭环的部分

1. 表格更新疑似没有最终完成。

用户观察：看到了更新开始，但后面像是一直超时，最后又没有了。当前不能宣称 DB 已稳定落盘。

2. 所有消息要等生成完才出现。

这是当前实现导致的：`send()` 必须等 `sendThroughTavernBridge()` 完整返回，才会写 `regexPreviewHtml` 和 assistant UI 消息。

3. 真实楼层清理可能太早。

`deleteBridgeFloors()` 在 `finally` 中执行。如果 shujuku 的 `triggerUpdate({ sameLayerMessages })` Promise 返回早于内部异步可视化/落盘完成，真实楼层会先被删掉，后续流程可能读不到上下文或目标楼层。

4. 位置不完全对。

真实桥楼层和本地 UI 的渲染时机/位置仍不完全自然。目前用户认为这是小问题，优先级低于表格最终更新。

## 最可疑的根因

优先怀疑：**桥楼层删除时机早于 shujuku 完整填表落盘**。

理由：

- 用户已经看到填表流程开始，说明 `sameLayerMessages` 至少能触发 shujuku。
- 但后续“超时/没有了”，更像是填表链路中途需要真实 chat 状态或异步回调仍未结束。
- 当前 `finally` 无条件删除真实桥楼层，且使用 `refresh: 'none'`，可能让 shujuku 的 UI/可视化/保存阶段状态不一致。

次级怀疑：`sameLayerMessages` 副本字段还不够完整。

需要对比真实 chat 里的 user/assistant 对象，与传给 `triggerUpdate({ sameLayerMessages })` 的对象，确认 shujuku 是否依赖某些没有复制或被覆盖的字段。

## 下一步最小排查方案

不要大改。先只做观测和一个小实验。

### 1. 给 `startSameLayerUpdate()` 加最小日志

记录：

- `sameLayerMessages.length`
- 每条的 `message_id/is_user/role/mes.length/message.length/extra`
- `triggerUpdate()` 返回值
- Promise resolve 的时间点
- 是否抛错

目的：确认 `triggerUpdate({ sameLayerMessages })` 是真的完成后才 resolve，还是只表示“任务启动”。

### 2. 暂停真实删除，只隐藏 DOM

小实验：保留 `removeDisplayedFloors()`，临时跳过 `deleteChatMessages()`，看表格是否能最终落盘。

如果保留真实楼层后表格稳定完成，就证明根因是删除太早。

如果仍失败，再查 `sameLayerMessages` 字段完整性和 shujuku 内部同层路径。

### 3. 如果确认删除太早，再改成延迟删除

更稳的最小改法：

- 生成中/生成后仍然立即 DOM 隐藏，避免用户看到桥楼层。
- 不在 `finally` 立即 `deleteChatMessages()`。
- 等 shujuku 明确完成后再删。
- 如果没有可靠完成事件，就先用 2-5 秒延迟作为临时验证，不作为最终方案。

### 4. 检查 shujuku 是否有表格完成回调

搜索/确认这些接口：

- `AutoCardUpdaterAPI.registerTableUpdateCallback`
- `refreshDataAndWorldbook`
- `triggerUpdate` 返回的 `CardUpdateResult`
- 内部是否有 `saveTargetIndex=-1` 或类似同层路径

目标：找到真正代表“表格已持久化”的完成点。

## 不要再走的方向

不要再回到纯 HTML/纯本地方案。

原因：纯 HTML 没法被 TavernHelper.generate / shujuku 的真实发送链路 hook，之前已经验证过会拒绝走未规划链路。

也不要只靠 `is_hidden: true`。

之前实测设置真实 assistant 楼层 `is_hidden: true` 不会稳定隐藏 DOM，所以当前用 DOM 移除 + 后续删除，比单纯 `is_hidden` 更接近可用。

## 编码要求

后续修改代码、写文档、跑 PowerShell 写文件都要明确 UTF-8。

推荐 PowerShell 写文件模板：

```powershell
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$OutputEncoding=[System.Text.Encoding]::UTF8
$enc=New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($path,$text,$enc)
```

代码里的中文注释不要删。当前中文注释对接手非常重要，特别是桥楼层、真实发送、同层副本这几段。

## 给下一位接手者的结论

现在不是“失败回原点”，而是已经确认了正确方向：必须通过真实酒馆楼层做桥，让 shujuku 能 hook 到规划和生成链路。

当前剩下的主要问题不是“能不能 hook”，而是“shujuku 填表完成前，桥楼层和同层副本的生命周期没有对齐”。

下一轮优先验证：`deleteBridgeFloors()` 是否太早。最小实验就是只隐藏不删除，先看 DB/表格能不能稳定完成。
## 2026-06-30 补记：RuntimeRevision 冲突修复

用户实测出现：

```text
[TableUpdateCommit] applyUnifiedGroupFillResponses:snapshot failed
RuntimeRevision 表 sheet_forum_featured_replies 已变化: base=0, current=4
[V2 Replay] 未找到 full checkpoint，拒绝从 log-only/data_replace 恢复不完整 V2 表格数据。
```

这次根因判断从“桥楼层删除太早”更新为：**同一轮生成被填表两次**。

- shujuku 本体已经在 `GENERATION_ENDED` 事件里通过 `handleNewMessageDebounced_ACU('GENERATION_ENDED')` 自动填表。
- testcard 原来又手动调用 `triggerUpdate({ sameLayerMessages })`，会和自动填表抢同一份 runtime revision。
- 因此 `src/testcard/App.vue` 已删除 `startSameLayerUpdate()`，`sendThroughTavernBridge()` 不再二次触发填表，只保留真实桥楼层、打标、DOM 隐藏，并等待 shujuku 自动链路处理。
- `sameLayerMessages` 现在只用于取规划后的用户文本、定位/隐藏桥楼层，不再作为 testcard 主动填表输入。
- 清理同层楼层时同步清空 `regexPreviewHtml`，避免 planned context 残留。
- planned context 面板已改为右上固定浮层；只有生成出规划预览时才显示。

验证状态：源码 TS 转译通过；`pnpm watch` 首次编译成功，`dist/testcard/index.html` 已更新到新代码。127 页面测试聊天 iframe 已确认：包含“跳过 triggerUpdate”标记，且不再包含旧 `startSameLayerUpdate`。