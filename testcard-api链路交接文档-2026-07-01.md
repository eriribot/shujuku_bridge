# testcard API 链路交接文档（2026-07-01）

> 结论先行：当前不是单个 UI 文案问题。截图证明有三条链路没真正打通：testcard 拿不到 shujuku 的 `AutoCardUpdaterAPI.planUserInput`；shujuku 填表链路已经被调用但 AI 输出的 DSL 不符合 parser；清理按钮清的是本地状态和表数据，不会也不应该“发起插入表格”。

## 0. 现场证据

用户截图显示：

1. 当归卡仍显示“等待规划”。
2. Console 有 `[testcard] planUserInput API 不可用，使用原始输入。`
3. Console 随后有 `[DICE] 已从数据库 API 更新中核基线 (table_fill_start)`，说明 `triggerUpdate` 或 shujuku 表更新流程确实启动过。
4. shujuku 报 `Primary JSON parse failed`，失败内容类似：
   - `insertRow(11, {"0":"索菲亚的遗愿",...,"7":""}) insertOrReplaceRow(12, 1, {...}) insertOrReplaceRow(...)`
   - `SyntaxError: Unexpected non-whitespace character after JSON at position 108`
   - `Skipping malformed or truncated command line`
   - `Table at index 14 not found or has no name. Skipping insertRow.`

这四点合起来说明：规划链路没拿到 API；填表链路进了 shujuku，但 AI 返回的 `<tableEdit>` DSL 被 parser 当成一条畸形命令解析。

## 1. 涉及代码

### testcard

- `tavern_helper_template-main/src/testcard/index.ts`
  - `getHostWindow()` 只返回 `window.parent` 或 `window`
  - `mount()` 把 Vue app 挂到宿主 `.mes` DOM，iframe 只是加载器

- `tavern_helper_template-main/src/testcard/App.vue`
  - `getHostWindow()` 同样只看 `window.parent` 或 `window`
  - `getShujukuApi()` 当前只查 `host.AutoCardUpdaterAPI ?? window.AutoCardUpdaterAPI`
  - `planUserInputForSameLayer()` 依赖 `api.planUserInput`
  - `generateSameLayerReply()` 现在主路径走 `generate({ user_input })`，再删除临时楼层
  - `runSameLayerShujukuUpdate()` 调 `api.triggerUpdate({ sameLayerMessages })`
  - `cleanupSameLayerFloors()` 调 `clearShujukuSameLayerData()`，但它不是插入流程

### shujuku

- `shujuku-main/shujuku-main/src/presentation/bootstrap/api-registry.ts`
  - `AutoCardUpdaterAPI` 挂载在 `(topLevelWindow_ACU as any).AutoCardUpdaterAPI`

- `shujuku-main/shujuku-main/src/shared/runtime-env.ts`
  - shujuku 的 `getHostWindow()` 运行在 iframe 时返回 `window.parent`
  - 插件模式返回 `window`

- `shujuku-main/shujuku-main/src/presentation/bootstrap/api-groups/core-data-api.ts`
  - `planUserInput(userInput, options)`
  - `triggerUpdate(options)`
  - `exportTableAsJson()`
  - `importTableAsJson(jsonString, options)`

- `shujuku-main/shujuku-main/src/service/ai/prompt-builder/table-edit-parser.ts`
  - `extractTableEditInner_ACU()`
  - `parseAndApplyTableEditsToData_ACU()`
  - `parseTableEditCommandLine_ACU()`

- `shujuku-main/shujuku-main/src/service/table/update-orchestrator.ts`
  - `collectGroupFillResponse_ACU()` 准备 prompt、调用 AI、抽取 `<tableEdit>`
  - `executeCardUpdateCore_ACU()` / group fill 分支调用 parser 并提交

### SillyTavern

- 要参考实际运行目录：`SillyTavern-release/public/script.js`
- `.tmp/SillyTavern-src/` 当前工作区里只看到仓库根文件，没有 `public/script.js` 展开；不能把它当完整前端源码。

## 2. 规划链路为什么没来

### 现象

Console 明确打印：

```text
[testcard] planUserInput API 不可用，使用原始输入。
```

这条日志只会在 `App.vue` 的 `planUserInputForSameLayer()` 里发生：

```ts
const api = getShujukuApi();
if (typeof api?.planUserInput !== 'function') {
  return raw input;
}
```

### 根因

testcard 的 `getShujukuApi()` 查找范围太窄：

```ts
const host = getHostWindow();
return host.AutoCardUpdaterAPI ?? window.AutoCardUpdaterAPI;
```

但 shujuku 是挂在 `topLevelWindow_ACU.AutoCardUpdaterAPI`。如果 testcard 实际运行在“酒馆助手 iframe -> 宿主消息 DOM”的混合场景里，`window.parent` 未必就是 shujuku 挂 API 的同一个对象；也可能 API 挂在 `window.top`、`globalThis`、宿主 TavernHelper 上下文，或加载顺序晚于 testcard。

### 注意事项

- 不要再只看 UI 上“等待规划”。先用 Console 证明 API 是否存在。
- shujuku 的 `planUserInput()` 即使被调到，也不会透出 `disabled`。源码里 skipped 被统一成：

```ts
return { ok: false, skipped: true, plannedText: message, reason: 'skipped' };
```

所以 testcard 想显示“剧情规划未启用 disabled”，当前 API 拿不到这个具体原因。需要 shujuku API 改为透出原始 skipped reason，或 testcard 另查设置。

## 3. 正文生成链路当前注意事项

此前结论仍成立：

- `generateQuietPrompt()` 不适合作为主通路，因为 quiet 路径不一定触发 shujuku 依赖的 ChatCompletion hooks。
- `generateRaw()` 直发 API，不走完整 ST prompt/event 链。
- `generate({ user_input })` 才是更接近正常发送的路径，但会创建 user/assistant 楼层，所以 testcard 必须在读到 assistant 回复后删除临时楼层。

当前 App.vue 已按这个方向改，但仍需验证两点：

1. `generate()` 在当前 SillyTavern 版本是否通过 `window.generate` / `TavernHelper.generate` 暴露。
2. 删除临时楼层是否会影响 shujuku 在 `CHAT_COMPLETION_SETTINGS_READY` 或生成结束后的状态读取。

如果要继续修，应在 `generateSameLayerReply()` 里打一次边界日志：

```ts
console.info('[testcard] generate boundary', {
  beforeLength,
  afterLength: getHostChatArray().length,
  rawResultType: typeof rawResult,
  hostReplyLength: hostReply.length,
});
```

## 4. 数据库插入为什么报错

### 已确认：shujuku 表更新被调到了

截图有：

```text
[DICE] 已从数据库 API 更新中核基线 (table_fill_start)
```

这说明不是“完全没打到 shujuku”。失败发生在 shujuku 内部表编辑解析阶段。

### parser 的真实规则

`table-edit-parser.ts` 先从 `<tableEdit>` 中取 inner text，然后：

1. 按换行重组命令。
2. 如果一行里有多条命令，只用这个正则拆：

```ts
/(?:^|;\s*)((?:insertRow|deleteRow|updateRow)\s*\()/g
```

也就是说它只认识：

- `insertRow(...)`
- `updateRow(...)`
- `deleteRow(...)`

并且一行多条命令必须用 `;` 分隔，否则不会拆。

### 截图里的 AI 输出为何必炸

AI 输出类似：

```text
insertRow(11, {"0":"...",...,"7":""}) insertOrReplaceRow(12, 1, {...}) insertOrReplaceRow(...)
```

问题有两个：

1. `insertOrReplaceRow` 不是 shujuku parser 支持的命令。
2. `insertRow(...)` 后面没有换行或分号，parser 会把后面的 `insertOrReplaceRow...` 当成第一条命令 JSON 的尾巴。

于是 `jsonPart` 变成：

```text
{"0":"...","7":""}) insertOrReplaceRow(...)
```

`JSON.parse(jsonPart)` 必然报 `Unexpected non-whitespace character after JSON`。

### 表 index 14 报错

`Table at index 14 not found or has no name. Skipping insertRow.` 说明 AI 还输出了当前表结构不存在的 table index。shujuku 表索引来自 `getSortedSheetKeys_ACU(tableData)` 排序后的数组下标，不一定等于 UI 上用户以为的编号。prompt 必须给模型可用表列表，或只允许它修改目标表。

## 5. 清理按钮为什么“没发插入表格”

清理不是填表，不会触发 `insertRow`。当前设计里清理做的是：

1. 删除 `__testcard_messages*` localStorage。
2. 调 `clearShujukuSameLayerData()`：
   - `exportTableAsJson()`
   - 构造仅保留表头的空表
   - `importTableAsJson(JSON.stringify(empty), { persist: false })`
   - `deleteInjectedEntries()`
   - `refreshDataAndWorldbook()`
3. 删除/隐藏旧同层桥楼层。
4. 清空 testcard UI 状态。

这里的 `{ persist: false }` 是 runtime-only，不会向聊天楼层写一条新的数据库持久化记录。截图里清理后仍看到角色表，可能有三种情况：

- 清理没有拿到 `AutoCardUpdaterAPI`，所以 shujuku 表根本没清。
- `refreshDataAndWorldbook()` 之后又从聊天楼层旧持久化数据合并回来了。
- UI 面板显示的是其他隔离 key / 角色卡模板 seedRows，不是当前 same-layer runtime 表。

如果需求是“清理后也把空表持久化到聊天记录”，那不能用 `{ persist: false }`，需要明确改成 persist commit，且风险是会污染用户真实数据库历史。

## 6. 建议下一步（按优先级）

### P0：先修 API 查找，不要再猜规划

在 testcard 增加一个更可靠的 window 探测函数，至少检查：

- `window`
- `window.parent`
- `window.top`
- `window.opener`
- `globalThis`
- `window.frameElement?.ownerDocument?.defaultView`

并输出一次调试日志：

```ts
console.info('[testcard] API probe', candidates.map(c => ({
  label: c.label,
  hasApi: !!c.win?.AutoCardUpdaterAPI,
  keys: Object.keys(c.win?.AutoCardUpdaterAPI || {}),
})));
```

验收：Console 不再出现 `planUserInput API 不可用`，而是出现 `planUserInput result`。

### P0：让 shujuku API 透出规划跳过原因

`core-data-api.ts` 目前把 skipped 归成 `reason: 'skipped'`。应改成保留底层 reason：

```ts
reason: (result as any).reason || 'skipped'
```

否则 testcard 永远无法区分 disabled、inflight、retrying。

### P0：修填表 prompt 或开启严格 JSON 填表

当前 parser 不支持 `insertOrReplaceRow`。最小可行方向：

- 强化填表 prompt：严禁 `insertOrReplaceRow`，只允许 `insertRow/updateRow/deleteRow`。
- 要求每条命令独占一行，或用 `;` 分隔。
- 对 table index 做硬约束：只能使用 prompt 中列出的 table index。

更稳的方向：

- 打开 `strictJsonTableFillEnabled`，让 AI 输出合法 JSON，再由 `strict-json-table-fill.ts` 转为标准 `insertRow(...)`。这样能减少 DSL 格式漂移。

### P1：清理语义二选一

必须先定清理按钮语义：

- 只清本地/运行时：保留 `{ persist: false }`，文案改成“清理本地同层状态”。
- 清真实数据库：使用持久化 commit，并明确会写入聊天记录、影响 shujuku 数据历史。

不要让一个“清理”按钮偷偷做“插入/持久化空表”。

## 7. Console 验证脚本

在宿主页面 Console 执行，不要在 testcard iframe 单独执行：

```js
(() => {
  const wins = [
    ['window', window],
    ['parent', window.parent],
    ['top', window.top],
    ['opener', window.opener],
  ];
  const frameWin = [...document.querySelectorAll('iframe')]
    .map((f, i) => [`iframe#${i}`, f.contentWindow])
    .filter(([, w]) => w);
  for (const [label, win] of [...wins, ...frameWin]) {
    try {
      const api = win?.AutoCardUpdaterAPI;
      console.log(label, !!api, api ? Object.keys(api) : []);
    } catch (e) {
      console.log(label, 'inaccessible', e);
    }
  }
})();
```

检查 testcard 自身：

```js
window.__testcard_state?.lastPersistError?.value
window.__testcard_state?.messages?.value?.map(m => ({
  role: m.role,
  text: m.text,
  planStatus: m.planStatus,
}))
```

手动验证 shujuku：

```js
await window.AutoCardUpdaterAPI?.planUserInput?.('测试输入', {
  originalUserInput: '测试输入',
  hasExistingUserMessage: false,
});

await window.AutoCardUpdaterAPI?.triggerUpdate?.({
  sameLayerMessages: [
    { role: 'user', is_user: true, name: 'user', mes: '测试输入', message: '测试输入', message_id: -1 },
    { role: 'assistant', is_user: false, name: 'assistant', mes: '测试回复', message: '测试回复', message_id: -2 },
  ],
});
```

## 8. 不要再走的路

- 不要把“等待规划”当成根因，它只是 API 不可用/返回状态未接上的表现。
- 不要用 `generateQuietPrompt` 作为正文主路径。
- 不要用 `generateRaw` 作为正文主路径，它绕过 ST/shujuku 的正常上下文。
- 不要在 testcard 里手写表格插入 DSL 绕过 shujuku，除非明确改需求为“testcard 自己写表”。
- 不要让 AI 输出 `insertOrReplaceRow`，当前 shujuku parser 不支持。
- 不要假设 `.tmp/SillyTavern-src/` 是完整 SillyTavern 前端源码；当前看到它缺少 `public/script.js`。

## 9. 当前判断

1. 规划没来：testcard 没拿到 `AutoCardUpdaterAPI.planUserInput`，第一修复点是 window/API 探测。
2. 数据库插入有问题：shujuku 被调用了，但 AI 输出不符合 `table-edit-parser.ts` 支持的 DSL。优先改 prompt/严格 JSON，而不是 testcard UI。
3. 清理按钮没“发插入表格”：清理本来不是填表。若要清真实数据库并持久化，需要重新定义清理语义和风险。

