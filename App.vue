<template>
  <main class="paper-workspace" :class="[`paper-theme--${theme}`, { 'is-paper-fullscreen': fullscreen }]">
    <!-- 和纸胶带装饰条 -->
    <div class="washi-strip washi-strip--top" aria-hidden="true"></div>
    <div class="washi-strip washi-strip--side" aria-hidden="true"></div>

    <!-- 顶部状态栏 -->
    <header class="journal-header">
      <div class="journal-date-block">
        <span class="journal-weekday">{{ weekday }}</span>
        <div class="journal-date">
          {{ dateStr }}<small>{{ timeStr }}</small>
        </div>
        <div class="journal-location">{{ locationText }}</div>
      </div>
      <div class="journal-header__actions">
        <button class="paper-fullscreen-btn" :class="{ 'is-active': fullscreen }" @click="toggleFullscreen" type="button" title="全屏">
          <span class="paper-fullscreen-btn__icon">
            <span></span><span></span><span></span><span></span>
          </span>
        </button>
        <div class="journal-sticker">{{ playerClass }}</div>
      </div>
    </header>

    <!-- 纸面主题切换 -->
    <div class="paper-theme-switch" role="group" aria-label="纸张颜色">
      <button
        v-for="t in themeOptions" :key="t.id"
        class="paper-theme-switch__btn"
        :class="{ 'is-active': theme === t.id }"
        @click="theme = t.id"
        type="button"
        :title="t.title"
        :aria-pressed="theme === t.id ? 'true' : 'false'"
      >{{ t.label }}</button>
    </div>

    <!-- 对话记录标签 -->
    <div class="section-tab">
      <span class="section-tab__label">对话记录</span>
      <span class="section-tab__status">{{ messages.length > 0 ? (streaming ? '记录中…' : '已落笔') : '' }}</span>
    </div>

    <!-- 正文阅读区 -->
    <section class="paper-reader" ref="readerContainer">
      <!-- 前一条预览 -->
      <div class="paper-reader__lane paper-reader__lane--top">
        <div v-if="prevMessage" class="reader-preview reader-preview--before" @click="focusMessage(currentIndex - 1)">
          <span class="reader-preview__index">#{{ currentIndex }}</span>
          <div>
            <span class="reader-preview__speaker">{{ prevMessage.role === 'user' ? 'User' : prevMessage.speaker }}</span>
            <span class="reader-preview__text">{{ previewText(prevMessage) }}</span>
          </div>
        </div>
        <div v-else class="reader-preview reader-preview--ghost"></div>
      </div>

      <!-- 当前卡片 -->
      <article
        v-if="currentMessage"
        class="reader-card"
        :class="[`reader-card--${currentMessage.role}`]"
        :data-reader-index="currentIndex"
        :data-reader-id="currentMessage.id"
      >
        <div class="reader-card__chrome">
          <div class="reader-card__hint-group reader-card__hint-group--left">
            <span v-if="canFlipPrev" class="reader-card__hint is-active" @click="focusMessage(currentIndex - 1)">
              <span class="reader-card__hint-icon">◀</span>
              <span class="reader-card__hint-label">前页</span>
            </span>
            <span v-else class="reader-card__hint is-disabled">
              <span class="reader-card__hint-icon">◀</span>
              <span class="reader-card__hint-label">前页</span>
            </span>
          </div>
          <span class="reader-card__index">{{ String(currentIndex + 1).padStart(2, '0') }}</span>
          <span v-if="streaming" class="reader-card__streaming">记录中…</span>
          <div class="reader-card__hint-group reader-card__hint-group--right">
            <span v-if="canFlipNext" class="reader-card__hint is-active" @click="focusMessage(currentIndex + 1)">
              <span class="reader-card__hint-label">后页</span>
              <span class="reader-card__hint-icon">▶</span>
            </span>
            <span v-else class="reader-card__hint is-disabled">
              <span class="reader-card__hint-label">后页</span>
              <span class="reader-card__hint-icon">▶</span>
            </span>
          </div>
        </div>
        <div class="reader-card__body" tabindex="0">
          <template v-if="currentMessage.role === 'user'">
            <section class="DangGui">
              <header class="DangGui__head">
                <span class="DangGui__seal">录</span>
                <span class="DangGui__title">当归</span>
                <span class="DangGui__actions">[ 壁纸 ] [ 抄录 ]</span>
              </header>
              <div class="DangGui__main">{{ dangGuiInput(currentMessage) || ' ' }}</div>
              <details class="DangGui__branch">
                <summary class="DangGui__row">
                  <span><b>忆</b> 流转 参阅 {{ recallLabel(currentMessage) }}</span>
                  <span class="DangGui__play">▶</span>
                </summary>
                <div class="DangGui__detail">
                  <template v-if="recallLines(currentMessage).length">
                    <span v-for="line in recallLines(currentMessage)" :key="line">{{ line }}</span>
                  </template>
                  <span v-else class="DangGui__empty">{{ hasPlannedBlocks(currentMessage) ? '暂无残篇' : planStatusDetail(currentMessage) }}</span>
                </div>
              </details>
              <details class="DangGui__branch">
                <summary class="DangGui__row">
                  <span><b>注</b> 旁支 拾遗 {{ supplementLabel(currentMessage) }}</span>
                  <span class="DangGui__play">▶</span>
                </summary>
                <div class="DangGui__detail">
                  <template v-if="supplementLines(currentMessage).length">
                    <span v-for="line in supplementLines(currentMessage)" :key="line">{{ line }}</span>
                  </template>
                  <span v-else class="DangGui__empty">{{ hasPlannedBlocks(currentMessage) ? '暂无拾遗' : planStatusDetail(currentMessage) }}</span>
                </div>
              </details>
              <footer class="DangGui__foot">
                <span>规划 {{ planStatusLabel(currentMessage) }}</span>
                <span>拾遗 {{ supplementLabel(currentMessage) }}</span>
                <span>流年 {{ previewSourceOf(currentMessage).length }} 瞬</span>
              </footer>
            </section>
          </template>
          <template v-else>
            <p class="reader-card__text">{{ renderContent(currentMessage) }}</p>
            <aside v-if="replyOptions(currentMessage).length" class="reader-options" aria-label="快捷回复选项">
              <div class="reader-options__list">
                <button
                  v-for="(option, optionIndex) in replyOptions(currentMessage)"
                  :key="optionIndex + option"
                  class="reader-options__item"
                  type="button"
                  @click="draft = option"
                >{{ option }}</button>
              </div>
            </aside>
          </template>
        </div>
      </article>

      <!-- 空状态 -->
      <article v-else class="reader-card reader-card--system">
        <div class="reader-card__chrome">
          <div class="reader-card__hint-group reader-card__hint-group--left"><span class="reader-card__hint is-disabled"><span class="reader-card__hint-icon">◀</span><span class="reader-card__hint-label">前页</span></span></div>
          <span class="reader-card__index">00</span>
          <div class="reader-card__hint-group reader-card__hint-group--right"><span class="reader-card__hint is-disabled"><span class="reader-card__hint-label">后页</span><span class="reader-card__hint-icon">▶</span></span></div>
        </div>
        <div class="reader-card__body"><p class="reader-card__text">等待着你的故事开始。</p></div>
      </article>

      <!-- 后一条预览 -->
      <div class="paper-reader__lane paper-reader__lane--bottom">
        <div v-if="nextMessage" class="reader-preview reader-preview--after" @click="focusMessage(currentIndex + 1)">
          <span class="reader-preview__index">#{{ currentIndex + 2 }}</span>
          <div>
            <span class="reader-preview__speaker">{{ nextMessage.role === 'user' ? 'User' : nextMessage.speaker }}</span>
            <span class="reader-preview__text">{{ previewText(nextMessage) }}</span>
          </div>
        </div>
        <div v-else class="reader-preview reader-preview--ghost"></div>
      </div>
    </section>

    <!-- shujuku 状态 -->
    <div class="section-tab" style="margin-top: 16px;">
      <span class="section-tab__label" style="background: var(--washi-mint);">状态</span>
      <span class="section-tab__status">{{ messages.length }} 条消息 | 填表 {{ realWriteCount }} 次</span>
    </div>

    <!-- 错误提示 -->
    <p v-if="lastPersistError" class="reader-error">{{ lastPersistError }}</p>
    <p v-if="debugNotice" class="reader-debug">{{ debugNotice }}</p>

    <!-- 继续书写区 -->
    <div class="section-tab" style="margin-top: 16px;">
      <span class="section-tab__label" style="background: var(--washi-mint);">继续书写</span>
    </div>

    <div class="paper-composer-card">
      <label class="paper-composer-card__label" for="testcard-composer">这个故事的后续…</label>
      <textarea
        id="testcard-composer"
        class="composer-input"
        v-model="draft"
        :disabled="apiBusy"
        placeholder="在这里写下接下来的内容……"
        @keydown.enter.ctrl.prevent="send"
        @keydown.enter.meta.prevent="send"
      ></textarea>
      <div class="composer-actions">
        <button class="send-btn" @click="send" :disabled="apiBusy || !draft.trim()">
          {{ sendBusy ? '入队' : '记录' }}
        </button>
        <button class="composer-btn" @click="runApiShujukuUpdate" :disabled="sendBusy || apiBusy">
          {{ apiBusy ? '填表中…' : '更新DB' }}
        </button>
        <button class="composer-btn composer-btn--danger" @click="cleanupSameLayerFloors" :disabled="sendBusy || apiBusy">
          清理
        </button>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';

// ============================================
// types
// ============================================
type HostFunction = (...args: any[]) => any;
type PlanStatus = {
  state: 'pending' | 'success' | 'skipped' | 'error' | 'unavailable' | 'host_hook' | 'degraded';
  reason?: string;
};

type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  speaker: string;
  text: string;
  rawText?: string;
  exchangeId?: string;
  extra?: Record<string, any>;
  previewSource?: string;
  planStatus?: PlanStatus;
  streaming?: boolean;
};

type StoredUiMessage = Pick<UiMessage, 'role' | 'speaker' | 'text' | 'rawText' | 'exchangeId' | 'extra' | 'previewSource' | 'planStatus'>;
type SameLayerRunRecord = {
  key: string;
  messages: StoredUiMessage[];
  realWriteCount?: number;
  updatedAt: number;
};
type BridgeReply = {
  text: string;
  rawText: string;
  userMessageId: number;
  assistantMessageId: number;
};
type BridgeOptions = {
  onUserMessageCreated?: (userMessageId: number, hostUser: any) => void | Promise<void>;
  onPlanningReady?: (userMessageId: number, hostUser: any) => void | Promise<void>;
};
type HostBridgePair = {
  userId: number;
  assistantId: number | null;
  user: any;
  assistant: any | null;
  exchangeId: string;
  storeKey: string;
};
type TurnGateQueueItem = {
  input: string;
  queuedAt: number;
};

type PaperTheme = 'classic' | 'eye-care' | 'night';

// ============================================
// state
// ============================================
const messages = ref<UiMessage[]>([]);
const draft = ref('');
const realWriteCount = ref(0);
const lastPersistError = ref('');
const debugNotice = ref('');
const apiBusy = ref(false);
const sendBusy = ref(false);
const theme = ref<PaperTheme>('classic');
const fullscreen = ref(false);
const currentIndex = ref(0);
const streaming = ref(false);
const shujukuTableSnapshot = ref<any>(null);
let sameLayerStoreKeyCache = '';
let activeRuntimeBridge: { startIndex: number; exchangeId: string } | null = null;
const turnGateQueue: TurnGateQueueItem[] = [];
let turnGateDraining = false;

const themeOptions: Array<{ id: PaperTheme; label: string; title: string }> = [
  { id: 'classic', label: '原纸', title: '使用默认手帐纸面' },
  { id: 'eye-care', label: '护眼', title: '切换为低亮度绿调纸面' },
  { id: 'night', label: '夜读', title: '切换为深色夜读纸面' },
];

const LS_KEY = '__testcard_messages';
const IDB_NAME = 'testcard-same-layer-v1';
const IDB_STORE = 'runs';
const HOST_HIDE_STYLE_ID = 'testcard-same-layer-host-hide-style';
const RUNTIME_HIDE_STYLE_ID = 'testcard-same-layer-runtime-hide-style';
const DEFAULT_PLAYER_NAME = '\u73a9\u5bb6';
const DEFAULT_CARD_NAME = '\u540c\u5c42\u5361';
const WELCOME_TEXT = '同层卡手帐界面。发送消息后：IndexedDB 记录 → 酒馆生成（由 shujuku 插件钩子接管剧情/世界书）→ 同层展示。';
const TESTCARD_DEBUG_PREFIX = '[testcard:v13-debug]';
const ENABLE_MANUAL_SAME_LAYER_TABLE_UPDATE = false;
const ENABLE_DATABASE_SNAPSHOT_PREVIEW = false;
const BRIDGE_REPLY_TIMEOUT_MS = 120_000;
const BRIDGE_REPLY_POLL_MS = 600;

const debugLog = (step: string, data: Record<string, any> = {}) => {
  try {
    console.info(TESTCARD_DEBUG_PREFIX, step, {
      at: new Date().toISOString(),
      ...data,
    });
  } catch(_e) {}
};

const showDebugNotice = (title: string, data: Record<string, any>) => {
  const summary = JSON.stringify(data);
  debugNotice.value = `${title}: ${summary.length > 420 ? summary.slice(0, 420) + '...' : summary}`;
};

const createWelcomeMessage = (): UiMessage => ({
  id: crypto.randomUUID(),
  role: 'assistant',
  speaker: DEFAULT_CARD_NAME,
  text: WELCOME_TEXT,
  previewSource: WELCOME_TEXT,
});

const pushWelcomeMessage = () => {
  messages.value = [createWelcomeMessage()];
  currentIndex.value = 0;
  recomputeRealWriteCount();
};

// ============================================
// computed — reader layout
// ============================================
const readerMessages = computed(() => messages.value);

const currentMessage = computed(() => readerMessages.value[currentIndex.value] ?? null);
const prevMessage = computed(() => currentIndex.value > 0 ? readerMessages.value[currentIndex.value - 1] : null);
const nextMessage = computed(() => currentIndex.value < readerMessages.value.length - 1 ? readerMessages.value[currentIndex.value + 1] : null);
const canFlipPrev = computed(() => currentIndex.value > 0);
const canFlipNext = computed(() => currentIndex.value < readerMessages.value.length - 1);

const weekday = computed(() => {
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  const now = new Date();
  return `${days[now.getDay()]}曜日`;
});
const dateStr = computed(() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
});
const timeStr = computed(() => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
});
const locationText = computed(() => '丰之崎学园');
const playerClass = computed(() => '2年A班');

// ============================================
// reader navigation
// ============================================
function focusMessage(index: number) {
  currentIndex.value = Math.max(0, Math.min(index, readerMessages.value.length - 1));
}

// ============================================
// helpers
// ============================================
function previewText(msg: UiMessage): string {
  const text = msg.text || '';
  return text.length > 60 ? text.slice(0, 60) + '…' : text;
}

function renderContent(msg: UiMessage): string {
  if (!msg.rawText && !msg.text) return '';
  const raw = msg.rawText || msg.text;
  const content = extractBlock(raw, 'content') || extractBlock(raw, '正文') || extractBlock(raw, 'message');
  const cleaned = (content || raw)
    .replace(/<options\b[^>]*>[\s\S]*?<\/options>/gi, '')
    .replace(/^>选项[一二三四][：:]?.*$/gm, '')
    .replace(/<\/?content[^>]*>/gi, '')
    .replace(/<\/?正文[^>]*>/gi, '')
    .trim();
  return cleaned || msg.text;
}

const extractBlock = (value: string, tag: string): string => {
  const pattern = new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*<\\/${tag}>`);
  const match = String(value || '').match(pattern);
  return (match ? match[1] : '').trim();
};

const OPTION_LINE_PREFIXES = ['>选项一：', '>选项二：', '>选项三：', '>选项四：'] as const;

const parseOptionLines = (value: string, allowPlain = false): string[] => {
  const lines = String(value || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  const options: string[] = [];
  for (const line of lines) {
    const strictIndex = OPTION_LINE_PREFIXES.findIndex(prefix => line.startsWith(prefix));
    if (strictIndex >= 0) {
      options[strictIndex] = line.slice(OPTION_LINE_PREFIXES[strictIndex].length).trim();
      continue;
    }
    const loose = line.match(/^>(?:选项[一二三四][：:]?)?\s*\[?(.+?)\]?$/);
    if (loose?.[1]) options.push(loose[1].trim());
    else if (allowPlain) options.push(line.replace(/^[-*\d.、\s]+/, '').trim());
  }
  const compact = options.filter(Boolean);
  return [...new Set(compact)];
};

const replyOptions = (message: UiMessage): string[] => {
  if (message.role !== 'assistant' || message.streaming) return [];
  const raw = String(message.rawText || message.text || '');
  const strict = raw.match(/<\/content\b[^>]*>\s*<options\b[^>]*>([\s\S]*?)<\/options>/i);
  if (strict) return parseOptionLines(strict[1] || '', true);
  const block = extractBlock(raw, 'options');
  if (block) return parseOptionLines(block, true);
  return parseOptionLines(raw);
};

const extractRawInputForPreview = (value: string): string => {
  const input = extractBlock(value, '\u672c\u8f6e\u7528\u6237\u8f93\u5165');
  return (input || value).trim();
};

const countPlannedLines = (block: string): number => {
  const explicit = block.match(/[(\uff08](\d+)\s*\u6761[)\uff09]/) || block.match(/\u5408\u8ba1[:\uff1a]\s*(\d+)\s*\u6761/);
  if (explicit) return Number(explicit[1]);
  return (block.match(/^\s*[-*]\s+/gm) || []).length;
};

const summarizeBlock = (block: string, limit = 2): string[] => block
  .split(/\r?\n/)
  .map(line => line.trim().replace(/^[-*]\s*/, ''))
  .filter(line => line && !line.startsWith('#') && line !== '---' && !/^\u5408\u8ba1[:\uff1a]/.test(line))
  .slice(0, limit);

const previewSourceOf = (message: UiMessage): string => String(message.previewSource || message.text || '');
const hasQrfPlotStorage = (message: UiMessage | any): boolean => Boolean(
  message?.qrf_plot ||
  message?.qrf_plot_tasks ||
  message?.qrf_plot_preset ||
  message?.extra?.qrf_plot ||
  message?.extra?.qrf_plot_tasks ||
  message?.extra?.qrf_plot_preset
);
const qrfTaskCount = (message: UiMessage | any): number => {
  const tasks = message?.qrf_plot_tasks ?? message?.extra?.qrf_plot_tasks;
  return tasks && typeof tasks === 'object' ? Object.keys(tasks).length : 0;
};
const hasPlannedBlocks = (message: UiMessage): boolean => {
  const source = previewSourceOf(message);
  return Boolean(extractBlock(source, 'recall') || extractBlock(source, 'supplement'));
};
const rowSummary = (sheetName: string, header: any[], row: any[]): string => {
  const parts = row
    .map((cell, index) => ({ key: String(header[index] ?? index), value: String(cell ?? '').trim() }))
    .filter(item => item.value && item.key !== 'row_id')
    .slice(0, 4)
    .map(item => `${item.key}: ${item.value}`);
  return parts.length ? `${sheetName}｜${parts.join('；')}` : '';
};
const tableLinesFromSheets = (sheetKeys: string[], limit = 20): string[] => {
  const data = shujukuTableSnapshot.value;
  if (!data || typeof data !== 'object') return [];
  const lines: string[] = [];
  for (const key of sheetKeys) {
    const sheet = data[key];
    const rows = Array.isArray(sheet?.content) ? sheet.content : [];
    if (rows.length <= 1) continue;
    const header = Array.isArray(rows[0]) ? rows[0] : [];
    for (const row of rows.slice(1)) {
      if (!Array.isArray(row)) continue;
      const line = rowSummary(String(sheet?.name || key), header, row);
      if (line) lines.push(line);
      if (lines.length >= limit) return lines;
    }
  }
  return lines;
};
const databaseRecallLines = (): string[] => tableLinesFromSheets([
  'sheet_minutes',
  'sheet_char_journal',
  'sheet_love_diary',
  'sheet_memo',
], 20);
const databaseSupplementLines = (): string[] => tableLinesFromSheets([
  'sheet_director_plan',
  'sheet_check_advice',
  'sheet_relation_network',
  'sheet_world_map',
  'sheet_items',
  'sheet_protagonist',
  'sheet_romance_targets',
  'sheet_important_non_romance',
  'sheet_skills',
  'sheet_global_data',
], 20);
const dangGuiInput = (message: UiMessage): string => extractRawInputForPreview(previewSourceOf(message));
const recallLabel = (message: UiMessage): string => {
  const source = previewSourceOf(message);
  const planned = hasPlannedBlocks(message);
  const dbLines = databaseRecallLines();
  if (!planned && ENABLE_DATABASE_SNAPSHOT_PREVIEW && dbLines.length) return String(dbLines.length);
  return planned ? String(countPlannedLines(extractBlock(source, 'recall'))) : '...';
};
const supplementLabel = (message: UiMessage): string => {
  const source = previewSourceOf(message);
  const planned = hasPlannedBlocks(message);
  const dbLines = databaseSupplementLines();
  if (!planned && ENABLE_DATABASE_SNAPSHOT_PREVIEW && dbLines.length) return String(dbLines.length);
  return planned ? String(countPlannedLines(extractBlock(source, 'supplement'))) : '...';
};
const recallLines = (message: UiMessage): string[] => {
  const planned = summarizeBlock(extractBlock(previewSourceOf(message), 'recall'), 20);
  if (planned.length) return planned;
  return ENABLE_DATABASE_SNAPSHOT_PREVIEW ? databaseRecallLines() : [];
};
const supplementLines = (message: UiMessage): string[] => {
  const planned = summarizeBlock(extractBlock(previewSourceOf(message), 'supplement'), 20);
  if (planned.length) return planned;
  return ENABLE_DATABASE_SNAPSHOT_PREVIEW ? databaseSupplementLines() : [];
};
const planStatusLabel = (message: UiMessage): string => {
  const status = message.planStatus;
  if (hasQrfPlotStorage(message)) return '已规划';
  if (hasPlannedBlocks(message)) return '旧式标签';
  if (!status || status.state === 'pending') return '等待中';
  if (status.state === 'success') return '已规划';
  if (status.state === 'host_hook') return '插件钩子';
  if (status.state === 'degraded') return '降级放行';
  if (status.state === 'skipped') return status.reason === 'disabled' ? '未启用' : '已跳过';
  if (status.state === 'unavailable') return 'API不可用';
  return '异常';
};
const planStatusDetail = (message: UiMessage): string => {
  const status = message.planStatus;
  if (hasQrfPlotStorage(message)) return `qrf_plot 已保存；任务 ${qrfTaskCount(message)} 个`;
  if (!status || status.state === 'pending') return '等待规划';
  if (status.state === 'success') return '已完成规划，新版 shujuku 不再返回旧式残篇/拾遗标签';
  if (status.state === 'host_hook') return '等待 shujuku 原生发送前钩子写回 qrf_plot/qrf_plot_tasks/qrf_plot_preset';
  if (status.state === 'degraded') return status.reason === 'no_qrf'
    ? '本轮未观察到当前 user floor 的 qrf_plot，已按原生链路降级放行'
    : `规划降级放行：${status.reason || 'unknown'}`;
  if (status.state === 'skipped') return status.reason === 'disabled' ? '规划未启用：请先在 shujuku 设置中开启剧情规划' : `规划跳过：${status.reason || 'unknown'}`;
  if (status.state === 'unavailable') return '原生发送前钩子不可确认';
  return `规划异常：${status.reason || 'unknown'}`;
};

function toggleFullscreen() {
  fullscreen.value = !fullscreen.value;
}

// ============================================
// host API helpers
// ============================================
const getHostWindow = (): any => {
  try { return window.parent && window.parent !== window ? window.parent : window; }
  catch(_e){ return window; }
};

const getSameOriginWindowCandidates = (): Array<{ label: string; win: any }> => {
  const candidates: Array<{ label: string; win: any }> = [];
  const add = (label: string, getWin: () => any) => {
    try {
      const win = getWin();
      if (win && !candidates.some(item => item.win === win)) candidates.push({ label, win });
    } catch(_e) {}
  };
  add('window', () => window);
  add('parent', () => window.parent);
  add('top', () => window.top);
  add('opener', () => window.opener);
  add('globalThis', () => globalThis);
  add('frameOwner', () => window.frameElement?.ownerDocument?.defaultView);
  return candidates;
};

const getHostSillyTavern = (): any => {
  for (const { win } of getSameOriginWindowCandidates()) {
    const raw = win?.SillyTavern;
    if (!raw) continue;
    if (typeof raw.getContext === 'function') {
      try {
        const ctx = raw.getContext();
        if (ctx?.eventSource) return ctx;
      } catch(_e) {}
    }
    if (raw.eventSource) return raw;
  }
  return (window as any).SillyTavern ?? getHostWindow().SillyTavern;
};

const getHostFunction = (name: string): { fn: HostFunction; thisArg: any } | null => {
  for (const { win } of getSameOriginWindowCandidates()) {
    const helper = win?.TavernHelper;
    for (const { fn, thisArg } of [
      { fn: helper?.[name], thisArg: helper },
      { fn: win?.[name], thisArg: win },
    ]) {
      if (typeof fn === 'function') return { fn, thisArg };
    }
  }
  return null;
};

const getHostEventTypes = (): Record<string, string> => {
  const st = getHostSillyTavern();
  return st?.eventTypes ?? getHostWindow()?.eventTypes ?? {};
};

const getShujukuApi = (): any => {
  const probes: Array<{ label: string; hasApi: boolean; keys: string[] }> = [];
  for (const { label, win } of getSameOriginWindowCandidates()) {
    const api = win?.AutoCardUpdaterAPI ?? win?.TavernHelper?.AutoCardUpdaterAPI;
    probes.push({ label, hasApi: !!api, keys: api ? Object.keys(api) : [] });
    if (api) {
      debugLog('api-found', {
        label,
        hasTriggerUpdate: typeof api.triggerUpdate === 'function',
        reliesOnNativeGenerateHook: true,
        planLikeKeys: Object.keys(api).filter(key => /plan|plot|optim/i.test(key)),
      });
      return api;
    }
  }
  debugLog('api-missing', { probes });
  return null;
};

const getHostChatArray = (): any[] => {
  const st = getHostSillyTavern();
  return Array.isArray(st?.chat) ? st.chat : [];
};

const getLastMessageIdSafe = (): number => {
  const getter = getHostFunction('getLastMessageId');
  try {
    const value = getter?.fn.call(getter.thisArg);
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  } catch(_e) {}
  return getHostChatArray().length - 1;
};

const getChatMessageById = (messageId: number): any | null => {
  const getter = getHostFunction('getChatMessages');
  try {
    const data = getter?.fn.call(getter.thisArg, messageId);
    if (Array.isArray(data) && data.length) return { ...data[0], message_id: data[0]?.message_id ?? messageId };
  } catch(_e) {}
  const chat = getHostChatArray();
  return chat[messageId] ? { ...chat[messageId], message_id: chat[messageId]?.message_id ?? messageId } : null;
};

const getAllChatMessagesSafe = (): any[] => {
  const lastId = getLastMessageIdSafe();
  const getter = getHostFunction('getChatMessages');
  if (getter && lastId >= 0) {
    try {
      const data = getter.fn.call(getter.thisArg, `0-${lastId}`);
      if (Array.isArray(data) && data.length) return data.map((m: any, index: number) => ({ ...m, message_id: Number(m?.message_id ?? index) }));
    } catch(_e) {}
  }
  return getHostChatArray().map((m, index) => ({ ...m, message_id: Number(m?.message_id ?? index) }));
};

const saveHostChatSafe = async () => {
  try {
    const st = getHostSillyTavern();
    if (typeof st?.saveChat === 'function') await st.saveChat();
  } catch(_e) {}
};

const isLegacySameLayerMessage = (message: any): boolean => !!(
  message?.extra?._acu_same_layer === true ||
  message?.extra?._acu_true_same_layer === true ||
  message?.extra?._acu_same_layer_exchange_id
);

const isCurrentTestcardHostFloor = (messageId: number): boolean => {
  if (!Number.isFinite(messageId) || messageId < 0) return false;
  try {
    const hostDoc = getHostWindow().document;
    return !!hostDoc.querySelector(`.mes[mesid="${messageId}"][data-testcard-true-same-layer="true"]`);
  } catch(_e) {
    return false;
  }
};

const isSameLayerBridgeMarkedMessage = (message: any, messageId: number): boolean => (
  isLegacySameLayerMessage(message) &&
  message?.extra?._testcard_same_layer_host !== true &&
  !isCurrentTestcardHostFloor(messageId)
);

const getSameLayerMessageStoreKey = (message: any): string => String(
  message?.extra?._acu_true_same_layer_store_key ||
  message?.extra?._acu_same_layer_store_key ||
  '',
);

const getSameLayerMessageExchangeId = (message: any): string => String(
  message?.extra?._acu_true_same_layer_exchange_id ||
  message?.extra?._acu_same_layer_exchange_id ||
  '',
);

const isSameLayerUserBridgeMessage = (message: any, messageId: number): boolean => (
  isSameLayerBridgeMarkedMessage(message, messageId) &&
  message?.is_user === true &&
  message?.deleted !== true &&
  message?.is_system !== true
);

const isHostAssistantBridgeCandidate = (message: any): boolean => (
  !!message &&
  message.is_user !== true &&
  message.deleted !== true &&
  message.is_system !== true &&
  isMeaningfulReply(textFromAny(message).trim())
);

const findAssistantAfterSameLayerUser = (chat: any[], userId: number, exchangeId = ''): number | null => {
  for (let index = userId + 1; index < chat.length; index += 1) {
    const message = chat[index];
    if (!message || message.deleted === true || message.is_system === true) continue;
    if (message.is_user === true) {
      const nextExchangeId = getSameLayerMessageExchangeId(message);
      if (exchangeId && nextExchangeId && nextExchangeId !== exchangeId) return null;
      return null;
    }
    if (isHostAssistantBridgeCandidate(message)) return index;
  }
  return null;
};

const findHostBridgePairs = (storeKey = getSameLayerStoreKey()): HostBridgePair[] => {
  const chat = getHostChatArray();
  const pairs: HostBridgePair[] = [];
  for (let userId = 0; userId < chat.length; userId += 1) {
    const user = chat[userId];
    if (!isSameLayerUserBridgeMessage(user, userId)) continue;
    const messageStoreKey = getSameLayerMessageStoreKey(user);
    if (storeKey && messageStoreKey && messageStoreKey !== storeKey) continue;
    const exchangeId = getSameLayerMessageExchangeId(user);
    const assistantId = findAssistantAfterSameLayerUser(chat, userId, exchangeId);
    pairs.push({
      userId,
      assistantId,
      user,
      assistant: assistantId == null ? null : chat[assistantId],
      exchangeId,
      storeKey: messageStoreKey || storeKey,
    });
  }
  return pairs;
};

const getSameLayerHiddenIds = (): number[] => {
  const ids = new Set<number>();
  getAllChatMessagesSafe()
    .map((message, index) => ({ message, id: Number(message?.message_id ?? index) }))
    .filter(({ message, id }) => Number.isFinite(id) && isSameLayerBridgeMarkedMessage(message, id))
    .forEach(({ id }) => ids.add(id));
  findHostBridgePairs().forEach(pair => {
    ids.add(pair.userId);
    if (pair.assistantId != null) ids.add(pair.assistantId);
  });
  return [...ids];
};

const ensureHostHideStyle = () => {
  const css = `
    .mes[data-acu-same-layer-hidden="true"],
    .mes.acu-same-layer-hidden,
    .mes[hidden].acu-same-layer-hidden,
    .mes[is_hidden="true"],
    .mes[data-is-hidden="true"],
    .mes.mes_hidden,
    .mes.hidden {
      display: none !important;
    }
    .mes[data-testcard-true-same-layer="true"] .acu-embedded-options-container,
    .mes[data-testcard-true-same-layer="true"] .acu-option-panel,
    .mes[data-testcard-true-same-layer="true"] [data-testcard-aux-hidden="true"] {
      display: none !important;
    }
  `;
  const docs: Document[] = [];
  try { docs.push(document); } catch(_e) {}
  try {
    const hostDoc = getHostWindow().document;
    if (hostDoc && !docs.includes(hostDoc)) docs.push(hostDoc);
  } catch(_e) {}
  for (const doc of docs) {
    try {
      let style = doc.getElementById(HOST_HIDE_STYLE_ID) as HTMLStyleElement | null;
      if (!style) {
        style = doc.createElement('style');
        style.id = HOST_HIDE_STYLE_ID;
        (doc.head || doc.documentElement).appendChild(style);
      }
      style.textContent = css;
    } catch(_e) {}
  }
};

const removeHostHideStyle = () => {
  // Keep the host-level hide CSS for the page lifetime. Removing it while the
  // message iframe is being replaced can create a one-frame flash of bridge floors.
};

const removeDisplayedFloors = (ids: number[]) => {
  ensureHostHideStyle();
  const docs: Document[] = [];
  try { docs.push(document); } catch(_e) {}
  try {
    const hostDoc = getHostWindow().document;
    if (hostDoc && !docs.includes(hostDoc)) docs.push(hostDoc);
  } catch(_e) {}
  const uniqueIds = [...new Set(ids.filter(id => Number.isFinite(id) && id >= 0))];
  for (const doc of docs) {
    uniqueIds.forEach(id => doc.querySelectorAll<HTMLElement>(`.mes[mesid="${id}"]`).forEach(el => {
      el.style.display = 'none';
      el.setAttribute('data-acu-same-layer-hidden', 'true');
      el.setAttribute('hidden', '');
      el.classList.add('acu-same-layer-hidden');
    }));
  }
};

const hideLeakedSameLayerAuxiliaryUi = () => {
  ensureHostHideStyle();
  const docs: Document[] = [];
  try { docs.push(document); } catch(_e) {}
  try {
    const hostDoc = getHostWindow().document;
    if (hostDoc && !docs.includes(hostDoc)) docs.push(hostDoc);
  } catch(_e) {}
  for (const doc of docs) {
    doc
      .querySelectorAll<HTMLElement>('.mes[data-testcard-true-same-layer="true"] .acu-embedded-options-container, .mes[data-testcard-true-same-layer="true"] .acu-option-panel')
      .forEach(el => {
        el.style.display = 'none';
        el.setAttribute('hidden', '');
        el.setAttribute('data-testcard-aux-hidden', 'true');
      });
  }
};

const hideTemporaryHostMessages = async (startIndex: number): Promise<number[]> => {
  const chat = getHostChatArray();
  if (!Number.isFinite(startIndex) || startIndex < 0 || chat.length <= startIndex) {
    debugLog('temp-hide-skip', { startIndex, chatLength: chat.length });
    return [];
  }
  const createdMessages = chat
    .slice(startIndex)
    .map((message, offset) => ({ message, id: Number(message?.message_id ?? startIndex + offset) }))
    .filter(({ message, id }) => Number.isFinite(id) && message?.is_system !== true && message?.deleted !== true);
  const ids = createdMessages.map(({ id }) => id);
  if (!ids.length) {
    debugLog('temp-hide-empty', { startIndex, chatLength: chat.length });
    return [];
  }
  debugLog('temp-hide-start', { startIndex, chatLength: chat.length, ids });
  const setter = getHostFunction('setChatMessages');
  if (setter) {
    await setter.fn.call(setter.thisArg, createdMessages.map(({ message, id }) => ({
      message_id: id,
      is_hidden: true,
      extra: {
        ...(message?.extra ?? {}),
        _acu_true_same_layer: true,
        _acu_true_same_layer_store_key: getSameLayerStoreKey(),
        _acu_true_same_layer_updated_at: Date.now(),
      },
    })), { refresh: 'none' });
  }
  removeDisplayedFloors(ids);
  await saveHostChatSafe();
  debugLog('temp-hide-done', { ids, chatLengthAfter: getHostChatArray().length });
  return ids;
};

const hideKnownSameLayerFloors = () => {
  removeDisplayedFloors(getSameLayerHiddenIds());
  hideLeakedSameLayerAuxiliaryUi();
};

const scheduleSameLayerHostHidePasses = () => {
  hideKnownSameLayerFloors();
  window.requestAnimationFrame(hideKnownSameLayerFloors);
  window.setTimeout(hideKnownSameLayerFloors, 0);
  window.setTimeout(hideKnownSameLayerFloors, 80);
  window.setTimeout(hideKnownSameLayerFloors, 240);
};

const primeSameLayerHostHideBeforeMount = () => {
  ensureHostHideStyle();
  scheduleSameLayerHostHidePasses();
};

const persistKnownSameLayerHiddenState = async () => {
  const ids = getSameLayerHiddenIds();
  if (!ids.length) {
    hideLeakedSameLayerAuxiliaryUi();
    return;
  }
  const pairs = findHostBridgePairs();
  const exchangeById = new Map<number, string>();
  pairs.forEach(pair => {
    const exchangeId = pair.exchangeId || `restored-${pair.userId}`;
    exchangeById.set(pair.userId, exchangeId);
    if (pair.assistantId != null) exchangeById.set(pair.assistantId, exchangeId);
  });
  const chat = getHostChatArray();
  const updates = ids.map(id => {
    const current = chat[id] ?? {};
    const extra = {
      ...(current?.extra ?? {}),
      _acu_true_same_layer: true,
      _acu_true_same_layer_exchange_id: getSameLayerMessageExchangeId(current) || exchangeById.get(id) || `restored-${id}`,
      _acu_true_same_layer_store_key: getSameLayerMessageStoreKey(current) || getSameLayerStoreKey(),
      _acu_true_same_layer_updated_at: Date.now(),
    };
    if (chat[id]) {
      chat[id].extra = extra;
      chat[id].is_hidden = true;
    }
    patchHostChatExtraInMemory(id, extra);
    return { message_id: id, is_hidden: true, extra };
  });
  const setter = getHostFunction('setChatMessages');
  try {
    if (setter && updates.length) await setter.fn.call(setter.thisArg, updates, { refresh: 'none' });
  } catch(_e) {}
  removeDisplayedFloors(ids);
  hideLeakedSameLayerAuxiliaryUi();
  await saveHostChatSafe();
  debugLog('persist-known-hidden-state', { ids });
};

const concealRuntimeBridgeMessages = (startIndex: number, exchangeId: string): number[] => {
  const chat = getHostChatArray();
  if (!Number.isFinite(startIndex) || startIndex < 0 || chat.length <= startIndex) return [];
  const ids = chat
    .slice(startIndex)
    .map((message, offset) => ({ message, id: Number(message?.message_id ?? startIndex + offset) }))
    .filter(({ message, id }) => Number.isFinite(id) && message?.deleted !== true && message?.is_system !== true)
    .map(({ id }) => id);
  if (!ids.length) return [];
  ids.forEach(id => {
    const current = chat[id] ?? {};
    const extra = {
      ...(current?.extra ?? {}),
      _acu_true_same_layer: true,
      _acu_true_same_layer_exchange_id: getSameLayerMessageExchangeId(current) || exchangeId,
      _acu_true_same_layer_store_key: getSameLayerMessageStoreKey(current) || getSameLayerStoreKey(),
      _acu_true_same_layer_updated_at: Date.now(),
    };
    if (chat[id]) {
      chat[id].extra = extra;
      chat[id].is_hidden = true;
    }
    patchHostChatExtraInMemory(id, extra);
  });
  removeDisplayedFloors(ids);
  hideLeakedSameLayerAuxiliaryUi();
  return ids;
};

const shouldConcealRuntimeMesId = (mesid: string | null): boolean => {
  if (!activeRuntimeBridge || mesid == null || mesid === '') return false;
  const id = Number(mesid);
  return Number.isFinite(id) && id >= activeRuntimeBridge.startIndex;
};

const updateRuntimeHideStyle = () => {
  const hostDoc = getHostWindow().document;
  const style = hostDoc.getElementById(RUNTIME_HIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!activeRuntimeBridge) {
    style?.remove();
    return;
  }
  const selectors = Array.from({ length: 13 }, (_value, offset) => (
    `#chat .mes[mesid="${activeRuntimeBridge!.startIndex + offset}"]`
  ));
  const css = `${selectors.join(',\n')} {\n  display: none !important;\n}`;
  if (style) {
    style.textContent = css;
    return;
  }
  const nextStyle = hostDoc.createElement('style');
  nextStyle.id = RUNTIME_HIDE_STYLE_ID;
  nextStyle.textContent = css;
  (hostDoc.head || hostDoc.documentElement).appendChild(nextStyle);
};

const watchSameLayerDom = (): (() => void) => {
  let hideTimerId = 0;
  let rafId = 0;
  let observer: MutationObserver | null = null;
  const eventStops: Array<() => void> = [];
  const hideSoon = () => {
    window.clearTimeout(hideTimerId);
    if (rafId) window.cancelAnimationFrame(rafId);
    scheduleSameLayerHostHidePasses();
    rafId = window.requestAnimationFrame(hideKnownSameLayerFloors);
    hideTimerId = window.setTimeout(hideKnownSameLayerFloors, 30);
  };
  const hideAddedNodes = (records: MutationRecord[]) => {
    const hiddenIds = new Set(getSameLayerHiddenIds().map(String));
    let shouldRescan = false;
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof HTMLElement)) continue;
        const candidates = node.matches?.('.mes') ? [node] : Array.from(node.querySelectorAll<HTMLElement>('.mes'));
        for (const el of candidates) {
          const mesid = el.getAttribute('mesid');
          if ((mesid && hiddenIds.has(mesid)) || shouldConcealRuntimeMesId(mesid)) {
            el.style.display = 'none';
            el.setAttribute('data-acu-same-layer-hidden', 'true');
            el.setAttribute('hidden', '');
            el.classList.add('acu-same-layer-hidden');
          }
        }
        const auxiliaryNodes = [
          ...(node.matches?.('.acu-embedded-options-container, .acu-option-panel') ? [node] : []),
          ...Array.from(node.querySelectorAll<HTMLElement>?.('.acu-embedded-options-container, .acu-option-panel') ?? []),
        ];
        for (const el of auxiliaryNodes) {
          if (!el.closest('.mes[data-testcard-true-same-layer="true"]')) continue;
          el.style.display = 'none';
          el.setAttribute('hidden', '');
          el.setAttribute('data-testcard-aux-hidden', 'true');
        }
        if (candidates.length) shouldRescan = true;
        if (auxiliaryNodes.length) shouldRescan = true;
      }
    }
    if (shouldRescan) hideSoon();
  };
  try {
    ensureHostHideStyle();
    observer = new MutationObserver(hideAddedNodes);
    observer.observe(getHostWindow().document.body, { childList: true, subtree: true });
  } catch(_e) {}
  try {
    const win = getHostWindow() as any;
    const events = win.tavern_events ?? win.eventTypes ?? {};
    const eventOnFn = win.eventOn ?? win.TavernHelper?.eventOn;
    for (const eventName of [events.USER_MESSAGE_RENDERED, events.CHARACTER_MESSAGE_RENDERED, events.MESSAGE_UPDATED, events.CHAT_CHANGED]) {
      if (!eventName || typeof eventOnFn !== 'function') continue;
      const stop = eventOnFn(eventName, hideSoon);
      if (typeof stop === 'function') eventStops.push(stop);
      else if (typeof stop?.stop === 'function') eventStops.push(() => stop.stop());
    }
  } catch(_e) {}
  scheduleSameLayerHostHidePasses();
  return () => {
    window.clearTimeout(hideTimerId);
    if (rafId) window.cancelAnimationFrame(rafId);
    observer?.disconnect();
    eventStops.forEach(stop => stop());
    removeHostHideStyle();
  };
};

// ============================================
// persistence
// ============================================
const serializeMessagesForStore = (): StoredUiMessage[] => messages.value.map(m => ({
  role: m.role,
  speaker: m.speaker,
  text: m.text,
  rawText: m.rawText,
  exchangeId: m.exchangeId,
  extra: m.extra,
  previewSource: m.previewSource || m.text,
  planStatus: m.planStatus,
}));

const normalizeStoredMessage = (message: any): UiMessage | null => {
  if (!message || (message.role !== 'user' && message.role !== 'assistant')) return null;
  const text = String(message.text ?? '');
  return {
    id: crypto.randomUUID(),
    role: message.role,
    speaker: String(message.speaker || (message.role === 'user' ? DEFAULT_PLAYER_NAME : DEFAULT_CARD_NAME)),
    text,
    rawText: message.rawText ? String(message.rawText) : undefined,
    exchangeId: message.exchangeId ? String(message.exchangeId) : undefined,
    extra: message.extra && typeof message.extra === 'object' ? message.extra : undefined,
    previewSource: String(message.previewSource || text),
    planStatus: message.planStatus && typeof message.planStatus === 'object' ? message.planStatus : undefined,
  };
};

const applyStoredMessages = (stored: any[]): boolean => {
  const restored = stored.map(normalizeStoredMessage).filter((m): m is UiMessage => Boolean(m));
  if (!restored.length) return false;
  const sameExchangeHasAssistant = (exchangeId: string) => restored.some(m => m.exchangeId === exchangeId && m.role === 'assistant');
  messages.value = restored.filter(m => !m.exchangeId || m.role !== 'user' || sameExchangeHasAssistant(m.exchangeId));
  currentIndex.value = Math.max(0, messages.value.length - 1);
  recomputeRealWriteCount();
  return messages.value.length > 0;
};

const hasRestoredConversation = (): boolean => messages.value.some(message => (
  message.role === 'user' ||
  (message.role === 'assistant' && message.text !== WELCOME_TEXT)
));

const uiMessagesFromHostBridgePairs = (pairs: HostBridgePair[]): UiMessage[] => {
  const restored: UiMessage[] = [createWelcomeMessage()];
  for (const pair of pairs) {
    const rawUserText = textFromAny(pair.user).trim();
    const assistantText = pair.assistant ? textFromAny(pair.assistant).trim() : '';
    const exchangeId = pair.exchangeId || crypto.randomUUID();
    restored.push({
      id: crypto.randomUUID(),
      role: 'user',
      speaker: DEFAULT_PLAYER_NAME,
      text: extractRawInputForPreview(rawUserText),
      rawText: rawUserText,
      exchangeId,
      previewSource: rawUserText,
      planStatus: hasQrfPlotStorage(pair.user) ? { state: 'success', reason: 'qrf_plot_saved' } : { state: 'host_hook', reason: 'restored_from_host_chat' },
      extra: {
        ...(pair.user?.extra ?? {}),
        qrf_plot: pair.user?.qrf_plot,
        qrf_plot_tasks: pair.user?.qrf_plot_tasks,
        qrf_plot_preset: pair.user?.qrf_plot_preset,
        hostMessageId: pair.userId,
      },
    });
    if (assistantText) {
      restored.push({
        id: crypto.randomUUID(),
        role: 'assistant',
        speaker: DEFAULT_CARD_NAME,
        text: cleanGeneratedReply(assistantText),
        rawText: assistantText,
        exchangeId,
        extra: {
          ...(pair.assistant?.extra ?? {}),
          hostMessageId: pair.assistantId,
        },
      });
    }
  }
  return restored;
};

const restoreFromHostBridgeMessages = async (): Promise<boolean> => {
  const allPairs = findHostBridgePairs().filter(pair => pair.assistantId != null || hasQrfPlotStorage(pair.user));
  const completedPairs = allPairs.filter(pair => pair.assistantId != null);
  const pairs = completedPairs.length ? completedPairs : allPairs.filter(pair => hasQrfPlotStorage(pair.user)).slice(-1);
  if (!pairs.length) return false;
  const markIds = pairs
    .flatMap(pair => [pair.userId, pair.assistantId])
    .filter((id): id is number => typeof id === 'number' && Number.isFinite(id));
  for (const pair of pairs) {
    const ids = [pair.userId, pair.assistantId].filter((id): id is number => typeof id === 'number' && Number.isFinite(id));
    await markBridgeMessages(ids, pair.exchangeId || `restored-${pair.userId}`);
  }
  removeDisplayedFloors(markIds);
  await saveHostChatSafe();
  messages.value = uiMessagesFromHostBridgePairs(pairs);
  currentIndex.value = Math.max(0, messages.value.length - 1);
  recomputeRealWriteCount();
  saveToLocal();
  try {
    await writeSameLayerDb({
      key: getSameLayerStoreKey(),
      messages: serializeMessagesForStore(),
      realWriteCount: realWriteCount.value,
      updatedAt: Date.now(),
    });
  } catch(_e) {}
  debugLog('restore-from-host-bridge', {
    pairCount: pairs.length,
    messageCount: messages.value.length,
    markIds,
    qrfSaved: pairs.filter(pair => hasQrfPlotStorage(pair.user)).length,
  });
  return true;
};

const applyHostUserPlanningToUiMessage = (uiMessage: UiMessage | undefined, hostUser: any, hostMessageId: number) => {
  if (!uiMessage || !hostUser) return;
  const hostText = textFromAny(hostUser).trim();
  if (hostText) {
    uiMessage.text = extractRawInputForPreview(hostText);
    uiMessage.rawText = hostText;
    uiMessage.previewSource = hostText;
  }
  uiMessage.extra = {
    ...(uiMessage.extra ?? {}),
    ...(hostUser?.extra ?? {}),
    qrf_plot: hostUser?.qrf_plot,
    qrf_plot_tasks: hostUser?.qrf_plot_tasks,
    qrf_plot_preset: hostUser?.qrf_plot_preset,
    hostMessageId,
  };
  if (hasQrfPlotStorage(hostUser)) {
    uiMessage.planStatus = { state: 'success', reason: 'qrf_plot_saved' };
  }
};

const markPlanningDegradedIfMissing = (uiMessage: UiMessage | undefined, hostUser: any, hostMessageId: number) => {
  if (!uiMessage) return false;
  if (hostUser) applyHostUserPlanningToUiMessage(uiMessage, hostUser, hostMessageId);
  if (hasQrfPlotStorage(uiMessage) || hasQrfPlotStorage(hostUser)) return false;
  uiMessage.extra = {
    ...(uiMessage.extra ?? {}),
    hostMessageId,
  };
  uiMessage.planStatus = { state: 'degraded', reason: 'no_qrf' };
  return true;
};

const getCurrentChatKey = (): string => {
  const st = getHostSillyTavern();
  try {
    const id = st?.getCurrentChatId?.();
    if (id != null && String(id)) return String(id);
  } catch(_e) {}
  const host = getHostWindow();
  const local = window as any;
  for (const value of [
    st?.chatId,
    st?.chat_id,
    st?.chat?.[0]?.chat_id,
    st?.chatMetadata?.chat_id,
    host.this_chid,
    local.this_chid,
  ]) {
    if (value != null && String(value)) return String(value);
  }
  return location.pathname || 'unknown-chat';
};

const getCurrentMessageIdForStore = (): number => {
  try {
    const mesid = (window.frameElement as HTMLElement | null)?.closest?.('.mes')?.getAttribute('mesid');
    if (mesid != null && mesid !== '') {
      const value = Number(mesid);
      if (Number.isFinite(value)) return value;
    }
  } catch(_e) {}
  const currentGetter = getHostFunction('getCurrentMessageId');
  try {
    const value = currentGetter?.fn.call(currentGetter.thisArg);
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  } catch(_e) {}
  return getLastMessageIdSafe();
};

const getSameLayerStoreKey = () => {
  if (sameLayerStoreKeyCache) return sameLayerStoreKeyCache;
  sameLayerStoreKeyCache = `testcard:${getCurrentChatKey()}:${Math.max(0, getCurrentMessageIdForStore())}`;
  return sameLayerStoreKeyCache;
};
const getLocalKey = () => `${LS_KEY}:${getSameLayerStoreKey()}`;

const openSameLayerDb = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) {
    reject(new Error('IndexedDB 不可用'));
    return;
  }
  const request = indexedDB.open(IDB_NAME, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(IDB_STORE, { keyPath: 'key' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error('打开 IndexedDB 失败'));
});

const writeSameLayerDb = async (record: SameLayerRunRecord) => {
  const db = await openSameLayerDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('写入 IndexedDB 失败'));
  }).finally(() => db.close());
};

const readSameLayerDb = async (key: string): Promise<SameLayerRunRecord | null> => {
  const db = await openSameLayerDb();
  return await new Promise<SameLayerRunRecord | null>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const request = tx.objectStore(IDB_STORE).get(key);
    request.onsuccess = () => resolve((request.result as SameLayerRunRecord | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error('读取 IndexedDB 失败'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('读取 IndexedDB 失败'));
    };
  });
};

const deleteSameLayerDb = async (key: string) => {
  const db = await openSameLayerDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('删除 IndexedDB 失败'));
  }).finally(() => db.close());
};

const saveToLocal = () => {
  try {
    const payload = JSON.stringify({
      key: getSameLayerStoreKey(),
      messages: serializeMessagesForStore(),
      realWriteCount: realWriteCount.value,
      updatedAt: Date.now(),
    });
    localStorage.setItem(getLocalKey(), payload);
    localStorage.setItem(LS_KEY, payload);
  } catch(_e){}
};

const restoreFromLocal = (): boolean => {
  try {
    const raw = localStorage.getItem(getLocalKey()) || localStorage.getItem(LS_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as any;
    const storedMessages = Array.isArray(data) ? data : data?.messages;
    if (!Array.isArray(storedMessages) || !storedMessages.length) return false;
    const ok = applyStoredMessages(storedMessages);
    if (ok) saveToLocal();
    return ok;
  } catch(_e){ return false; }
};

const persistCurrentSameLayerExtra = async (storeKey: string) => {
  const messageId = getCurrentMessageIdForStore();
  if (!Number.isFinite(messageId) || messageId < 0) return;
  const setter = getHostFunction('setChatMessages');
  if (!setter) return;
  const current = getChatMessageById(messageId);
  const oldExtra = current?.extra && typeof current.extra === 'object' ? current.extra : {};
  const {
    _acu_true_same_layer,
    _acu_true_same_layer_exchange_id,
    _acu_same_layer,
    _acu_same_layer_exchange_id,
    ...hostExtra
  } = oldExtra;
  try {
    await setter.fn.call(setter.thisArg, [{
      message_id: messageId,
      is_hidden: false,
      extra: {
        ...hostExtra,
        _testcard_same_layer_host: true,
        _acu_true_same_layer_store_key: storeKey,
        _acu_true_same_layer_updated_at: Date.now(),
      },
    }], { refresh: 'none' });
    await saveHostChatSafe();
  } catch(_e) {}
};

const persistSameLayerState = async () => {
  const key = getSameLayerStoreKey();
  const record: SameLayerRunRecord = {
    key,
    messages: serializeMessagesForStore(),
    realWriteCount: realWriteCount.value,
    updatedAt: Date.now(),
  };
  saveToLocal();
  try { await writeSameLayerDb(record); } catch(_e) {}
  await persistCurrentSameLayerExtra(key);
};

const restoreSameLayerState = async (): Promise<boolean> => {
  const key = getSameLayerStoreKey();
  try {
    const record = await readSameLayerDb(key);
    if (record?.messages?.length && applyStoredMessages(record.messages)) {
      realWriteCount.value = Math.max(realWriteCount.value, Number(record.realWriteCount ?? 0) || 0);
      if (hasRestoredConversation()) {
        saveToLocal();
        return true;
      }
    }
  } catch(_e) {}
  if (restoreFromLocal() && hasRestoredConversation()) return true;
  return await restoreFromHostBridgeMessages();
};

// ============================================
// generation helpers
// ============================================
const isMeaningfulReply = (value: string): boolean => {
  const plain = String(value || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  return !!plain && !/^[.。…\s-]+$/.test(plain);
};

const textFromAny = (value: any): string => {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  for (const key of ['mes', 'message', 'content', 'text', 'response', 'token']) {
    const text = typeof value[key] === 'string' ? value[key].trim() : '';
    if (text) return text;
  }
  if (Array.isArray(value)) return value.map(textFromAny).filter(Boolean).join('');
  return '';
};

const getHostReplyAfterGenerate = (startIndex: number): string => {
  const chat = getHostChatArray();
  if (!Number.isFinite(startIndex) || startIndex < 0 || chat.length <= startIndex) return '';
  const created = chat.slice(startIndex);
  const assistant = [...created].reverse().find(message => message && message.is_user !== true);
  return textFromAny(assistant).trim();
};

const findReplyFromChat = (afterId: number): { id: number; message: any; text: string } | null => {
  const chat = getHostChatArray();
  if (!Number.isFinite(afterId)) return null;
  for (let index = Math.max(0, afterId + 1); index < chat.length; index += 1) {
    const message = chat[index];
    if (!message || message.is_user === true || message.deleted === true || message.is_system === true) continue;
    const text = textFromAny(message).trim();
    if (isMeaningfulReply(text)) return { id: index, message, text };
  }
  return null;
};

const patchHostChatExtraInMemory = (messageId: number, extra: Record<string, any>) => {
  const patchArray = (chat: any) => {
    if (Array.isArray(chat) && chat[messageId]) {
      chat[messageId].extra = extra;
      chat[messageId].is_hidden = true;
    }
  };
  for (const { win } of getSameOriginWindowCandidates()) {
    try { patchArray(win?.SillyTavern?.getContext?.()?.chat); } catch(_e) {}
    try { patchArray(win?.SillyTavern?.chat); } catch(_e) {}
  }
  patchArray(getHostChatArray());
};

const waitForTavernReply = async (afterId: number): Promise<{ id: number; message: any; text: string }> => {
  const startedAt = Date.now();
  return await new Promise((resolve, reject) => {
    let timerId = 0;
    const poll = () => {
      const reply = findReplyFromChat(afterId);
      if (reply) {
        window.clearTimeout(timerId);
        debugLog('bridge-chat-poll-hit', { afterId, assistantMessageId: reply.id, textPreview: reply.text.slice(0, 120) });
        resolve(reply);
        return;
      }
      if (Date.now() - startedAt >= BRIDGE_REPLY_TIMEOUT_MS) {
        reject(new Error('等待酒馆真实 assistant 楼层超时。'));
        return;
      }
      timerId = window.setTimeout(poll, BRIDGE_REPLY_POLL_MS);
    };
    poll();
  });
};

const waitForHostUserPlanning = async (
  userMessageId: number,
  onPlanningReady?: BridgeOptions['onPlanningReady'],
  shouldStop: () => boolean = () => false,
): Promise<boolean> => {
  if (!onPlanningReady) return false;
  const startedAt = Date.now();
  let notified = false;
  return await new Promise(resolve => {
    let timerId = 0;
    const poll = async () => {
      if (shouldStop()) {
        resolve(false);
        return;
      }
      const hostUser = getHostChatArray()[userMessageId];
      if (hostUser && hasQrfPlotStorage(hostUser)) {
        if (!notified) {
          notified = true;
          try { await onPlanningReady(userMessageId, hostUser); } catch(_e) {}
          debugLog('bridge-planning-ready', {
            userMessageId,
            elapsedMs: Date.now() - startedAt,
            qrfTaskCount: qrfTaskCount(hostUser),
          });
        }
        window.clearTimeout(timerId);
        resolve(true);
        return;
      }
      if (Date.now() - startedAt >= BRIDGE_REPLY_TIMEOUT_MS) {
        resolve(false);
        return;
      }
      timerId = window.setTimeout(poll, Math.max(120, BRIDGE_REPLY_POLL_MS / 3));
    };
    poll();
  });
};

const markBridgeMessages = async (ids: number[], exchangeId: string) => {
  if (!ids.length) return;
  const chat = getHostChatArray();
  const updates = ids
    .filter(id => Number.isFinite(id) && id >= 0)
    .map(id => {
      const extra = {
        ...(chat[id]?.extra ?? {}),
        _acu_true_same_layer: true,
        _acu_true_same_layer_exchange_id: getSameLayerMessageExchangeId(chat[id]) || exchangeId,
        _acu_true_same_layer_store_key: getSameLayerMessageStoreKey(chat[id]) || getSameLayerStoreKey(),
        _acu_true_same_layer_updated_at: Date.now(),
      };
      if (chat[id]) chat[id].extra = extra;
      patchHostChatExtraInMemory(id, extra);
      return { message_id: id, is_hidden: true, extra };
    });
  const setter = getHostFunction('setChatMessages');
  if (setter && updates.length) await setter.fn.call(setter.thisArg, updates, { refresh: 'none' });
};

const emitHostMessageSent = async (messageId: number) => {
  const st = getHostSillyTavern();
  const eventName = getHostEventTypes().MESSAGE_SENT ?? 'message_sent';
  if (typeof st?.eventSource?.emit === 'function') {
    await st.eventSource.emit(eventName, messageId, 'extension');
  }
};

const sendThroughTavernBridge = async (userInput: string, exchangeId: string, options: BridgeOptions = {}): Promise<BridgeReply> => {
  const createMessages = getHostFunction('createChatMessages');
  const triggerSlash = getHostFunction('triggerSlash') ?? getHostFunction('triggerSlashWithResult');
  if (!createMessages) throw new Error('TavernHelper.createChatMessages 不可用，无法创建真实 user 桥楼层。');
  if (!triggerSlash) throw new Error('TavernHelper.triggerSlash 不可用，无法触发酒馆原生生成。');

  const beforeLength = getHostChatArray().length;
  debugLog('bridge-start', { beforeLength, userInputLength: userInput.length, exchangeId });

  await createMessages.fn.call(createMessages.thisArg, [{
    role: 'user',
    message: userInput,
    is_hidden: true,
    extra: {
      _acu_true_same_layer: true,
      _acu_true_same_layer_exchange_id: exchangeId,
      _acu_true_same_layer_store_key: getSameLayerStoreKey(),
      _acu_true_same_layer_updated_at: Date.now(),
    },
  }], { refresh: 'none' });

  const userMessageId = getHostChatArray().length - 1;
  if (userMessageId < beforeLength) throw new Error('真实 user 桥楼层创建失败。');
  debugLog('bridge-user-created', { beforeLength, userMessageId, chatLength: getHostChatArray().length });
  try { await options.onUserMessageCreated?.(userMessageId, getHostChatArray()[userMessageId]); } catch(_e) {}
  activeRuntimeBridge = { startIndex: userMessageId, exchangeId };
  updateRuntimeHideStyle();
  concealRuntimeBridgeMessages(userMessageId, exchangeId);
  const runtimeHideTimerId = window.setInterval(() => {
    concealRuntimeBridgeMessages(userMessageId, exchangeId);
  }, Math.max(150, BRIDGE_REPLY_POLL_MS / 2));
  let stopPlanningWatch = false;
  const planningReadyPromise = waitForHostUserPlanning(userMessageId, options.onPlanningReady, () => stopPlanningWatch);
  let reply: { id: number; message: any; text: string };
  try {
    await emitHostMessageSent(userMessageId);
    debugLog('bridge-message-sent-emitted', { userMessageId });
    try {
      await triggerSlash.fn.call(triggerSlash.thisArg, '/trigger await=true');
    } catch (error: any) {
      debugLog('bridge-trigger-error', { error: String(error?.message || error) });
      throw error;
    }
    debugLog('bridge-trigger-returned', { chatLength: getHostChatArray().length });
    reply = await waitForTavernReply(userMessageId);
  } finally {
    stopPlanningWatch = true;
    try { await planningReadyPromise; } catch(_e) {}
    window.clearInterval(runtimeHideTimerId);
    concealRuntimeBridgeMessages(userMessageId, exchangeId);
    activeRuntimeBridge = null;
    updateRuntimeHideStyle();
  }
  const bridgePairs = findHostBridgePairs().filter(pair => pair.exchangeId === exchangeId || pair.userId === userMessageId);
  const idsToHide = new Set<number>([userMessageId, reply.id]);
  bridgePairs.forEach(pair => {
    idsToHide.add(pair.userId);
    if (pair.assistantId != null) idsToHide.add(pair.assistantId);
  });
  const markedIds = [...idsToHide];
  await markBridgeMessages(markedIds, exchangeId);
  removeDisplayedFloors(markedIds);
  await saveHostChatSafe();

  const rawText = textFromAny(reply.message).trim() || reply.text;
  const text = cleanGeneratedReply(rawText);
  if (!isMeaningfulReply(text)) throw new Error('酒馆真实 assistant 楼层存在，但正文不可用。');
  debugLog('bridge-done', {
    userMessageId,
    assistantMessageId: reply.id,
    rawLength: rawText.length,
    textLength: text.length,
  });
  return { text, rawText: rawText || text, userMessageId, assistantMessageId: reply.id };
};

const countTableDataRows = (data: any): number => {
  if (!data || typeof data !== 'object') return 0;
  return Object.values(data).reduce((sum: number, sheet: any) => {
    if (!Array.isArray(sheet?.content)) return sum;
    return sum + Math.max(0, sheet.content.length - 1);
  }, 0);
};

const countShujukuWrites = (): number => {
  try {
    const data = getShujukuApi()?.exportTableAsJson?.();
    return countTableDataRows(data);
  } catch(_e) { return 0; }
};

const refreshShujukuSnapshot = () => {
  try {
    shujukuTableSnapshot.value = getShujukuApi()?.exportTableAsJson?.() ?? null;
  } catch(_e) {
    shujukuTableSnapshot.value = null;
  }
};

const recomputeRealWriteCount = () => {
  refreshShujukuSnapshot();
  realWriteCount.value = countShujukuWrites();
};

const cleanGeneratedReply = (value: any): string => {
  let text = textFromAny(value).trim();
  if (!text && value != null) text = String(value).trim();
  const content = extractBlock(text, 'content');
  const message = extractBlock(text, 'message');
  return (content || message || text).trim();
};

const generateSameLayerReply = async (userInput: string): Promise<{ text: string; rawText: string }> => {
  const generate = getHostFunction('generate');
  const generateRaw = getHostFunction('generateRaw');
  let rawResult: any = null;

  if (generate) {
    const beforeLength = getHostChatArray().length;
    debugLog('generate-start', {
      path: 'TavernHelper.generate',
      beforeLength,
      userInputLength: userInput.length,
    });
    try {
      rawResult = await generate.fn.call(generate.thisArg, {
        user_input: userInput,
        should_stream: false,
      });
      const hostReply = getHostReplyAfterGenerate(beforeLength);
      debugLog('generate-return', {
        rawType: typeof rawResult,
        rawLength: textFromAny(rawResult).length,
        hostReplyLength: hostReply.length,
        afterLength: getHostChatArray().length,
      });
      if (!textFromAny(rawResult).trim() && hostReply) rawResult = hostReply;
    } finally {
      await hideTemporaryHostMessages(beforeLength);
    }
  } else if (generateRaw) {
    debugLog('generate-start', { path: 'generateRaw-fallback', reason: 'generate not found' });
    rawResult = await generateRaw.fn.call(generateRaw.thisArg, {
      prompt: [{ role: 'user', content: userInput }],
      should_stream: false,
    });
  } else {
    throw new Error('酒馆 generate/generateRaw 不可用，无法同层生成。');
  }

  const rawText = textFromAny(rawResult).trim() || String(rawResult ?? '').trim();
  const text = cleanGeneratedReply(rawText || String(rawResult ?? ''));
  if (!isMeaningfulReply(text)) throw new Error('酒馆生成完成，但未返回可用正文。');
  debugLog('generate-cleaned', { rawLength: rawText.length, textLength: text.length, textPreview: text.slice(0, 120) });
  return { text, rawText: rawText || text };
};

const runSameLayerShujukuUpdate = async (sourceMessages = messages.value, options: { manual?: boolean } = {}) => {
  const api = getShujukuApi();
  if (typeof api?.triggerUpdate !== 'function') throw new Error('AutoCardUpdaterAPI.triggerUpdate 不可用。');
  const sourceMessageCount = sourceMessages.filter(message => message.role === 'user' || (message.role === 'assistant' && isMeaningfulReply(message.text))).length;
  if (!sourceMessageCount) throw new Error('同层界面没有可填表的消息。');
  if (ENABLE_MANUAL_SAME_LAYER_TABLE_UPDATE) {
    debugLog('table-update-same-layer-disabled', { reason: 'v1.5_uses_host_current_chat_only' });
  }
  debugLog(options.manual ? 'table-update-manual-trigger-start' : 'table-update-host-trigger-start', {
    sameLayerMessageCount: sourceMessageCount,
    mode: 'host-current-chat',
  });
  const result = await api.triggerUpdate();
  await api.refreshDataAndWorldbook?.();
  debugLog(options.manual ? 'table-update-manual-trigger-done' : 'table-update-host-trigger-done', {
    resultPreview: JSON.stringify(result ?? null).slice(0, 800),
  });
  recomputeRealWriteCount();
  await persistSameLayerState();
  return result;
};

const clearShujukuSameLayerData = async () => {
  const api = getShujukuApi();
  if (typeof api?.resetCurrentChatTableData === 'function') {
    const result = await api.resetCurrentChatTableData({ persist: true, clearWorldbook: true, reason: 'same-layer-cleanup' });
    console.info('[testcard] resetCurrentChatTableData result:', result);
    if (result?.ok === true) return;
    console.warn('[testcard] resetCurrentChatTableData failed, fallback to importTableAsJson:', result);
  }
  if (typeof api?.exportTableAsJson === 'function' && typeof api?.importTableAsJson === 'function') {
    const current = api.exportTableAsJson();
    if (current && typeof current === 'object') {
      const empty = Object.fromEntries(Object.entries(current).map(([key, sheet]: [string, any]) => {
        const content = Array.isArray(sheet?.content) && Array.isArray(sheet.content[0]) ? [sheet.content[0]] : [[]];
        return [key, { ...sheet, content }];
      }));
      await api.importTableAsJson(JSON.stringify(empty), { persist: true });
    }
  }
  if (typeof api?.deleteInjectedEntries === 'function') await api.deleteInjectedEntries();
  if (typeof api?.refreshDataAndWorldbook === 'function') await api.refreshDataAndWorldbook();
};

const getLatestCompletedExchangeMessages = (): UiMessage[] => {
  const latestAssistant = [...messages.value].reverse().find(message => message.role === 'assistant' && message.exchangeId);
  if (!latestAssistant?.exchangeId) return [];
  return messages.value.filter(message => message.exchangeId === latestAssistant.exchangeId);
};

// ============================================
// streaming hooks
// ============================================
let streamEventStops: Array<() => void> = [];
let stopSameLayerDomWatch: (() => void) | null = null;
let stopTableUpdateWatch: (() => void) | null = null;

function setupStreamingHooks() {
  const win = getHostWindow() as any;
  if (typeof win.eventOn !== 'function' || !win.iframe_events) return;

  const fully = win.iframe_events.STREAM_TOKEN_RECEIVED_FULLY;
  const ended = win.iframe_events.GENERATION_ENDED;

  if (fully) {
    const stop = win.eventOn(fully, (fullText: string, generationId: string) => {
      if (!generationId?.startsWith('testcard-')) return;
      if (!sendBusy.value) return;
      // Update the streaming message in real-time
      const last = messages.value[messages.value.length - 1];
      if (last?.streaming) {
        const cleaned = cleanGeneratedReply(fullText);
        if (cleaned) {
          last.text = cleaned;
          last.rawText = String(fullText ?? '');
        }
      }
    });
    streamEventStops.push(stop.stop);
  }

  if (ended) {
    const stop = win.eventOn(ended, (text: string, generationId: string) => {
      if (!generationId?.startsWith('testcard-')) return;
      // Finalize streaming
      const last = messages.value[messages.value.length - 1];
      if (last?.streaming) {
        const cleaned = cleanGeneratedReply(text);
        if (cleaned) {
          last.text = cleaned;
        }
        last.rawText = String(text ?? '');
        last.streaming = false;
      }
      streaming.value = false;
    });
    streamEventStops.push(stop.stop);
  }
}

// ============================================
// send
// ============================================
const enqueueTurnGateInput = (input: string) => {
  turnGateQueue.push({ input, queuedAt: Date.now() });
  debugLog('turn-gate-queued', { queueLength: turnGateQueue.length, inputLength: input.length });
};

const runTurnGateExchange = async (input: string) => {
  debugLog('send-start', {
    inputLength: input.length,
    inputPreview: input.slice(0, 120),
    messageCountBefore: messages.value.length,
  });
  lastPersistError.value = '';
  streaming.value = true;

  const exchangeId = crypto.randomUUID();
  const userMessageId = crypto.randomUUID();
  let replyAdded = false;
  messages.value.push({ id: userMessageId, role: 'user', speaker: DEFAULT_PLAYER_NAME, text: input, exchangeId, previewSource: input });
  currentIndex.value = messages.value.length - 1;
  await persistSameLayerState();
  debugLog('send-user-persisted', { exchangeId, userMessageId, messageCount: messages.value.length });

  try {
    const userMessage = messages.value.find(message => message.id === userMessageId);
    if (userMessage) {
      userMessage.planStatus = { state: 'host_hook', reason: 'native_generate_hook' };
    }
    await persistSameLayerState();

    // Pre-push a streaming placeholder
    const assistantId = crypto.randomUUID();
    messages.value.push({
      id: assistantId, role: 'assistant', speaker: DEFAULT_CARD_NAME, text: '', rawText: '', exchangeId, streaming: true,
    });
    currentIndex.value = messages.value.length - 1;

    debugLog('send-before-bridge', { exchangeId, assistantId });
    let earlyPlanningShown = false;
    const reply = await sendThroughTavernBridge(input, exchangeId, {
      onUserMessageCreated: async (hostUserMessageId, hostUser) => {
        const latestUserMessage = messages.value.find(message => message.id === userMessageId);
        applyHostUserPlanningToUiMessage(latestUserMessage, hostUser, hostUserMessageId);
        await persistSameLayerState();
      },
      onPlanningReady: async (hostUserMessageId, hostUser) => {
        const latestUserMessage = messages.value.find(message => message.id === userMessageId);
        applyHostUserPlanningToUiMessage(latestUserMessage, hostUser, hostUserMessageId);
        const userIndex = messages.value.findIndex(message => message.id === userMessageId);
        if (userIndex >= 0) currentIndex.value = userIndex;
        earlyPlanningShown = true;
        await persistSameLayerState();
        showDebugNotice('规划已写回', {
          hostUserMessageId,
          qrfTaskCount: qrfTaskCount(hostUser),
          beforeAssistantDone: true,
        });
      },
    });
    debugLog('send-after-generate', {
      exchangeId,
      earlyPlanningShown,
      textLength: reply.text.length,
      rawLength: reply.rawText.length,
      userMessageId: reply.userMessageId,
      assistantMessageId: reply.assistantMessageId,
      textPreview: reply.text.slice(0, 120),
    });
    showDebugNotice('生成结果检查', {
      hasRecallTag: /<recall\b/i.test(reply.rawText),
      hasSupplementTag: /<supplement\b/i.test(reply.rawText),
      amCodes: reply.rawText.match(/AM\d+/gi)?.slice(0, 20) ?? [],
      rawPreview: reply.rawText.slice(0, 500),
    });

    const assistantMsg = messages.value.find(m => m.id === assistantId);
    if (assistantMsg) {
      assistantMsg.text = reply.text;
      assistantMsg.rawText = reply.rawText;
      assistantMsg.streaming = false;
    }
    const assistantIndex = messages.value.findIndex(message => message.id === assistantId);
    if (assistantIndex >= 0) currentIndex.value = assistantIndex;
    const hostUserAfterBridge = getHostChatArray()[reply.userMessageId];
    const degraded = markPlanningDegradedIfMissing(userMessage, hostUserAfterBridge, reply.userMessageId);
    replyAdded = true;
    streaming.value = false;
    await persistSameLayerState();

    debugLog('send-skip-manual-table-update', {
      exchangeId,
      reason: 'native_generation_chain_should_trigger_shujuku',
      degradedNoQrf: degraded,
    });
    recomputeRealWriteCount();
    showDebugNotice('真实桥接检查', {
      hostUserMessageId: reply.userMessageId,
      hostAssistantMessageId: reply.assistantMessageId,
      planningState: userMessage?.planStatus?.state,
      planningReason: userMessage?.planStatus?.reason,
      realDataRows: realWriteCount.value,
      sheetKeys: Object.keys(shujukuTableSnapshot.value || {}),
      lastPersistError: lastPersistError.value,
    });
  } catch (error: any) {
    lastPersistError.value = error instanceof Error ? error.message : String(error);
    debugLog('send-error', {
      exchangeId,
      replyAdded,
      error: lastPersistError.value,
    });
    if (!replyAdded) messages.value = messages.value.filter(message => message.exchangeId !== exchangeId);
    streaming.value = false;
    await persistSameLayerState();
  } finally {
    debugLog('send-finally', {
      exchangeId,
      messageCount: messages.value.length,
      realWriteCount: realWriteCount.value,
      lastPersistError: lastPersistError.value,
    });
  }
};

const drainTurnGateQueue = async () => {
  if (turnGateDraining || apiBusy.value) return;
  turnGateDraining = true;
  sendBusy.value = true;
  try {
    while (!apiBusy.value && turnGateQueue.length > 0) {
      const item = turnGateQueue.shift();
      if (!item) continue;
      debugLog('turn-gate-drain-next', {
        queuedForMs: Date.now() - item.queuedAt,
        remaining: turnGateQueue.length,
      });
      await runTurnGateExchange(item.input);
    }
  } finally {
    turnGateDraining = false;
    sendBusy.value = turnGateQueue.length > 0;
    if (!turnGateQueue.length) streaming.value = false;
    if (turnGateQueue.length > 0 && !apiBusy.value) void drainTurnGateQueue();
  }
};

const send = async () => {
  const input = draft.value.trim();
  if (!input || apiBusy.value) return;
  draft.value = '';
  enqueueTurnGateInput(input);
  void drainTurnGateQueue();
};

// ============================================
// manual shujuku update
// ============================================
const runApiShujukuUpdate = async () => {
  if (sendBusy.value || apiBusy.value) return;
  lastPersistError.value = '';
  apiBusy.value = true;
  try {
    debugLog('manual-update-start', { latestExchangeMessageCount: getLatestCompletedExchangeMessages().length });
    const result = await runSameLayerShujukuUpdate(getLatestCompletedExchangeMessages(), { manual: true });
    debugLog('manual-update-done', { resultPreview: JSON.stringify(result ?? null).slice(0, 800) });
  } catch (error: any) {
    lastPersistError.value = error instanceof Error ? error.message : String(error);
    debugLog('manual-update-error', { error: lastPersistError.value });
  } finally {
    apiBusy.value = false;
  }
};

// ============================================
// cleanup
// ============================================
const cleanupSameLayerFloors = async () => {
  if (sendBusy.value || apiBusy.value) return;
  lastPersistError.value = '';
  apiBusy.value = true;
  try {
    // 1. 清理 localStorage
    try {
      const keysToRemove: string[] = [];
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('__testcard_messages')) keysToRemove.push(key);
      }
      if (keysToRemove.length) {
        keysToRemove.forEach(k => localStorage.removeItem(k));
        lastPersistError.value = '已清除 ' + keysToRemove.length + ' 个 localStorage key。';
      }
    } catch(_e){}

    // 2. 清理桥数据
    try {
      const st = getHostSillyTavern();
      const BRIDGE_FIELD = 'TavernDB_ACU_SameLayerBridge';
      const BRIDGE_OWNER_FIELD = BRIDGE_FIELD + '__chatId';
      if (st?.chatMetadata) {
        delete st.chatMetadata[BRIDGE_FIELD];
        delete st.chatMetadata[BRIDGE_OWNER_FIELD];
      }
      if (Array.isArray(st?.chat) && st.chat[0]) {
        delete st.chat[0][BRIDGE_FIELD];
        delete st.chat[0][BRIDGE_OWNER_FIELD];
      }
      if (typeof st?.updateChatMetadata === 'function') {
        await st.updateChatMetadata({ [BRIDGE_FIELD]: undefined, [BRIDGE_OWNER_FIELD]: undefined }, false);
      }
      if (typeof st?.saveChat === 'function') await st.saveChat();
    } catch(_e){}

    // 3. 扫描并删除带同层桥标记的楼层。清理按钮是显式重置测试现场，
    // 带 ACU storageFrame 的同层 assistant 桥楼也必须删除，否则旧填表日志会继续参与调度。
    const getter = getHostFunction('getChatMessages');
    if (getter) {
      const raw: any[] = getter.fn.call(getter.thisArg, '0-{{lastMessageId}}');
      let chat = Array.isArray(raw) && raw.length ? raw : null;
      if (!chat) {
        const st2 = getHostSillyTavern();
        if (Array.isArray(st2?.chat) && st2.chat.length) chat = st2.chat;
      }
      if (chat) {
        const targetIds: number[] = [];
        for (const m of chat) {
          if (typeof m.message_id !== 'number') continue;
          if (isSameLayerBridgeMarkedMessage(m, m.message_id) && !targetIds.includes(m.message_id)) targetIds.push(m.message_id);
        }
        if (targetIds.length) {
          const deleter = getHostFunction('deleteChatMessages');
          if (deleter) {
            await deleter.fn.call(deleter.thisArg, targetIds, { refresh: 'all' });
            const prev = lastPersistError.value || '';
            lastPersistError.value = (prev ? prev + '；' : '') + '已删除 ' + targetIds.length + ' 个楼层。';
          }
        }
      }
    }

    try { await clearShujukuSameLayerData(); } catch(error) {
      console.warn('[testcard] clear shujuku data failed:', error);
    }

    // 4. 清空本地 UI 消息
    const storeKey = getSameLayerStoreKey();
    pushWelcomeMessage();
    try {
      localStorage.removeItem(LS_KEY);
      localStorage.removeItem(getLocalKey());
    } catch(_e){}
    try { await deleteSameLayerDb(storeKey); } catch(_e){}
    recomputeRealWriteCount();
    const msg = lastPersistError.value || '清理完成。';
    lastPersistError.value = msg;
  } catch (error: any) {
    lastPersistError.value = error instanceof Error ? error.message : String(error);
  } finally {
    apiBusy.value = false;
  }
};

// ============================================
// lifecycle
// ============================================
onMounted(async () => {
  primeSameLayerHostHideBeforeMount();
  stopSameLayerDomWatch = watchSameLayerDom();

  if (!(await restoreSameLayerState())) {
    pushWelcomeMessage();
  }
  await persistKnownSameLayerHiddenState();

  setupStreamingHooks();

  try {
    const api = getShujukuApi();
    if (typeof api?.registerTableUpdateCallback === 'function') {
      const onTableUpdate = () => recomputeRealWriteCount();
      api.registerTableUpdateCallback(onTableUpdate);
      stopTableUpdateWatch = () => api.unregisterTableUpdateCallback?.(onTableUpdate);
    }
  } catch(_e) {}

  // Debug
  const win = window as any;
  win.__testcard_state = { messages, realWriteCount, lastPersistError, debugNotice, shujukuTableSnapshot };
  win.__testcard_debug = {
    persistSameLayerState,
    restoreSameLayerState,
    refreshShujukuSnapshot,
    generateSameLayerReply,
    sendThroughTavernBridge,
    waitForTavernReply,
    findReplyFromChat,
    findHostBridgePairs,
    getSameLayerHiddenIds,
    persistKnownSameLayerHiddenState,
    restoreFromHostBridgeMessages,
    markBridgeMessages,
    runSameLayerShujukuUpdate,
  };
  win.__testcard_render_game_to_text = () => JSON.stringify({
    note: 'testcard paper-workspace',
    messageCount: messages.value.length,
    messages: messages.value.map(message => ({ role: message.role, speaker: message.speaker, text: message.text })),
    realWriteCount: realWriteCount.value,
  });
});

onUnmounted(() => {
  stopSameLayerDomWatch?.();
  stopSameLayerDomWatch = null;
  stopTableUpdateWatch?.();
  stopTableUpdateWatch = null;
  streamEventStops.forEach(stop => stop());
  streamEventStops = [];
});
</script>

<style scoped lang="scss">
@import url('https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@400;700;900&family=Klee+One:wght@400;600&family=Yuji+Syuku&display=swap');

.TestCardSameLayerHost {
  all: initial;
}
.TestCardSameLayerHost * {
  box-sizing: border-box;
}

.paper-workspace {
  color-scheme: light;

  /* ── 手帐纸面 ── */
  --journal-cream: #faf5ec;
  --journal-warm: #f3ead8;
  --journal-kraft: #e8dcc8;
  --journal-edge: #d9ccb4;

  /* ── 点阵 ── */
  --dot-color: rgba(158, 143, 120, 0.22);
  --dot-size: 1.6px;
  --dot-gap: 24px;

  /* ── 墨水 ── */
  --ink-dark: #3a3028;
  --ink-soft: #7d6f5e;
  --ink-faint: #b0a08a;
  --ink-system: #b85c6e;
  --ink-user: #3d7a8a;
  --ink-assistant: #6b4e9e;

  /* ── 可切换纸面 ── */
  --paper-bg-start: var(--journal-cream);
  --paper-bg-end: var(--journal-warm);
  --paper-surface: rgba(255, 252, 245, 0.7);
  --paper-surface-soft: rgba(255, 253, 247, 0.65);
  --paper-surface-strong: rgba(255, 252, 245, 0.94);
  --paper-input-bg: transparent;
  --paper-line: rgba(180, 160, 130, 0.22);
  --paper-line-strong: rgba(180, 160, 130, 0.4);
  --paper-scroll: rgba(180, 160, 130, 0.4);
  --paper-shadow: rgba(80, 60, 30, 0.12);
  --paper-shadow-soft: rgba(80, 60, 30, 0.08);
  --paper-gloss: rgba(255, 255, 255, 0.18);

  /* ── 和纸胶带 ── */
  --washi-pink: #f2b5c4;
  --washi-mint: #a8dbc5;
  --washi-lavender: #c9b8e8;
  --washi-butter: #f0dfa0;
  --washi-peach: #f5c4a1;
  --washi-sky: #a8cfe8;

  /* ── 标签 ── */
  --tag-bg: rgba(107, 78, 158, 0.08);
  --tag-border: rgba(107, 78, 158, 0.18);

  /* ── 布局 ── */
  --line-h: 28px;
  --radius-soft: 14px;
  --radius-card: 18px;
  --radius-sticker: 22px;
  --reader-body-height: clamp(300px, 58vw, 560px);
  --reader-content-max: min(1080px, calc(100vw - 80px));
  --reader-preview-max: min(1040px, calc(100vw - 100px));
  --reader-font-size: 1rem;
  --reader-line-height: 1.7;
}

.paper-workspace,
.paper-workspace * {
  box-sizing: border-box;
}

.paper-workspace {
  all: initial;
  box-sizing: border-box;
  color-scheme: light;
  display: block;
  position: relative;
  min-height: 400px;
  padding: 28px 28px 48px 44px;
  overflow: hidden;
  border-radius: 6px 18px 18px 6px;
  background:
    radial-gradient(circle, var(--dot-color) var(--dot-size), transparent var(--dot-size)) 12px 12px / var(--dot-gap) var(--dot-gap),
    linear-gradient(180deg, var(--paper-bg-start) 0%, var(--paper-bg-end) 100%);
  box-shadow:
    -4px 0 0 var(--journal-edge),
    -7px 0 0 var(--journal-kraft),
    0 8px 32px var(--paper-shadow),
    0 2px 8px var(--paper-shadow-soft);
  border-left: 3px solid var(--washi-peach);
  color: var(--ink-dark);
  font-family: 'Klee One', 'Zen Maru Gothic', 'PingFang SC', 'Microsoft YaHei', serif;
  font-size: 16px;
  line-height: 1.5;
}

/* ── 护眼 ── */
.paper-workspace.paper-theme--eye-care {
  color-scheme: light;
  --journal-cream: #eef3df;
  --journal-warm: #e3ead2;
  --journal-kraft: #d7dfc3;
  --journal-edge: #c7d0af;
  --paper-bg-start: #eef3df;
  --paper-bg-end: #dfe8ce;
  --paper-surface: rgba(250, 255, 238, 0.64);
  --paper-surface-soft: rgba(247, 253, 235, 0.72);
  --paper-surface-strong: rgba(250, 255, 238, 0.94);
  --paper-input-bg: rgba(250, 255, 238, 0.28);
  --paper-line: rgba(114, 139, 98, 0.24);
  --paper-line-strong: rgba(92, 121, 80, 0.42);
  --paper-scroll: rgba(91, 119, 78, 0.38);
  --paper-shadow: rgba(46, 75, 42, 0.12);
  --paper-shadow-soft: rgba(46, 75, 42, 0.08);
  --paper-gloss: rgba(255, 255, 245, 0.14);
  --dot-color: rgba(92, 121, 80, 0.18);
  --ink-dark: #283323;
  --ink-soft: #58664b;
  --ink-faint: #879678;
  --ink-user: #2f746b;
  --ink-assistant: #596c3c;
  --washi-lavender: #8dab76;
  --washi-mint: #8fc2a1;
  --washi-peach: #c8b978;
  --tag-bg: rgba(89, 108, 60, 0.1);
  --tag-border: rgba(89, 108, 60, 0.22);
}

/* ── 夜读 ── */
.paper-workspace.paper-theme--night {
  color-scheme: dark;
  --journal-cream: #20242a;
  --journal-warm: #171b20;
  --journal-kraft: #30323a;
  --journal-edge: #24272f;
  --paper-bg-start: #22262d;
  --paper-bg-end: #171b20;
  --paper-surface: rgba(43, 48, 56, 0.74);
  --paper-surface-soft: rgba(34, 39, 46, 0.78);
  --paper-surface-strong: rgba(52, 58, 68, 0.94);
  --paper-input-bg: rgba(17, 20, 25, 0.28);
  --paper-line: rgba(189, 181, 152, 0.2);
  --paper-line-strong: rgba(205, 197, 165, 0.38);
  --paper-scroll: rgba(205, 197, 165, 0.32);
  --paper-shadow: rgba(0, 0, 0, 0.24);
  --paper-shadow-soft: rgba(0, 0, 0, 0.16);
  --paper-gloss: rgba(255, 255, 255, 0.06);
  --dot-color: rgba(205, 197, 165, 0.13);
  --ink-dark: #e8dfc9;
  --ink-soft: #bdb292;
  --ink-faint: #887f68;
  --ink-system: #e18ba0;
  --ink-user: #8ccbd4;
  --ink-assistant: #bea7ec;
  --washi-pink: #9b5266;
  --washi-mint: #598a78;
  --washi-lavender: #74649c;
  --washi-butter: #95864f;
  --washi-peach: #9b7158;
  --washi-sky: #547b92;
  --tag-bg: rgba(190, 167, 236, 0.13);
  --tag-border: rgba(190, 167, 236, 0.28);
}

/* 装订线 */
.paper-workspace::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 24px;
  background: repeating-linear-gradient(
    180deg,
    transparent 0 14px,
    var(--journal-edge) 14px 15px,
    transparent 15px 16px
  );
  border-right: 1.5px dashed var(--paper-line-strong);
  pointer-events: none;
}

.paper-workspace::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, var(--paper-gloss) 0%, transparent 30%);
  pointer-events: none;
}

/* 和纸胶带 */
.washi-strip {
  position: absolute;
  z-index: 2;
  pointer-events: none;
}
.washi-strip--top {
  top: -6px;
  right: 40px;
  width: 100px;
  height: 22px;
  background: var(--washi-pink);
  opacity: 0.55;
  transform: rotate(-2deg);
  border-radius: 2px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}
.washi-strip--side {
  top: 50px;
  left: -8px;
  width: 24px;
  height: 80px;
  background: var(--washi-mint);
  opacity: 0.5;
  transform: rotate(1deg);
  border-radius: 2px;
}

/* 日期头部 */
.journal-header {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
  padding-bottom: 14px;
}
.journal-header::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: repeating-linear-gradient(90deg, var(--washi-lavender) 0 6px, transparent 6px 10px);
  opacity: 0.6;
}
.journal-header__actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}
.journal-date-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.journal-weekday {
  font-family: 'Yuji Syuku', serif;
  font-size: 0.82rem;
  color: var(--ink-faint);
  letter-spacing: 0.12em;
}
.journal-date {
  font-family: 'Zen Maru Gothic', sans-serif;
  font-size: 2rem;
  font-weight: 900;
  line-height: 1.1;
  color: var(--ink-dark);
  letter-spacing: -0.02em;
}
.journal-date small {
  font-size: 0.48em;
  font-weight: 400;
  color: var(--ink-soft);
  margin-left: 6px;
  vertical-align: middle;
}
.journal-location {
  font-size: 0.88rem;
  color: var(--ink-soft);
  margin-top: 2px;
}
.journal-sticker {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-assistant);
  background: var(--tag-bg);
  border: 1.5px dashed var(--tag-border);
  transform: rotate(2deg);
}

/* 全屏按钮 */
.paper-fullscreen-btn {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  cursor: pointer;
  color: var(--ink-soft);
  background: var(--paper-surface);
  border: 1.5px solid var(--paper-line);
  box-shadow: 0 4px 12px var(--paper-shadow-soft);
  transition: background 0.15s ease, color 0.15s ease;
}
.paper-fullscreen-btn:hover,
.paper-fullscreen-btn.is-active {
  color: var(--ink-assistant);
  background: var(--paper-surface-strong);
}
.paper-fullscreen-btn__icon {
  position: relative;
  width: 16px;
  height: 16px;
  display: block;
}
.paper-fullscreen-btn__icon span {
  position: absolute;
  width: 6px;
  height: 6px;
  border-color: currentColor;
  border-style: solid;
}
.paper-fullscreen-btn__icon span:nth-child(1) { top: 0; left: 0; border-width: 2px 0 0 2px; }
.paper-fullscreen-btn__icon span:nth-child(2) { top: 0; right: 0; border-width: 2px 2px 0 0; }
.paper-fullscreen-btn__icon span:nth-child(3) { bottom: 0; right: 0; border-width: 0 2px 2px 0; }
.paper-fullscreen-btn__icon span:nth-child(4) { bottom: 0; left: 0; border-width: 0 0 2px 2px; }

/* 主题切换 */
.paper-theme-switch {
  position: relative;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: -6px 0 14px;
  padding: 4px;
  border: 1px solid var(--paper-line);
  border-radius: 999px;
  background: var(--paper-surface);
  box-shadow: 0 4px 12px var(--paper-shadow-soft), inset 0 1px 0 rgba(255,255,255,0.32);
}
.paper-theme-switch__btn {
  min-width: 40px;
  min-height: 26px;
  border-radius: 999px;
  padding: 0 10px;
  color: var(--ink-soft);
  background: transparent;
  font-size: 0.76rem;
  font-weight: 800;
  line-height: 26px;
  cursor: pointer;
  border: 0;
}
.paper-theme-switch__btn:hover {
  color: var(--ink-dark);
  background: var(--paper-surface-soft);
}
.paper-theme-switch__btn.is-active {
  color: #fff;
  background: var(--ink-assistant);
  box-shadow: 0 3px 10px rgba(60, 42, 16, 0.14);
}

/* 标签 */
.section-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.section-tab__label {
  display: inline-block;
  padding: 4px 14px;
  border-radius: 12px 12px 4px 4px;
  font-size: 0.86rem;
  font-weight: 700;
  color: #fff;
  background: var(--washi-lavender);
  box-shadow: 0 2px 6px rgba(160, 130, 200, 0.18);
}
.section-tab__status {
  font-size: 0.76rem;
  color: var(--ink-faint);
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.04);
}

/* ── 阅读器 ── */
.paper-reader {
  position: relative;
  min-height: 200px;
  padding: 0 0 12px;
}
.paper-reader__lane {
  position: relative;
  display: flex;
  align-items: flex-start;
  min-height: 36px;
}
.paper-reader__lane--top { padding-top: 0; }
.paper-reader__lane--bottom { margin-top: -2px; }
.paper-reader__lane:has(.reader-preview--ghost) { min-height: 10px; }

.reader-preview {
  width: min(100%, 1040px);
  margin-left: 12px;
  padding: 8px 14px;
  border: 1.5px solid var(--paper-line);
  border-radius: var(--radius-soft);
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  text-align: left;
  cursor: pointer;
  color: var(--ink-faint);
  background: var(--paper-surface);
  backdrop-filter: blur(4px);
  transition: transform 0.15s ease, opacity 0.15s ease;
}
.reader-preview:hover { background: var(--paper-surface-strong); }
.reader-preview--before { transform: translateY(4px) scale(0.98); opacity: 0.55; }
.reader-preview--after { transform: translateY(-4px) scale(0.98); opacity: 0.6; }
.reader-preview--ghost { visibility: hidden; }
.reader-preview__index {
  font-family: 'Zen Maru Gothic', sans-serif;
  font-size: 0.86rem;
  font-weight: 900;
  color: var(--ink-faint);
}
.reader-preview__speaker {
  font-weight: 700;
  font-size: 0.86rem;
}
.reader-preview__text {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.84rem;
}

.reader-card {
  position: relative;
  width: min(100%, var(--reader-content-max, 1080px));
  margin: 4px auto;
  padding: 0 4px 0 16px;
  background: transparent;
}
.reader-card__chrome {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 26px;
  padding-bottom: 4px;
}
.reader-card__hint-group {
  display: flex;
  align-items: center;
  min-width: 100px;
}
.reader-card__hint-group--right {
  margin-left: auto;
  justify-content: flex-end;
}
.reader-card__hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 0.82rem;
  line-height: 1;
  border: 1px dashed var(--paper-line);
  background: var(--paper-surface);
  color: var(--ink-faint);
  cursor: pointer;
}
.reader-card__hint.is-active { color: var(--ink-soft); border-color: var(--paper-line-strong); }
.reader-card__hint.is-disabled { opacity: 0.46; cursor: default; }
.reader-card__hint-icon { font-weight: 900; }
.reader-card__hint-label { letter-spacing: 0.04em; }
.reader-card__index {
  font-family: 'Zen Maru Gothic', sans-serif;
  font-size: 0.9rem;
  font-weight: 900;
  color: var(--ink-faint);
  flex-shrink: 0;
}
.reader-card__streaming {
  font-size: 0.76rem;
  color: var(--ink-faint);
  font-style: italic;
}
.reader-card--assistant .reader-card__index { color: var(--ink-assistant); opacity: 0.6; }
.reader-card--user .reader-card__index { color: var(--ink-user); opacity: 0.6; }

.reader-card--assistant .reader-card__chrome::before {
  content: '';
  position: absolute;
  left: -14px;
  top: 50%;
  transform: translateY(-50%);
  width: 5px;
  height: 20px;
  border-radius: 3px;
  background: var(--washi-lavender);
}
.reader-card--user .reader-card__chrome::before {
  content: '';
  position: absolute;
  left: -14px;
  top: 50%;
  transform: translateY(-50%);
  width: 5px;
  height: 20px;
  border-radius: 3px;
  background: var(--washi-sky);
}
.reader-card--system .reader-card__chrome::before {
  content: '';
  position: absolute;
  left: -14px;
  top: 50%;
  transform: translateY(-50%);
  width: 5px;
  height: 20px;
  border-radius: 3px;
  background: var(--washi-pink);
}

.reader-card__body {
  position: relative;
  height: var(--reader-body-height);
  min-height: 100px;
  padding: 6px 6px 10px 4px;
  border-top: 1px dashed var(--paper-line);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--paper-scroll) transparent;
}
.reader-card__body::-webkit-scrollbar { width: 4px; }
.reader-card__body::-webkit-scrollbar-thumb { border-radius: 999px; background: var(--paper-scroll); }

.reader-card__text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: 'Klee One', serif;
  font-size: var(--reader-font-size, 1rem);
  line-height: var(--reader-line-height, 1.7);
  color: var(--ink-dark);
}

.reader-options {
  margin: 14px 0 0;
  padding: 0;
}
.reader-options__list {
  display: grid;
  gap: 8px;
  grid-template-columns: 1fr 1fr;
}
.reader-options__item {
  position: relative;
  min-height: 34px;
  padding: 6px 12px;
  border: 1.5px solid rgba(124, 108, 168, 0.28);
  border-radius: 16px;
  background: linear-gradient(135deg, rgba(255, 251, 248, 0.92) 0%, rgba(252, 247, 255, 0.88) 100%);
  box-shadow: 0 2px 8px rgba(124, 108, 168, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.6);
  font: inherit;
  font-size: 0.8rem;
  line-height: 1.3;
  color: #5a4a6a;
  text-align: center;
  cursor: pointer;
  word-break: break-word;
  white-space: pre-wrap;
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}
.reader-options__item:hover {
  border-color: rgba(124, 108, 168, 0.48);
  background: linear-gradient(135deg, rgba(255, 253, 250, 0.98) 0%, rgba(254, 250, 255, 0.95) 100%);
  box-shadow: 0 4px 14px rgba(124, 108, 168, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.75);
  transform: translateY(-1px);
}
.reader-options__item:active {
  transform: translateY(0) scale(0.98);
}

/* ── 当归 ── */
.DangGui {
  width: min(100%, 420px);
  background: #fbfaf5;
  border: 1px solid #ded5c6;
  box-shadow: 0 1px 0 rgba(30, 24, 18, .04);
  color: #242018;
  font-family: "Noto Serif SC", "Songti SC", serif;
  font-size: 15px;
}
.DangGui__head,
.DangGui__row,
.DangGui__foot {
  display: flex;
  align-items: center;
  min-height: 40px;
  padding: 0 16px;
  border-bottom: 1px solid #ded5c6;
}
.DangGui__head { gap: 12px; color: #7c756d; }
.DangGui__seal {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border: 1px solid #bda898;
  font-size: 14px;
}
.DangGui__title { font-size: 16px; }
.DangGui__actions { margin-left: auto; font-size: 12px; white-space: nowrap; }
.DangGui__main { min-height: 64px; padding: 18px 16px 14px; color: #332c24; font-size: 16px; line-height: 1.7; overflow-wrap: anywhere; white-space: pre-wrap; }
.DangGui__row { gap: 16px; color: #8f8880; font-size: 14px; }
.DangGui__branch > summary { cursor: pointer; list-style: none; }
.DangGui__branch > summary::-webkit-details-marker { display: none; }
.DangGui__row b { color: #947b68; font-weight: 400; }
.DangGui__play { margin-left: auto; transition: transform .12s ease; }
.DangGui__branch[open] .DangGui__play { transform: rotate(90deg); }
.DangGui__detail { padding: 10px 16px 12px; border-bottom: 1px solid #ded5c6; color: #73685d; font-size: 13px; line-height: 1.5; }
.DangGui__detail span { display: block; overflow-wrap: anywhere; }
.DangGui__empty { color: #a0978e; }
.DangGui__foot { justify-content: space-between; border-bottom: 0; color: #9a9289; font-size: 13px; }

/* ── 错误 ── */
.reader-error {
  margin: 8px 0;
  padding: 8px 12px;
  background: rgba(180, 35, 24, 0.08);
  border: 1px solid rgba(180, 35, 24, 0.2);
  border-radius: 8px;
  color: #b42318;
  font-size: 13px;
}

.reader-debug {
  margin: 8px 0;
  padding: 8px 12px;
  background: rgba(89, 138, 120, 0.1);
  border: 1px solid rgba(89, 138, 120, 0.24);
  border-radius: 8px;
  color: var(--ink-soft);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* ── 作曲栏 ── */
.paper-composer-card {
  margin-top: 12px;
  padding: 16px 18px 18px;
  border-radius: var(--radius-card);
  background: var(--paper-surface-strong);
  backdrop-filter: blur(10px);
  box-shadow:
    0 0 0 1px var(--paper-line),
    0 8px 28px var(--paper-shadow-soft);
  border: 0;
}
.paper-composer-card__label {
  display: block;
  margin-bottom: 8px;
  font-family: 'Zen Maru Gothic', sans-serif;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-faint);
  letter-spacing: 0.06em;
}
.composer-input {
  display: block;
  width: 100%;
  min-height: 64px;
  max-height: 200px;
  box-sizing: border-box;
  resize: vertical;
  padding: 10px 12px;
  border: 1.5px solid var(--paper-line);
  border-radius: 12px;
  color: var(--ink-dark);
  background: var(--paper-input-bg);
  font-family: 'Klee One', 'PingFang SC', serif;
  font-size: 0.96rem;
  line-height: 1.6;
}
.composer-input:focus {
  outline: none;
  border-color: var(--washi-lavender);
  box-shadow: 0 0 0 3px rgba(201, 184, 232, 0.24);
}
.composer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.send-btn {
  flex: 0 0 auto;
  padding: 8px 28px;
  border-radius: 999px;
  color: #fff;
  background: var(--ink-assistant);
  font-family: 'Zen Maru Gothic', sans-serif;
  font-size: 0.92rem;
  font-weight: 700;
  border: 0;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(107, 78, 158, 0.22);
  transition: all 0.15s ease;
}
.send-btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
.send-btn:disabled { opacity: 0.5; cursor: wait; filter: none; transform: none; }

.composer-btn {
  flex: 0 0 auto;
  padding: 8px 14px;
  border-radius: 8px;
  color: var(--ink-soft);
  background: var(--paper-surface);
  border: 1.5px solid var(--paper-line);
  font-family: inherit;
  font-size: 0.84rem;
  cursor: pointer;
}
.composer-btn:hover { background: var(--paper-surface-strong); }
.composer-btn:disabled { opacity: 0.5; cursor: wait; }

.composer-btn--danger {
  color: #b42318;
  border-color: rgba(180, 35, 24, 0.3);
}

/* 全屏 */
.paper-workspace.is-paper-fullscreen {
  --reader-body-height: clamp(340px, 62vw, 760px);
  --reader-content-max: min(1400px, calc(100vw - 60px));
  --reader-preview-max: min(1360px, calc(100vw - 70px));
  --reader-font-size: clamp(1rem, 0.96rem + 0.3vw, 1.12rem);
  --reader-line-height: 1.78;
  position: relative;
  z-index: 1;
  width: 100%;
  min-height: 640px;
  border-radius: 0;
  padding: clamp(14px, 3vw, 24px) clamp(16px, 2.5vw, 40px) clamp(20px, 4vw, 36px) clamp(28px, 3vw, 48px);
  box-shadow: none;
  border-left-width: 4px;
}
.paper-workspace.is-paper-fullscreen .reader-card {
  width: 100%;
  max-width: var(--reader-content-max);
  margin-left: auto;
  margin-right: auto;
}
.paper-workspace.is-paper-fullscreen .reader-preview {
  max-width: var(--reader-preview-max);
  margin-left: auto;
  margin-right: auto;
}
.paper-workspace.is-paper-fullscreen .reader-card__text {
  font-size: var(--reader-font-size, 1rem);
  line-height: var(--reader-line-height, 1.78);
}
.paper-workspace.is-paper-fullscreen .reader-card__body {
  height: var(--reader-body-height);
}

@media (max-width: 980px) {
  .paper-workspace {
    --reader-body-height: clamp(300px, 62vw, 540px);
    padding: 28px 24px 48px 48px;
  }

  .journal-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .reader-preview,
  .reader-card {
    margin-left: 0;
  }

  .composer-actions {
    flex-wrap: wrap;
  }
}

@media (max-width: 720px) {
  .paper-workspace {
    --dot-gap: 20px;
    --reader-body-height: clamp(280px, 76vw, 500px);
    min-height: 0;
    padding: 14px 12px 28px 32px;
    border-radius: 4px 14px 14px 4px;
  }

  .paper-workspace.is-paper-fullscreen {
    --reader-body-height: clamp(300px, 82vw, 560px);
    --reader-content-max: calc(100vw - clamp(20px, 5vw, 60px));
    --reader-preview-max: calc(100vw - clamp(24px, 6vw, 70px));
    min-height: 0;
    padding: clamp(12px, 3vw, 18px) clamp(10px, 3vw, 16px) clamp(20px, 4vw, 28px) clamp(28px, 4vw, 36px);
  }

  .paper-workspace::before {
    width: 20px;
  }

  .washi-strip--top {
    width: 80px;
    height: 20px;
    right: 20px;
  }

  .washi-strip--side {
    display: none;
  }

  .journal-header {
    gap: 8px;
    margin-bottom: 12px;
    padding-bottom: 10px;
  }

  .journal-date {
    font-size: 1.5rem;
    letter-spacing: 0;
  }

  .journal-location {
    font-size: 0.82rem;
  }

  .journal-sticker {
    padding: 4px 10px;
    font-size: 0.76rem;
  }

  .section-tab {
    margin-bottom: 6px;
  }

  .section-tab__label {
    padding: 3px 12px;
    font-size: 0.78rem;
  }

  .section-tab__status {
    padding: 2px 8px;
    font-size: 0.7rem;
  }

  .paper-reader {
    min-height: 0;
    padding-bottom: 6px;
  }

  .paper-reader__lane {
    min-height: 24px;
  }

  .paper-reader__lane:has(.reader-preview--ghost) {
    min-height: 4px;
  }

  .reader-preview {
    grid-template-columns: 24px minmax(0, 1fr);
    gap: 6px;
    padding: 5px 8px;
  }

  .reader-preview__index,
  .reader-preview__speaker,
  .reader-preview__text {
    font-size: 0.76rem;
  }

  .reader-card {
    margin: 2px auto;
    padding: 0 2px 0 8px;
  }

  .reader-card__chrome {
    gap: 6px;
    min-height: 22px;
    padding-bottom: 2px;
  }

  .reader-card__hint-group {
    min-width: 34px;
  }

  .reader-card__hint {
    justify-content: center;
    width: 28px;
    height: 24px;
    padding: 0;
    font-size: 0.72rem;
  }

  .reader-card__hint-label {
    display: none;
  }

  .reader-card__body {
    padding: 6px 4px 8px 0;
  }

  .reader-card__text,
  .composer-input {
    font-size: 0.94rem;
  }

  .reader-options__list {
    grid-template-columns: 1fr;
  }

  .reader-card__text {
    line-height: 1.68;
  }

  .DangGui {
    font-size: 14px;
  }

  .DangGui__head,
  .DangGui__row,
  .DangGui__foot {
    padding: 0 10px;
  }

  .DangGui__main {
    padding: 14px 10px 12px;
    font-size: 15px;
  }

  .paper-composer-card {
    padding: 12px;
  }

  .composer-input {
    line-height: 1.7;
  }
}

@media (max-width: 480px) {
  .paper-workspace {
    --reader-content-max: calc(100vw - 30px);
    --reader-preview-max: calc(100vw - 34px);
    padding: 12px 10px 24px 28px;
  }

  .composer-actions {
    align-items: stretch;
  }

  .send-btn,
  .composer-btn {
    flex: 1 1 auto;
  }
}
</style>
