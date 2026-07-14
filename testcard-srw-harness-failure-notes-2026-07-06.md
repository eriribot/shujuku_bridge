# Testcard SRW Harness 失败经验 2026-07-06

## 本次失败结论

这次 V1 -> V1.5 修复尝试没有真正解决“刷新后先露出真实桥楼层，然后才回到同层 UI”的问题。

已经确认的失败点有三个：

1. `App.vue` setup 期调用 `primeSameLayerHostHideBeforeMount()` 会触发 TDZ。
2. 即使入口脚本 `index.ts` 先注入隐藏 CSS，也仍可能晚于 SillyTavern 首轮真实楼层渲染。
3. 静态 harness 通过不能等价为刷新首帧验收通过，必须以真实刷新观察为准。

## 具体报错

第一次报错：

```text
Uncaught ReferenceError: Cannot access 'getSameLayerStoreKey' before initialization
```

原因：

`primeSameLayerHostHideBeforeMount()` -> `hideKnownSameLayerFloors()` -> `getSameLayerHiddenIds()` -> `findHostBridgePairs()` 会使用 `getSameLayerStoreKey()`。

当该调用放在 `getSameLayerStoreKey` 初始化之前时，浏览器执行 `<script setup>` 产物会触发 TDZ。

第二次报错：

```text
Uncaught ReferenceError: Cannot access 'isMeaningfulReply' before initialization
```

原因：

`hideKnownSameLayerFloors()` 同样会通过桥楼层配对逻辑触发 `findAssistantAfterSameLayerUser()` / `isHostAssistantBridgeCandidate()`，进而调用 `isMeaningfulReply()`。

因此，App setup 期任何依赖 `hideKnownSameLayerFloors()` 的 primer 都不能放在 generation helpers 初始化之前。

## 刷新首帧仍露楼层的根因

当前同层卡是由 Tavern Helper iframe / message script 接管宿主 DOM。

本地调试链路不是“直接打开 testcard 页面”，而是：

```text
http://127.0.0.1:8000/ SillyTavern 页面
-> 需要通过酒馆登录/授权门，当前驾驶舱常用 admin / 123456
-> 角色卡正则 / Tavern Helper 命中开局楼层
-> pnpm watch 产物经本地开发端口提供给正则替换
-> Tavern Helper 把替换结果转成 blob iframe
-> testcard index.html / index.ts 在 blob iframe 里执行
-> index.ts 把 Vue UI teleport 到宿主 mesid=0
```

因此，任何“首帧不露楼层”的方案都必须尊重这个顺序。能在 testcard 代码里控制的最早点不是 `App.vue onMounted`，也不是 `index.ts` 尾部，而是 `src/testcard/index.html` 的 `<head>` 同步 prelude。

刷新或点进角色卡时，实际顺序大概率是：

```text
SillyTavern 根据真实 chat 先渲染 .mes 楼层
-> 真实桥 user/assistant 楼层短暂显示
-> Tavern Helper / 正则替换命中当前消息
-> testcard index.ts 开始执行并接管宿主 DOM
-> 注入 host hide CSS / 给 mesid 补 data-acu-same-layer-hidden
-> Vue App mounted 后继续 MutationObserver 补扫
```

这说明入口级 `index.ts` primer 只能压缩脚本接管后的可见窗口，不能保证宿主渲染第一帧之前就隐藏。

真正要做到刷新首帧不露，隐藏防线必须更早进入宿主层，例如：

- 宿主级常驻脚本在 SillyTavern 消息渲染前注入隐藏 CSS；
- 或接入 SillyTavern/TavernHelper 渲染管线，在 `.mes` 插入前按 chat metadata 加隐藏属性；
- 或 V2 通过明确的 ChatProjection/WriteRouter 边界，让可见层不依赖后置 DOM 补丁。

本轮已把第一条落到 V1.5 的宿主预隐藏脚本，但仍不能继续用 App setup 期 primer 硬顶。

## 已保留的止血策略

当前可保留的 V1.5 止血策略：

- `src/testcard-host-prehide/index.ts` 作为宿主级预隐藏脚本：
  - 运行位置早于 testcard message iframe，用来处理“点进角色卡 / 刷新时，Tavern Helper message iframe 尚未执行前先露楼层”的窗口；
  - 只读取宿主 `SillyTavern.getContext().chat`，不写 shujuku 数据，不删除真实楼层；
  - 在宿主 `#chat` 上加 `testcard-host-prehide` / `data-testcard-host-prehide="true"`；
  - 激活条件是 testcard 相关标记：`_testcard_same_layer_host` 或 `testcard:` store key；
  - 可见 host floor 只认 `_testcard_same_layer_host === true`，不会把带 `testcard:` store key 的桥楼层误当成可见楼层；
  - 隐藏 `_acu_true_same_layer` / `_acu_same_layer` / `is_hidden` / 同层 exchange/store key 的桥楼层；
  - 记录 `window.__testcard_host_prehide_log`，用于真实刷新后确认 `visibleBridgeIds`。
- `src/testcard-host-prehide/导入到酒馆中/testcard-host-prehide-实时修改.json` 是驾驶员挂载用装备：
  - 内容为 `import 'http://localhost:5500/dist/testcard-host-prehide/index.js'`；
  - 需要驾驶员把它作为酒馆助手宿主脚本挂载；
  - 如果只更新 testcard message iframe，不挂这个宿主脚本，首帧旧问题仍可能存在。
- `src/testcard/index.html` 在 `<head>` 中先运行 SRW prelude：
  - 读取宿主 `SillyTavern.getContext().chat`；
  - 按 `_acu_true_same_layer` / `is_hidden` / `_testcard_same_layer_host` 计算桥楼层 `mesid`；
  - 在宿主 `head` 注入 `#testcard-srw-prelude-hide-style`；
  - 记录 `window.__testcard_srw_flight_log`，用于手动刷新后回读 `visibleBridgeIds` 和 `visibleAcuRoots`。
- `src/testcard/index.ts` 在 `$(mount)` 和 Vue `App` 生命周期前安装 host display adapter。
- adapter 给宿主 `#chat` 加 `testcard-layer-reality-display` / `data-testcard-layer-reality-display="true"`，并按真实 `chat` metadata 生成 `mesid` 级隐藏 CSS。
- adapter 监听宿主 `#chat` 的 `MutationObserver`，以及 `USER_MESSAGE_RENDERED`、`CHARACTER_MESSAGE_RENDERED`、`MESSAGE_UPDATED`、`CHAT_CHANGED` 等渲染生命周期事件。
- `src/testcard/index.ts` 在创建同层 host 前读取 `SillyTavern.getContext().chat`。
- 对 `_acu_true_same_layer === true` 且不是 `_testcard_same_layer_host` 的楼层按 `mesid` 补：
  - `display: none`
  - `data-acu-same-layer-hidden="true"`
  - `hidden`
  - `acu-same-layer-hidden`
- `App.vue` 只在 `onMounted` 之后运行 `primeSameLayerHostHideBeforeMount()` 和 `watchSameLayerDom()`。
- 保留 host hide CSS，不在 iframe pagehide 时移除。

`testcard-host-prehide` 是更早的第一防线，`src/testcard/index.html` head prelude 和 `src/testcard/index.ts` adapter 是 message iframe 已创建后的第二防线。
即便静态 harness 通过，也不能作为“刷新首帧不露”的验收结论；必须由驾驶员挂载宿主脚本、运行 watch、进入 8000 酒馆页后真实刷新观察。

刷新后可在宿主 console 检查：

```js
window.__testcard_host_prehide_log?.slice(-10)
window.__testcard_srw_flight_log?.slice(-10)
```

验收重点不是固定毫秒数，而是：

- 进入角色卡/刷新时，桥楼层不再肉眼露出；
- host prehide log 中 `active === true`；
- `visibleBridgeIds` 为空，或只在极短、可复现定位的阶段出现；
- `SillyTavern.getContext().chat` 中真实 bridge floors 仍存在且保留 `_acu_true_same_layer` / `is_hidden`，没有被删除。

## ACU 固定前端误隐藏

刷新 GIF 中底部一整排“仪表盘 / 掷骰 / 审核 / 变量 / 数据表”不是桥楼层，也不在 `.mes` 或 `.TestCardSameLayerHost` 内。

现场探针确认它是：

```text
.acu-wrapper.acu-dice-ui-root.acu-mode-fixed
#acu-nav-bar
```

它是 shujuku/ACU 的 fixed 全局 UI，挂在宿主页面层，用来观察掷骰、审核、变量、数据表等原生插入状态。
这不是桥楼层泄漏，也不是同层卡正文露出。

本轮曾尝试在宿主页面已有 `.TestCardSameLayerHost` 且 body 标记 `data-testcard-same-layer-active="true"` 时隐藏 `.acu-dice-ui-root.acu-mode-fixed` 和 `#acu-nav-bar`。
这是失败经验：隐藏它会挡住驾驶员检查 shujuku 插入链路，属于把“可观察仪表盘”误判成“楼层泄漏”。

V1.5 的显示层策略修正为：

- 只隐藏真实 bridge `.mes` 楼层，以及必要时隐藏 testcard host floor 内部泄出的同层辅助容器。
- 不隐藏 `.acu-dice-ui-root.acu-mode-fixed`。
- 不隐藏 `#acu-nav-bar`。
- `visibleAcuRoots` 只作为飞行日志观察字段保留，不能作为隐藏目标或失败条件。

## 明月高悬参考结论

“明月高悬”能提供的主要参考不是具体代码，而是边界位置：

- 它是宿主侧挂载脚本，直接控制 `body/#chat`。
- 它用一个可见零层承载展示，再把其他宿主 `.mes` 隐藏。
- 它监听 Tavern 渲染事件和 `#chat` 变更，持续重套显示规则。

testcard V1.5 借鉴的是这个 host-side display adapter 位置，而不是复制它的命名、CSS、DOM 结构或“全局只显示零层”的语义。
当前 testcard 仍保留 V1 的权威数据流：真实 hidden bridge floors 承载 shujuku/qrf/assistant，UI 只是镜像。

## SRW Harness 经验

本次违反了 SRW Harness 的两个点：

1. 把“静态检查绿灯”误当成“驾驶舱真实刷新验收通过”。
2. 为了追求 pre-mount，忽略了 `<script setup>` 中 const helper 的初始化顺序和 TDZ。

后续同类修复必须满足：

- 任何 App setup 期执行的函数必须是纯 DOM/纯 CSS，不得间接依赖后文初始化的 helper。
- 如果函数会走 chat 配对、store key、文本抽取、生成判断，就只能在所有 helper 初始化后或 mounted 后执行。
- 刷新楼层泄露的验收必须用真实浏览器刷新观测，记录 visible bridge floor count；不能只看源码字符串。
- 若真实刷新仍露楼层，应明确升级为宿主级预隐藏问题，不再在 App setup 期堆补丁。
