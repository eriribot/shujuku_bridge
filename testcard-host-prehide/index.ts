const TESTCARD_HOST_PREHIDE_STYLE_ID = 'testcard-host-prehide-style';
const TESTCARD_HOST_PREHIDE_CLASS = 'testcard-host-prehide';
const TESTCARD_HOST_PREHIDE_KEY = '__testcard_host_prehide';
const TESTCARD_HOST_PREHIDE_LOG_KEY = '__testcard_host_prehide_log';
const TESTCARD_ACTIVE_ATTR = 'data-testcard-host-prehide';
const MAX_LOG_ENTRIES = 160;

type HostMessage = {
  message_id?: number | string;
  is_hidden?: boolean;
  is_system?: boolean;
  deleted?: boolean;
  extra?: Record<string, any>;
};

const getHostWindow = (): Window & Record<string, any> => {
  try {
    return window.parent && window.parent !== window ? window.parent as Window & Record<string, any> : window as Window & Record<string, any>;
  } catch (_e) {
    return window as Window & Record<string, any>;
  }
};

const getHostChat = (): HostMessage[] => {
  const hostWindow = getHostWindow();
  try {
    const chat = hostWindow.SillyTavern?.getContext?.()?.chat ?? hostWindow.SillyTavern?.chat ?? [];
    return Array.isArray(chat) ? chat : [];
  } catch (_e) {
    return [];
  }
};

const getMessageId = (message: HostMessage, fallback: number): number => {
  const value = Number(message?.message_id ?? fallback);
  return Number.isFinite(value) ? value : fallback;
};

const getExtra = (message: HostMessage): Record<string, any> => (
  message?.extra && typeof message.extra === 'object' ? message.extra : {}
);

const isTestcardRelatedMessage = (message: HostMessage): boolean => {
  const extra = getExtra(message);
  const storeKey = String(extra._acu_true_same_layer_store_key ?? extra._acu_same_layer_store_key ?? '');
  return extra._testcard_same_layer_host === true || storeKey.startsWith('testcard:');
};

const isTestcardHostMessage = (message: HostMessage): boolean => getExtra(message)._testcard_same_layer_host === true;

const isBridgeMessage = (message: HostMessage, messageId: number, currentHostIds: Set<number>): boolean => {
  if (!Number.isFinite(messageId) || currentHostIds.has(messageId)) return false;
  if (message?.deleted === true || message?.is_system === true) return false;
  const extra = getExtra(message);
  if (extra._testcard_same_layer_host === true) return false;
  return (
    extra._acu_true_same_layer === true ||
    extra._acu_same_layer === true ||
    Boolean(extra._acu_true_same_layer_exchange_id) ||
    Boolean(extra._acu_same_layer_exchange_id) ||
    String(extra._acu_true_same_layer_store_key ?? extra._acu_same_layer_store_key ?? '').startsWith('testcard:') ||
    message?.is_hidden === true
  );
};

const isTestcardSameLayerChat = (): boolean => getHostChat().some(isTestcardRelatedMessage);

const getTestcardHostIds = (): Set<number> => {
  const ids = new Set<number>();
  getHostChat().forEach((message, index) => {
    const messageId = getMessageId(message, index);
    if (isTestcardHostMessage(message)) ids.add(messageId);
  });
  return ids;
};

const getBridgeIds = (): number[] => {
  const hostIds = getTestcardHostIds();
  const ids = new Set<number>();
  getHostChat().forEach((message, index) => {
    const messageId = getMessageId(message, index);
    if (isBridgeMessage(message, messageId, hostIds)) ids.add(messageId);
  });
  return [...ids].sort((a, b) => a - b);
};

const buildCss = (ids: number[]): string => {
  const dynamic = ids.length
    ? `${ids.map(id => `#chat.${TESTCARD_HOST_PREHIDE_CLASS} .mes[mesid="${id}"]`).join(',\n')} {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }`
    : '';
  return `
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"])[data-acu-same-layer-hidden="true"],
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"]).acu-same-layer-hidden,
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"])[hidden].acu-same-layer-hidden,
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"])[is_hidden="true"],
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"])[data-is-hidden="true"],
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"]).mes_hidden,
    #chat.${TESTCARD_HOST_PREHIDE_CLASS}[${TESTCARD_ACTIVE_ATTR}="true"] > .mes:not([data-testcard-true-same-layer="true"]).hidden {
      display: none !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }

    ${dynamic}
  `;
};

const ensureStyle = (doc: Document, ids: number[]) => {
  let style = doc.getElementById(TESTCARD_HOST_PREHIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = TESTCARD_HOST_PREHIDE_STYLE_ID;
    (doc.head || doc.documentElement).appendChild(style);
  }
  style.textContent = buildCss(ids);
};

const isVisible = (el: Element | null): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  const style = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) !== 0 && rect.width > 0 && rect.height > 0;
};

const writeFlightLog = (stage: string, ids: number[]) => {
  const hostWindow = getHostWindow();
  const doc = hostWindow.document;
  try {
    const entry = {
      stage,
      t: Math.round(performance.now() * 10) / 10,
      active: isTestcardSameLayerChat(),
      chatLength: getHostChat().length,
      bridgeIds: ids,
      visibleBridgeIds: ids.filter(id => isVisible(doc.querySelector(`.mes[mesid="${id}"]`))),
      visibleAcuRoots: [...doc.querySelectorAll('.acu-dice-ui-root.acu-mode-fixed, #acu-nav-bar')].filter(isVisible).length,
    };
    const log = hostWindow[TESTCARD_HOST_PREHIDE_LOG_KEY] = Array.isArray(hostWindow[TESTCARD_HOST_PREHIDE_LOG_KEY])
      ? hostWindow[TESTCARD_HOST_PREHIDE_LOG_KEY]
      : [];
    log.push(entry);
    if (log.length > MAX_LOG_ENTRIES) log.splice(0, log.length - MAX_LOG_ENTRIES);
  } catch (_e) {}
};

const applyDomFlags = (doc: Document, ids: number[]) => {
  ids.forEach(id => {
    doc.querySelectorAll<HTMLElement>(`.mes[mesid="${id}"]`).forEach(el => {
      if (el.dataset.testcardTrueSameLayer === 'true') return;
      el.style.display = 'none';
      el.style.visibility = 'hidden';
      el.setAttribute('hidden', '');
      el.setAttribute('data-acu-same-layer-hidden', 'true');
      el.classList.add('acu-same-layer-hidden');
    });
  });
};

const pass = (stage = 'pass') => {
  const hostWindow = getHostWindow();
  const doc = hostWindow.document;
  const active = isTestcardSameLayerChat();
  const chatRoot = doc.querySelector<HTMLElement>('#chat');
  const ids = active ? getBridgeIds() : [];

  if (chatRoot) {
    chatRoot.classList.toggle(TESTCARD_HOST_PREHIDE_CLASS, active);
    chatRoot.setAttribute(TESTCARD_ACTIVE_ATTR, active ? 'true' : 'false');
  }
  doc.body?.setAttribute(TESTCARD_ACTIVE_ATTR, active ? 'true' : 'false');
  ensureStyle(doc, ids);
  if (active) applyDomFlags(doc, ids);
  writeFlightLog(stage, ids);
};

const subscribeHostEvents = (onChange: () => void): Array<() => void> => {
  const hostWindow = getHostWindow();
  const stops: Array<() => void> = [];
  try {
    const events = hostWindow.tavern_events ?? hostWindow.eventTypes ?? hostWindow.SillyTavern?.getContext?.()?.eventTypes ?? {};
    const eventOnFn = hostWindow.eventOn ?? hostWindow.TavernHelper?.eventOn;
    const eventNames = [
      events.USER_MESSAGE_RENDERED || 'USER_MESSAGE_RENDERED',
      events.CHARACTER_MESSAGE_RENDERED || 'CHARACTER_MESSAGE_RENDERED',
      events.MESSAGE_UPDATED || 'MESSAGE_UPDATED',
      events.MESSAGE_DELETED || 'MESSAGE_DELETED',
      events.CHAT_CHANGED || 'CHAT_CHANGED',
      events.MORE_MESSAGES_LOADED || 'MORE_MESSAGES_LOADED',
    ];
    if (typeof eventOnFn !== 'function') return stops;
    eventNames.forEach(eventName => {
      const stop = eventOnFn(eventName, onChange);
      if (typeof stop === 'function') stops.push(stop);
      else if (typeof stop?.stop === 'function') stops.push(() => stop.stop());
    });
  } catch (_e) {}
  return stops;
};

const install = () => {
  const hostWindow = getHostWindow();
  const existing = hostWindow[TESTCARD_HOST_PREHIDE_KEY];
  if (existing?.installed === true) {
    existing.pass?.('reinstall');
    return;
  }

  let observer: MutationObserver | null = null;
  let timerId = 0;
  let rafId = 0;
  const eventStops: Array<() => void> = [];
  const hostDocument = hostWindow.document;

  const schedule = (stage = 'schedule') => {
    hostWindow.clearTimeout(timerId);
    if (rafId) hostWindow.cancelAnimationFrame?.(rafId);
    pass(stage);
    rafId = hostWindow.requestAnimationFrame?.(() => pass(`${stage}:raf`)) ?? 0;
    hostWindow.setTimeout(() => pass(`${stage}:0`), 0);
    hostWindow.setTimeout(() => pass(`${stage}:80`), 80);
    timerId = hostWindow.setTimeout(() => pass(`${stage}:240`), 240);
  };

  try {
    const chatRoot = hostDocument.querySelector('#chat');
    if (chatRoot) {
      observer = new hostWindow.MutationObserver(() => schedule('mutation'));
      observer.observe(chatRoot, { childList: true, subtree: false });
    }
  } catch (_e) {}

  eventStops.push(...subscribeHostEvents(() => schedule('event')));
  hostWindow[TESTCARD_HOST_PREHIDE_KEY] = {
    installed: true,
    pass: schedule,
    stop: () => {
      hostWindow.clearTimeout(timerId);
      if (rafId) hostWindow.cancelAnimationFrame?.(rafId);
      observer?.disconnect();
      eventStops.forEach(stop => stop());
      delete hostWindow[TESTCARD_HOST_PREHIDE_KEY];
    },
  };
  schedule('install');
};

install();
