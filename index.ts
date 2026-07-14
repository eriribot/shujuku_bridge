import { createApp } from 'vue';
import App from './App.vue';

type MountedTestCard = {
  app: ReturnType<typeof createApp>;
  host: HTMLElement;
  styleNodes: HTMLStyleElement[];
};

const INSTANCE_KEY = '__testcard_true_same_layer_instance__';
const HOST_ID_PREFIX = 'testcard-true-same-layer-';
const HOST_HIDE_STYLE_ID = 'testcard-same-layer-host-hide-style';
const LAYER_REALITY_DISPLAY_STYLE_ID = 'testcard-layer-reality-display-style';
const LAYER_REALITY_DISPLAY_CLASS = 'testcard-layer-reality-display';
const LAYER_REALITY_DISPLAY_ADAPTER_KEY = '__testcard_layer_reality_display_adapter__';

const getHostWindow = (): Window => {
  try {
    return window.parent && window.parent !== window ? window.parent : window;
  } catch (_e) {
    return window;
  }
};

const getCurrentMessageId = (): number | null => {
  const local = window as any;
  const host = getHostWindow() as any;
  for (const getter of [local.getCurrentMessageId, host.getCurrentMessageId]) {
    if (typeof getter !== 'function') continue;
    try {
      const value = getter();
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    } catch (_e) {}
  }

  try {
    const frame = window.frameElement as HTMLElement | null;
    const mesid = frame?.closest?.('.mes')?.getAttribute('mesid');
    if (mesid != null && mesid !== '') {
      const value = Number(mesid);
      if (Number.isFinite(value)) return value;
    }
  } catch (_e) {}

  return null;
};

const getHostChatArray = (hostWindow = getHostWindow() as any): any[] => {
  const chat = hostWindow.SillyTavern?.getContext?.()?.chat ?? hostWindow.SillyTavern?.chat ?? [];
  return Array.isArray(chat) ? chat : [];
};

const getHostMessageId = (message: any, fallback: number): number => {
  const value = Number(message?.message_id ?? fallback);
  return Number.isFinite(value) ? value : fallback;
};

const isLayerRealityBridgeMessage = (message: any, messageId: number, currentMessageId: number | null): boolean => {
  const extra = message?.extra ?? {};
  if (!Number.isFinite(messageId) || messageId === currentMessageId) return false;
  if (extra._testcard_same_layer_host === true) return false;
  return (
    extra._acu_true_same_layer === true ||
    extra._acu_same_layer === true ||
    Boolean(extra._acu_same_layer_exchange_id) ||
    message?.is_hidden === true
  );
};

const getLayerRealityBridgeIds = (currentMessageId: number | null): number[] => {
  const ids = new Set<number>();
  getHostChatArray().forEach((message: any, index: number) => {
    const messageId = getHostMessageId(message, index);
    if (isLayerRealityBridgeMessage(message, messageId, currentMessageId)) ids.add(messageId);
  });
  return [...ids].sort((a, b) => a - b);
};

const buildLayerRealityBridgeSelectors = (currentMessageId: number | null): string[] => (
  getLayerRealityBridgeIds(currentMessageId)
    .map(messageId => `#chat.${LAYER_REALITY_DISPLAY_CLASS} .mes[mesid="${messageId}"]`)
);

const buildLayerRealityDisplayCss = (currentMessageId: number | null): string => {
  const bridgeSelectors = buildLayerRealityBridgeSelectors(currentMessageId);
  const dynamicBridgeCss = bridgeSelectors.length
    ? `${bridgeSelectors.join(',\n')} {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }`
    : '';
  return `
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"])[data-acu-same-layer-hidden="true"],
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"]).acu-same-layer-hidden,
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"])[hidden].acu-same-layer-hidden,
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"])[is_hidden="true"],
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"])[data-is-hidden="true"],
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"]).mes_hidden,
    #chat.testcard-layer-reality-display[data-testcard-layer-reality-display="true"] > .mes:not([data-testcard-true-same-layer="true"]).hidden {
      display: none !important;
      visibility: hidden !important;
      pointer-events: none !important;
    }
    ${dynamicBridgeCss}
  `;
};

const ensureLayerRealityDisplayStyle = (doc: Document, currentMessageId: number | null) => {
  let style = doc.getElementById(LAYER_REALITY_DISPLAY_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = doc.createElement('style');
    style.id = LAYER_REALITY_DISPLAY_STYLE_ID;
    (doc.head || doc.documentElement).appendChild(style);
  }
  style.textContent = buildLayerRealityDisplayCss(currentMessageId);
};

const applyLayerRealityDisplayPass = (doc: Document, currentMessageId: number | null) => {
  try {
    const chatRoot = doc.querySelector<HTMLElement>('#chat');
    if (chatRoot) {
      chatRoot.classList.add(LAYER_REALITY_DISPLAY_CLASS);
      chatRoot.setAttribute('data-testcard-layer-reality-display', 'true');
    }
    ensureLayerRealityDisplayStyle(doc, currentMessageId);
    getLayerRealityBridgeIds(currentMessageId).forEach(id => {
      doc.querySelectorAll<HTMLElement>(`.mes[mesid="${id}"]`).forEach(el => {
        if (el.dataset.testcardTrueSameLayer === 'true') return;
        el.style.display = 'none';
        el.setAttribute('data-acu-same-layer-hidden', 'true');
        el.setAttribute('hidden', '');
        el.classList.add('acu-same-layer-hidden');
      });
    });
  } catch (_e) {}
};

const subscribeLayerRealityHostEvents = (hostWindow: any, onChange: () => void): Array<() => void> => {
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
    ];
    if (typeof eventOnFn !== 'function') return stops;
    for (const eventName of eventNames) {
      const stop = eventOnFn(eventName, onChange);
      if (typeof stop === 'function') stops.push(stop);
      else if (typeof stop?.stop === 'function') stops.push(() => stop.stop());
    }
  } catch (_e) {}
  return stops;
};

const installLayerRealityDisplayAdapter = () => {
  try {
    const hostWindow = getHostWindow() as any;
    const existing = hostWindow[LAYER_REALITY_DISPLAY_ADAPTER_KEY];
    if (existing?.installed === true) {
      existing.pass?.();
      return;
    }

    const hostDocument = hostWindow.document as Document;
    let observer: MutationObserver | null = null;
    let hideTimerId = 0;
    let rafId = 0;
    const eventStops: Array<() => void> = [];

    const pass = () => {
      attachObserver();
      applyLayerRealityDisplayPass(hostDocument, getCurrentMessageId());
    };
    const schedule = () => {
      hostWindow.clearTimeout(hideTimerId);
      if (rafId) hostWindow.cancelAnimationFrame?.(rafId);
      pass();
      rafId = hostWindow.requestAnimationFrame?.(pass) ?? 0;
      hostWindow.setTimeout(pass, 0);
      hostWindow.setTimeout(pass, 80);
      hostWindow.setTimeout(pass, 240);
      hideTimerId = hostWindow.setTimeout(pass, 30);
    };
    const attachObserver = () => {
      if (observer) return;
      const chatRoot = hostDocument.querySelector<HTMLElement>('#chat');
      if (!chatRoot) return;
      observer = new MutationObserver(() => schedule());
      observer.observe(chatRoot, { childList: true, subtree: false });
    };

    eventStops.push(...subscribeLayerRealityHostEvents(hostWindow, schedule));
    hostWindow[LAYER_REALITY_DISPLAY_ADAPTER_KEY] = {
      installed: true,
      pass: schedule,
      stop: () => {
        hostWindow.clearTimeout(hideTimerId);
        if (rafId) hostWindow.cancelAnimationFrame?.(rafId);
        observer?.disconnect();
        eventStops.forEach(stop => stop());
      },
    };
    schedule();
  } catch (_e) {}
};

const findMessageElement = (doc: Document, messageId: number | null): HTMLElement | null => {
  if (messageId != null) {
    const byId = doc.querySelector<HTMLElement>(`.mes[mesid="${messageId}"]`);
    if (byId) return byId;
  }

  try {
    return (window.frameElement as HTMLElement | null)?.closest?.('.mes') as HTMLElement | null;
  } catch (_e) {
    return null;
  }
};

const createHost = (doc: Document, messageElement: HTMLElement, messageId: number | null): HTMLElement => {
  const id = HOST_ID_PREFIX + (messageId ?? 'current');
  const old = doc.getElementById(id);
  if (old) old.remove();

  const host = doc.createElement('div');
  host.id = id;
  host.className = 'TestCardSameLayerHost';
  host.dataset.testcardTrueSameLayer = 'true';
  if (messageId != null) host.dataset.messageId = String(messageId);

  const messageText = messageElement.querySelector<HTMLElement>('.mes_text') ?? messageElement;
  messageText.prepend(host);
  messageElement.dataset.testcardTrueSameLayer = 'true';
  return host;
};

const hideLoaderIframe = () => {
  try {
    const frame = window.frameElement as HTMLElement | null;
    if (!frame) return;
    frame.style.position = 'absolute';
    frame.style.width = '1px';
    frame.style.height = '1px';
    frame.style.opacity = '0';
    frame.style.pointerEvents = 'none';
    frame.style.overflow = 'hidden';
    frame.setAttribute('aria-hidden', 'true');
  } catch (_e) {}
};

const primeSameLayerBridgeHostFloors = (doc: Document, currentMessageId: number | null) => {
  try {
    applyLayerRealityDisplayPass(doc, currentMessageId);
    const styleId = HOST_HIDE_STYLE_ID;
    let style = doc.getElementById(styleId) as HTMLStyleElement | null;
    if (!style) {
      style = doc.createElement('style');
      style.id = styleId;
      (doc.head || doc.documentElement).appendChild(style);
    }
    style.textContent = `
      .mes[data-acu-same-layer-hidden="true"],
      .mes.acu-same-layer-hidden,
      .mes[hidden].acu-same-layer-hidden,
      .mes[is_hidden="true"],
      .mes[data-is-hidden="true"],
      .mes.mes_hidden,
      .mes.hidden {
        display: none !important;
      }
    `;

    const chat = getHostChatArray();
    if (!Array.isArray(chat)) return;

    chat.forEach((message: any, index: number) => {
      const messageId = getHostMessageId(message, index);
      const extra = message?.extra ?? {};
      if (!Number.isFinite(messageId) || messageId === currentMessageId) return;
      if (extra._testcard_same_layer_host === true) return;
      if (extra._acu_true_same_layer !== true && message?.is_hidden !== true) return;

      doc.querySelectorAll<HTMLElement>(`.mes[mesid="${messageId}"]`).forEach(el => {
        el.style.display = 'none';
        el.setAttribute('data-acu-same-layer-hidden', 'true');
        el.setAttribute('hidden', '');
        el.classList.add('acu-same-layer-hidden');
      });
    });
  } catch (_e) {}
};

const teleportInlineStyles = (doc: Document): HTMLStyleElement[] => {
  doc.querySelectorAll('style[data-testcard-true-same-layer-style]').forEach(node => node.remove());

  const shouldTeleportInlineStyle = (style: HTMLStyleElement): boolean => {
    const css = style.textContent ?? '';
    if (!css.trim()) return false;
    const hasHostGlobalSelector = (
      /html\s*,\s*body|body\s*,\s*html|(^|[{}])\s*(?:html|body)\s*(?:[,>{+~.#:[\s]|\{|$)|(^|[{}])\s*html\s+body\b|(^|[{}])\s*\*\s*(?:,|\{)/i.test(css)
    );
    if (hasHostGlobalSelector || /#app|\.user_avatar|\.user-avatar|\.char_avatar|\.char-avatar|User Avatars|\/characters\/|avatar_load_preview|avatar_div|right-nav|@import\s+url\(['"]?\u5b57\u4f53\u94fe\u63a5/i.test(css)) return false;
    return /\.TestCardSameLayerHost\[data-v-[\w-]+\]|\.paper-workspace(?:[\w.-]*)?\[data-v-[\w-]+\]|\[data-v-[\w-]+\].*?(?:\.reader-|\.journal-|\.DangGui|\.section-tab|\.washi-|\.composer-)|\.StreamingMessage__[\w-]+(?:[\w.-]*)?\[data-v-[\w-]+\]|\.StreamingMessage--mark\b/i.test(css);
  };

  const nodes: HTMLStyleElement[] = [];
  document.querySelectorAll<HTMLStyleElement>('style').forEach((style, index) => {
    if (!shouldTeleportInlineStyle(style)) return;
    const clone = doc.createElement('style');
    clone.textContent = style.textContent ?? '';
    clone.dataset.testcardTrueSameLayerStyle = String(index);
    doc.head.append(clone);
    nodes.push(clone);
  });
  return nodes;
};

const unmountExisting = () => {
  const old = (window as any)[INSTANCE_KEY] as MountedTestCard | undefined;
  if (!old) return;
  old.app.unmount();
  old.host.remove();
  old.styleNodes.forEach(node => node.remove());
  delete (window as any)[INSTANCE_KEY];
};

const mount = () => {
  const hostWindow = getHostWindow();
  const hostDocument = hostWindow.document;
  const messageId = getCurrentMessageId();
  const messageElement = findMessageElement(hostDocument, messageId);

  if (!messageElement) {
    throw new Error('testcard 无法定位当前酒馆消息楼层，拒绝回退到 iframe 伪同层。');
  }

  unmountExisting();

  primeSameLayerBridgeHostFloors(hostDocument, messageId);
  const host = createHost(hostDocument, messageElement, messageId);
  const styleNodes = teleportInlineStyles(hostDocument);
  const app = createApp(App);
  app.mount(host);
  hideLoaderIframe();

  (window as any)[INSTANCE_KEY] = { app, host, styleNodes };
  window.addEventListener('pagehide', unmountExisting, { once: true });
};

installLayerRealityDisplayAdapter();

$(() => {
  mount();
});
