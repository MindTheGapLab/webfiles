// ==UserScript==
// @name         AI Chat Enter Guard
// @namespace    MindTheGapLab.webfiles
// @version      0.2.5
// @description  Makes Enter/Shift+Enter insert a newline, Ctrl+Enter send, and blocks stray modified Enter chords on Gemini and Google Search AI Mode.
// @match        https://gemini.google.com/*
// @match        https://www.google.com/search*
// @match        https://www.google.com/aimode*
// @match        https://google.com/search*
// @match        https://google.com/aimode*
// @grant        none
// @noframes
// @run-at       document-start
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/ai-chat-enter-guard.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/ai-chat-enter-guard.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (window !== window.top) return;

  // =========================================================================
  // Pillar 1: Constants, Enums, Copy & Styles (future src/core/ + src/ui/*.css)
  // =========================================================================
  const META = Object.freeze({
    VERSION: '0.2.5',
    GUARD_KEY: '__wfEnterGuard',
    STATUS_BAR_KEY: '__wfStatusBar',
    PILL_ID: 'enter-guard',
    LOG_PREFIX: '[wf-enter-guard]',
    STORAGE_KEY: 'wf:enter-guard:enabled',
    DEBUG_STORAGE_KEY: 'wf:enter-guard:debug',
    HOST_ID: 'wf-status-bar-host',
    DEBUG_HOST_ID: 'wf-enter-guard-debug-host',
    DEBUG_LOG_LIMIT: 12,
  });

  const KEY = Object.freeze({
    ENTER: 'Enter',
    NUMPAD_ENTER: 'NumpadEnter',
    PROCESS: 'Process',
    UNIDENTIFIED: 'Unidentified',
  });

  const KEYCODE = Object.freeze({
    ENTER: 13,
    IME_PROCESS: 229,
  });

  const IGNORED_GRACE_CLEAR_KEYS = Object.freeze(new Set([
    KEY.ENTER, KEY.PROCESS, KEY.UNIDENTIFIED, 'Dead',
    'Shift', 'Control', 'Meta', 'Alt', 'AltGraph', 'CapsLock',
  ]));

  const TIMING = Object.freeze({
    IME_GRACE_MS: 80,
    OBSERVER_DEBOUNCE_MS: 250,
    FLASH_MS: 1200,
    BOOT_TIMEOUT_MS: 6000,
    LONG_PRESS_MS: 600,
  });

  const LAYOUT = Object.freeze({
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    DEBUG_Z_INDEX: 2147483647,
    BAR_HEIGHT_PX: 32,
    DISCLAIMER_INNER_PX: 28,
    FALLBACK_BOTTOM_PX: 6,
  });

  const MOUNT_MODE = Object.freeze({
    OVERLAY: 'overlay',
    BOTTOM_OVERLAY: 'bottom-overlay',
    FLOW: 'flow',
    FIXED: 'fixed',
  });

  const HOST_STYLE = Object.freeze({
    [MOUNT_MODE.OVERLAY]: [
      'position:absolute',
      'inset:0',
      `z-index:${LAYOUT.EMBEDDED_Z_INDEX}`,
      'display:flex',
      'justify-content:center',
      'align-items:center',
      'pointer-events:none',
      'visibility:visible',
    ].join(';'),
    [MOUNT_MODE.BOTTOM_OVERLAY]: [
      'position:absolute',
      'left:0',
      'right:0',
      `bottom:calc(${LAYOUT.FALLBACK_BOTTOM_PX}px + env(safe-area-inset-bottom, 0px))`,
      `height:${LAYOUT.BAR_HEIGHT_PX}px`,
      `z-index:${LAYOUT.EMBEDDED_Z_INDEX}`,
      'display:flex',
      'justify-content:center',
      'align-items:center',
      'pointer-events:none',
      'visibility:visible',
    ].join(';'),
    [MOUNT_MODE.FLOW]: [
      'position:relative',
      'flex:0 0 auto',
      'width:100%',
      `min-height:${LAYOUT.BAR_HEIGHT_PX}px`,
      `z-index:${LAYOUT.EMBEDDED_Z_INDEX}`,
      'display:flex',
      'justify-content:center',
      'align-items:center',
      'padding:2px 0',
      'box-sizing:border-box',
      'pointer-events:none',
      'visibility:visible',
    ].join(';'),
    [MOUNT_MODE.FIXED]: [
      'position:fixed',
      'left:0',
      'width:100%',
      `bottom:calc(${LAYOUT.FALLBACK_BOTTOM_PX}px + env(safe-area-inset-bottom, 0px))`,
      `height:${LAYOUT.BAR_HEIGHT_PX}px`,
      `z-index:${LAYOUT.HOST_Z_INDEX}`,
      'display:flex',
      'justify-content:center',
      'align-items:center',
      'pointer-events:none',
      'visibility:visible',
    ].join(';'),
  });

  const DEBUG_HOST_STYLE = [
    'position:fixed',
    'top:calc(4px + env(safe-area-inset-top, 0px))',
    'left:8px',
    'right:8px',
    `z-index:${LAYOUT.DEBUG_Z_INDEX}`,
    'pointer-events:none',
    'visibility:visible',
  ].join(';');

  const PILL_STATE = Object.freeze({
    OK: 'ok',
    OFF: 'off',
    BUSY: 'busy',
    WARN: 'warn',
  });

  const SEND_STATUS = Object.freeze({
    READY: 'ready',
    DISABLED: 'disabled',
    HIDDEN: 'hidden',
    MISSING: 'missing',
    NO_CONTAINER: 'no-container',
  });

  const WARN_CODE = Object.freeze({
    NO_COMPOSER: 'no-composer',
    NO_SEND: 'no-send',
    NEWLINE_FAIL: 'newline-fail',
    KEYDOWN_ERR: 'keydown-err',
  });

  const COPY = Object.freeze({
    ARMED_LABEL: 'enter:newline',
    ARMED_TITLE: 'Enter / Shift+Enter: newline | Ctrl+Enter: send | Long-press: debug HUD (click to pause)',
    PAUSED_LABEL: 'enter:native',
    PAUSED_TITLE: 'Enter Guard paused — Enter uses native submit | Long-press: debug HUD (click to re-enable)',
    INIT_LABEL: 'enter:init',
    INIT_TITLE: 'Enter Guard waiting for composer | Long-press: debug HUD (click to pause)',
    STREAMING_LABEL: 'streaming...',
    SEND_BUSY_LABEL: 'send busy...',
    WARN_PREFIX: 'WARN:',
    WARN_TITLE_SUFFIX: ' — check DevTools console (click to reset/toggle)',
    ERR_NO_COMPOSER: 'composer not found',
    ERR_NO_CONTAINER: 'composer container not found',
    ERR_NO_SEND: 'send button not found',
    ERR_NEWLINE_FAIL: 'newline insert failed',
    ERR_KEYDOWN: 'keydown error',
  });

  const STATUS_BAR_CSS = /* css */ `
    :host {
      all: initial;
      --wf-bg: rgba(24, 24, 27, 0.88);
      --wf-bg-warn: rgba(69, 10, 10, 0.9);
      --wf-border: rgba(255, 255, 255, 0.14);
      --wf-border-hover: rgba(255, 255, 255, 0.3);
      --wf-border-off: rgba(255, 255, 255, 0.08);
      --wf-border-busy: rgba(245, 158, 11, 0.4);
      --wf-border-warn: rgba(239, 68, 68, 0.55);
      --wf-fg: #d4d4d8;
      --wf-fg-hover: #fafafa;
      --wf-fg-off: #71717a;
      --wf-fg-busy: #fde68a;
      --wf-fg-warn: #fecaca;
      --wf-dot-idle: #71717a;
      --wf-dot-ok: #22c55e;
      --wf-dot-off: #52525b;
      --wf-dot-busy: #f59e0b;
      --wf-dot-warn: #ef4444;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .bar {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 2px 6px;
      pointer-events: none;
    }
    .pill {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid var(--wf-border);
      background: var(--wf-bg);
      color: var(--wf-fg);
      font-family: inherit;
      font-size: 12.5px;
      line-height: 1.2;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      touch-action: manipulation;
      transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
    }
    .pill:hover { border-color: var(--wf-border-hover); color: var(--wf-fg-hover); }
    .dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--wf-dot-idle); }
    .pill[data-state="ok"] .dot { background: var(--wf-dot-ok); }
    .pill[data-state="off"] { color: var(--wf-fg-off); border-color: var(--wf-border-off); }
    .pill[data-state="off"] .dot { background: var(--wf-dot-off); }
    .pill[data-state="busy"] { color: var(--wf-fg-busy); border-color: var(--wf-border-busy); }
    .pill[data-state="busy"] .dot { background: var(--wf-dot-busy); }
    .pill[data-state="warn"] { color: var(--wf-fg-warn); border-color: var(--wf-border-warn); background: var(--wf-bg-warn); }
    .pill[data-state="warn"] .dot { background: var(--wf-dot-warn); }
  `;

  const DEBUG_HUD_CSS = /* css */ `
    :host {
      all: initial;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .hud {
      pointer-events: auto;
      max-width: 680px;
      margin: 0 auto;
      border-radius: 10px;
      border: 1px solid rgba(56, 189, 248, 0.45);
      background: rgba(9, 9, 11, 0.94);
      color: #e4e4e7;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
      overflow: hidden;
      font-size: 11px;
      line-height: 1.35;
    }
    .hdr {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      background: rgba(24, 24, 27, 0.96);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .title {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #7dd3fc;
      font-weight: 600;
      background: none;
      border: none;
      padding: 0;
      text-align: left;
      font: inherit;
      cursor: pointer;
    }
    .btn {
      flex: 0 0 auto;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(39, 39, 42, 0.9);
      color: #f4f4f5;
      font: inherit;
      cursor: pointer;
    }
    .btn.danger {
      border-color: rgba(239, 68, 68, 0.45);
      color: #fecaca;
    }
    .body {
      margin: 0;
      padding: 8px;
      max-height: 42vh;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
      font: inherit;
      color: #d4d4d8;
      -webkit-overflow-scrolling: touch;
    }
    .hud[data-collapsed="1"] .body {
      display: none;
    }
    .hud[data-collapsed="1"] .hdr {
      border-bottom: none;
    }
  `;

  if (window[META.GUARD_KEY]) return;

  // =========================================================================
  // Pillar 2: Pure Input & Storage Helpers (future src/core/input.js)
  // =========================================================================
  const InputClassifier = Object.freeze({
    isEnter(e) {
      return e.key === KEY.ENTER || e.code === KEY.ENTER || e.code === KEY.NUMPAD_ENTER;
    },
    isImeKey(e) {
      return e.key === KEY.PROCESS || e.key === KEY.UNIDENTIFIED || e.keyCode === KEYCODE.IME_PROCESS;
    },
    isSendCombo(e) {
      return e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
    },
    isPlainEnter(e) {
      return !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
    },
    isShiftEnter(e) {
      return e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey;
    },
    shouldClearImeGrace(e) {
      return !e.isComposing && !this.isEnter(e) && !IGNORED_GRACE_CLEAR_KEYS.has(e.key);
    },
  });

  const Storage = Object.freeze({
    readBool(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : raw === 'true';
      } catch {
        return fallback;
      }
    },
    writeBool(key, value) {
      try {
        localStorage.setItem(key, String(value));
      } catch { /* ignore storage restrictions */ }
    },
  });

  const DomUtils = Object.freeze({
    injectStyleOnce(id, cssText) {
      if (!cssText || document.getElementById(id)) return;
      const parent = document.head || document.documentElement;
      if (!parent) return;
      const style = document.createElement('style');
      style.id = id;
      style.textContent = cssText;
      parent.appendChild(style);
    },
    isVisible(el) {
      if (!(el instanceof HTMLElement) || !el.isConnected) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      const opacity = parseFloat(style.opacity);
      return Number.isNaN(opacity) || opacity > 0;
    },
    isLayoutBox(el) {
      if (!(el instanceof HTMLElement) || !el.isConnected) return false;
      const { display } = getComputedStyle(el);
      return display !== 'none' && display !== 'contents';
    },
    inspectEl(name, el) {
      if (!(el instanceof HTMLElement)) return { name, exists: false };
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        name,
        exists: true,
        tag: el.tagName.toLowerCase(),
        layoutBox: this.isLayoutBox(el),
        visible: this.isVisible(el),
        disp: s.display,
        vis: s.visibility,
        op: s.opacity,
        rect: `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}..${Math.round(r.bottom)}`,
      };
    },
    insertTextareaNewline(editor) {
      editor.focus();
      if (document.execCommand('insertText', false, '\n')) return true;
      const start = editor.selectionStart ?? editor.value.length;
      const end = editor.selectionEnd ?? start;
      editor.setRangeText('\n', start, end, 'end');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    async copyText(text) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch { /* fall through to textarea copy */ }
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    },
  });

  // =========================================================================
  // Pillar 3: Shared Shadow DOM Status Bar (future src/ui/status-bar.js)
  // =========================================================================
  function getOrCreateStatusBar(mountResolver) {
    if (window[META.STATUS_BAR_KEY]) {
      window[META.STATUS_BAR_KEY].setMountResolver?.(mountResolver);
      return window[META.STATUS_BAR_KEY];
    }

    let host = document.getElementById(META.HOST_ID);
    let shadow = host?.shadowRoot || null;
    let bar = shadow?.querySelector('.bar') || null;
    let isOwner = false;

    if (!host || !shadow || !bar) {
      if (host && !shadow) host.remove();
      host = document.createElement('div');
      host.id = META.HOST_ID;
      host.dataset.wfOwned = '1';

      shadow = host.attachShadow({ mode: 'open' });
      const css = document.createElement('style');
      css.textContent = STATUS_BAR_CSS;
      bar = document.createElement('div');
      bar.className = 'bar';
      shadow.append(css, bar);
      isOwner = true;
    }

    const handlers = new Map();
    const longPressHandlers = new Map();
    let resolveMount = mountResolver || null;

    function attach(allowFixed = false) {
      if (!document.body) return false;
      const target = resolveMount ? resolveMount() : null;
      const hasAnchor = target?.parent instanceof HTMLElement &&
        target.parent.isConnected &&
        HOST_STYLE[target.mode];

      if (!hasAnchor && !allowFixed) return false;

      const parent = hasAnchor ? target.parent : document.body;
      const mode = hasAnchor ? target.mode : MOUNT_MODE.FIXED;

      if (isOwner && host.dataset.wfMode !== mode) {
        host.style.cssText = HOST_STYLE[mode];
        host.dataset.wfMode = mode;
      }
      if ((isOwner && host.parentElement !== parent) || !host.isConnected) {
        parent.appendChild(host);
      }
      return true;
    }

    const keepFocus = (ev) => ev.preventDefault();

    const api = {
      version: META.VERSION,
      attach,
      reposition: attach,
      setMountResolver(fn) {
        if (fn && !resolveMount) resolveMount = fn;
      },
      getMountInfo() {
        const r = host.isConnected ? host.getBoundingClientRect() : null;
        return {
          connected: host.isConnected,
          mode: host.dataset.wfMode || null,
          parentTag: host.parentElement?.tagName.toLowerCase() || null,
          rect: r ? `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}..${Math.round(r.bottom)}` : null,
        };
      },
      setPill(id, { label, state: pillState = PILL_STATE.OK, title = '', onClick, onLongPress, allowFixed = false } = {}) {
        if (!attach(allowFixed)) {
          api.removePill(id);
          return;
        }
        let btn = bar.querySelector(`[data-wf-pill-id="${id}"]`);
        let txt;
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pill';
          btn.dataset.wfPillId = id;

          let pressTimer = null;
          let suppressClick = false;
          const clearPress = () => {
            if (pressTimer !== null) {
              clearTimeout(pressTimer);
              pressTimer = null;
            }
          };

          btn.addEventListener('pointerdown', (ev) => {
            keepFocus(ev);
            clearPress();
            const lp = longPressHandlers.get(id);
            if (!lp) return;
            pressTimer = setTimeout(() => {
              pressTimer = null;
              suppressClick = true;
              lp();
            }, TIMING.LONG_PRESS_MS);
          });
          btn.addEventListener('pointerup', clearPress);
          btn.addEventListener('pointercancel', clearPress);
          btn.addEventListener('pointerleave', clearPress);
          btn.addEventListener('mousedown', keepFocus);
          btn.addEventListener('click', (ev) => {
            if (suppressClick) {
              suppressClick = false;
              ev.preventDefault();
              ev.stopPropagation();
              return;
            }
            handlers.get(id)?.(ev);
          });

          const dot = document.createElement('span');
          dot.className = 'dot';
          txt = document.createElement('span');
          txt.className = 'txt';
          btn.append(dot, txt);
          bar.appendChild(btn);
        } else {
          txt = btn.querySelector('.txt') || btn.lastElementChild;
        }
        if (btn.dataset.state !== pillState) btn.dataset.state = pillState;
        if (txt && txt.textContent !== label) txt.textContent = label;
        if (btn.title !== title) btn.title = title;

        if (onClick !== undefined) handlers.set(id, onClick);
        if (onLongPress !== undefined) longPressHandlers.set(id, onLongPress);
      },
      removePill(id) {
        const btn = bar.querySelector(`[data-wf-pill-id="${id}"]`);
        if (btn) btn.remove();
        handlers.delete(id);
        longPressHandlers.delete(id);
        if (isOwner && bar.children.length === 0 && host.isConnected) {
          host.remove();
        }
      },
    };

    try { window[META.STATUS_BAR_KEY] = api; } catch { /* isolated world */ }
    return api;
  }

  // =========================================================================
  // Pillar 4A: Site Adapter — Gemini (future src/adapters/gemini.js)
  // =========================================================================
  const GEMINI_SEL = Object.freeze({
    container: 'input-container',
    inputArea: 'input-area-v2',
    inputAnchor: '.input-glow-anchor',
    editor: 'rich-textarea .ql-editor[contenteditable="true"][role="textbox"], personal-curation-document-editor-input textarea.prompt-textarea',
    sendBtn: '[data-test-id="send-button-container"] .send-button.submit button',
    sendBtnFallback: '[data-test-id="send-button-container"] button',
    stopBtn: '[data-test-id="send-button-container"] .send-button.stop button',
    sendWrapper: '.send-button',
    stopWrapper: '.send-button.stop',
    memoryContainer: 'personal-curation-document-editor-input',
    memorySendBtn: 'button',
    attachment: 'uploader-file-preview',
    disclaimer: 'hallucination-disclaimer',
    mentions: 'at-mentions-menu-v2',
    overlayPopup: '.cdk-overlay-container [role="menu"], .cdk-overlay-container [role="listbox"], .cdk-overlay-container [role="option"]',
  });

  // Explicit route allowlist (with optional /u/<n> multi-account prefix):
  // /, /app/*, /notebook/*, /students/*, /scheduled/*, /personalization-settings/*
  const GEMINI_ALLOWED_ROUTE_RE = /^(?:\/u\/\d+)?(?:\/(?:app|notebook|students|scheduled|personalization-settings)(?:\/.*)?|\/)?$/;
  const GEMINI_OPTIONAL_COMPOSER_ROUTE_RE = /^(?:\/u\/\d+)?\/personalization-settings(?:\/.*)?$/;
  const GEMINI_PAGE_STYLE_ID = 'wf-gemini-hide-disclaimer';
  const GEMINI_PAGE_CSS = /* css */ `
    ${GEMINI_SEL.disclaimer} {
      position: relative !important;
      box-sizing: border-box !important;
      min-height: ${LAYOUT.BAR_HEIGHT_PX}px !important;
      padding: 2px 0 !important;
      margin: 0 !important;
    }
    ${GEMINI_SEL.disclaimer} .capabilities-disclaimer {
      visibility: hidden !important;
      pointer-events: none !important;
      min-height: ${LAYOUT.DISCLAIMER_INNER_PX}px !important;
      height: ${LAYOUT.DISCLAIMER_INNER_PX}px !important;
      padding: 0 !important;
      margin: 0 !important;
    }
    ${GEMINI_SEL.disclaimer} p {
      margin: 0 !important;
      padding: 0 !important;
      line-height: 1 !important;
    }
  `;

  function isGeminiButtonDisabled(btn) {
    return btn.disabled ||
      btn.getAttribute('aria-disabled') === 'true' ||
      btn.closest(GEMINI_SEL.sendWrapper)?.getAttribute('aria-disabled') === 'true';
  }

  const GeminiAdapter = Object.freeze({
    id: 'gemini',
    matches() {
      return location.hostname === 'gemini.google.com';
    },
    isChatRoute() {
      return GEMINI_ALLOWED_ROUTE_RE.test(location.pathname);
    },
    expectsComposer() {
      return this.isChatRoute() && !GEMINI_OPTIONAL_COMPOSER_ROUTE_RE.test(location.pathname);
    },
    ensurePageStyles() {
      DomUtils.injectStyleOnce(GEMINI_PAGE_STYLE_ID, GEMINI_PAGE_CSS);
    },
    getStatusBarMount() {
      const memoryBox = document.querySelector(GEMINI_SEL.memoryContainer);
      if (DomUtils.isLayoutBox(memoryBox)) {
        return { parent: memoryBox, mode: MOUNT_MODE.FLOW };
      }
      const disclaimer = document.querySelector(GEMINI_SEL.disclaimer);
      if (DomUtils.isLayoutBox(disclaimer)) {
        return { parent: disclaimer, mode: MOUNT_MODE.OVERLAY };
      }
      const container = document.querySelector(GEMINI_SEL.container);
      if (DomUtils.isLayoutBox(container)) {
        return { parent: container, mode: MOUNT_MODE.FLOW };
      }
      const inputArea = document.querySelector(GEMINI_SEL.inputArea);
      const inputAnchor = inputArea?.closest(GEMINI_SEL.inputAnchor);
      if (DomUtils.isLayoutBox(inputAnchor)) {
        return { parent: inputAnchor, mode: MOUNT_MODE.FLOW };
      }
      if (DomUtils.isLayoutBox(inputArea)) {
        return { parent: inputArea, mode: MOUNT_MODE.FLOW };
      }
      return null;
    },
    debugCandidates() {
      const inputArea = document.querySelector(GEMINI_SEL.inputArea);
      return [
        DomUtils.inspectEl('memoryBox', document.querySelector(GEMINI_SEL.memoryContainer)),
        DomUtils.inspectEl('disclaimer', document.querySelector(GEMINI_SEL.disclaimer)),
        DomUtils.inspectEl('container', document.querySelector(GEMINI_SEL.container)),
        DomUtils.inspectEl('inputAnchor', inputArea?.closest(GEMINI_SEL.inputAnchor) || null),
        DomUtils.inspectEl('inputArea', inputArea),
        DomUtils.inspectEl('editor', document.querySelector(GEMINI_SEL.editor)),
      ];
    },
    hasEditor() {
      return Boolean(document.querySelector(GEMINI_SEL.editor));
    },
    findEditorFromEvent(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      for (const node of path) {
        if (!(node instanceof Element)) continue;
        const ed = node.matches(GEMINI_SEL.editor) ? node : node.closest(GEMINI_SEL.editor);
        if (ed) return ed;
      }
      return null;
    },
    getComposerContainer(editor) {
      return editor.closest(GEMINI_SEL.memoryContainer) ||
        editor.closest(GEMINI_SEL.container) ||
        editor.closest(GEMINI_SEL.inputArea);
    },
    isPopupOpen() {
      const mentions = document.querySelector(GEMINI_SEL.mentions);
      if (mentions && mentions.children.length > 0 && DomUtils.isVisible(mentions)) return true;
      for (const node of document.querySelectorAll(GEMINI_SEL.overlayPopup)) {
        if (DomUtils.isVisible(node)) return true;
      }
      return false;
    },
    hasContent(editor, container) {
      if (editor instanceof HTMLTextAreaElement) {
        return editor.value.trim().length > 0;
      }
      if (container?.querySelector(GEMINI_SEL.attachment)) return true;
      if (editor.classList.contains('ql-blank')) return false;
      const text = (editor.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
      return text.length > 0;
    },
    findActiveStopButton(container) {
      if (!container || container.matches(GEMINI_SEL.memoryContainer)) return null;
      const btn = container.querySelector(GEMINI_SEL.stopBtn);
      if (!(btn instanceof HTMLButtonElement)) return null;
      return !isGeminiButtonDisabled(btn) && DomUtils.isVisible(btn) ? btn : null;
    },
    inspectSendButton(container) {
      if (!container) return { status: SEND_STATUS.NO_CONTAINER, button: null };
      let btn = null;
      if (container.matches(GEMINI_SEL.memoryContainer)) {
        btn = container.querySelector(GEMINI_SEL.memorySendBtn);
      } else {
        btn = container.querySelector(GEMINI_SEL.sendBtn) ||
          [...container.querySelectorAll(GEMINI_SEL.sendBtnFallback)]
            .find((b) => !b.closest(GEMINI_SEL.stopWrapper)) ||
          null;
      }
      if (!(btn instanceof HTMLButtonElement)) return { status: SEND_STATUS.MISSING, button: null };
      if (isGeminiButtonDisabled(btn)) return { status: SEND_STATUS.DISABLED, button: btn };
      if (!DomUtils.isVisible(btn)) return { status: SEND_STATUS.HIDDEN, button: btn };
      return { status: SEND_STATUS.READY, button: btn };
    },
    insertNewline(editor) {
      if (editor instanceof HTMLTextAreaElement) {
        return DomUtils.insertTextareaNewline(editor);
      }

      const synth = new KeyboardEvent('keydown', {
        key: KEY.ENTER,
        code: KEY.ENTER,
        keyCode: KEYCODE.ENTER,
        which: KEYCODE.ENTER,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      try {
        Object.defineProperty(synth, 'keyCode', { value: KEYCODE.ENTER });
        Object.defineProperty(synth, 'which', { value: KEYCODE.ENTER });
      } catch { /* non-configurable in some engines */ }

      const handledByEditor = !editor.dispatchEvent(synth);
      if (handledByEditor) return true;

      editor.focus();
      return document.execCommand('insertLineBreak') || document.execCommand('insertText', false, '\n');
    },
  });

  // =========================================================================
  // Pillar 4B: Site Adapter — Google Search AI Mode (future src/adapters/search-ai.js)
  // =========================================================================
  const SEARCH_AI_SEL = Object.freeze({
    sendBtn: 'button[data-xid="input-plate-send-button"]',
    stopBtn: 'button[data-xid="ljhwxf"], button[aria-label="Stop"]',
    popup: '[role="menu"], [role="listbox"]',
  });

  const SEARCH_AI_HOST_RE = /^(?:www\.)?google\.com$/;
  const SEARCH_AI_MAX_ANCESTOR_STEPS = 10;

  function isSearchAiUrl() {
    if (location.pathname.startsWith('/aimode')) return true;
    const params = new URLSearchParams(location.search);
    return params.get('udm') === '50' || params.get('atvm') === '1';
  }

  function findSearchAiPlate(fromTextarea) {
    if (fromTextarea instanceof HTMLTextAreaElement) {
      let node = fromTextarea.parentElement;
      for (let i = 0; i < SEARCH_AI_MAX_ANCESTOR_STEPS && node; i += 1, node = node.parentElement) {
        if (node.querySelector(SEARCH_AI_SEL.sendBtn)) return node;
      }
      return null;
    }
    const sendBtn = document.querySelector(SEARCH_AI_SEL.sendBtn);
    if (!sendBtn) return null;
    let node = sendBtn.parentElement;
    for (let i = 0; i < SEARCH_AI_MAX_ANCESTOR_STEPS && node; i += 1, node = node.parentElement) {
      if (node.querySelector('textarea')) return node;
    }
    return null;
  }

  const SearchAiModeAdapter = Object.freeze({
    id: 'search-ai-mode',
    matches() {
      return SEARCH_AI_HOST_RE.test(location.hostname) &&
        (location.pathname === '/search' || location.pathname.startsWith('/aimode'));
    },
    isChatRoute() {
      return isSearchAiUrl() || Boolean(findSearchAiPlate());
    },
    expectsComposer() {
      return isSearchAiUrl();
    },
    ensurePageStyles() {},
    getStatusBarMount() {
      const plate = findSearchAiPlate();
      if (DomUtils.isLayoutBox(plate)) {
        return { parent: plate, mode: MOUNT_MODE.BOTTOM_OVERLAY };
      }
      return null;
    },
    debugCandidates() {
      const plate = findSearchAiPlate();
      return [
        DomUtils.inspectEl('plate', plate),
        DomUtils.inspectEl('sendBtn', document.querySelector(SEARCH_AI_SEL.sendBtn)),
        DomUtils.inspectEl('textarea', plate?.querySelector('textarea') || document.querySelector('textarea')),
      ];
    },
    hasEditor() {
      return Boolean(findSearchAiPlate()?.querySelector('textarea'));
    },
    findEditorFromEvent(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      for (const node of path) {
        if (!(node instanceof HTMLTextAreaElement)) continue;
        if (findSearchAiPlate(node)) return node;
      }
      return null;
    },
    getComposerContainer(editor) {
      return findSearchAiPlate(editor);
    },
    isPopupOpen() {
      for (const node of document.querySelectorAll(SEARCH_AI_SEL.popup)) {
        if (DomUtils.isVisible(node)) return true;
      }
      return false;
    },
    hasContent(editor) {
      return editor instanceof HTMLTextAreaElement && editor.value.trim().length > 0;
    },
    findActiveStopButton(container) {
      if (!container) return null;
      const btn = container.querySelector(SEARCH_AI_SEL.stopBtn);
      if (!(btn instanceof HTMLButtonElement)) return null;
      const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
      return !disabled && DomUtils.isVisible(btn) ? btn : null;
    },
    inspectSendButton(container) {
      if (!container) return { status: SEND_STATUS.NO_CONTAINER, button: null };
      const btn = container.querySelector(SEARCH_AI_SEL.sendBtn);
      if (!(btn instanceof HTMLButtonElement)) return { status: SEND_STATUS.MISSING, button: null };
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
        return { status: SEND_STATUS.DISABLED, button: btn };
      }
      if (!DomUtils.isVisible(btn)) return { status: SEND_STATUS.HIDDEN, button: btn };
      return { status: SEND_STATUS.READY, button: btn };
    },
    insertNewline(editor) {
      if (!(editor instanceof HTMLTextAreaElement)) return false;
      return DomUtils.insertTextareaNewline(editor);
    },
  });

  // =========================================================================
  // Pillar 5: Guard, Watchdog & Opt-in Debug HUD (future src/core/guard.js)
  // =========================================================================
  const ADAPTERS = [GeminiAdapter, SearchAiModeAdapter];
  const adapter = ADAPTERS.find((a) => a.matches());
  if (!adapter) return;

  const HASH_DEBUG_RE = /(?:^|[#&])wf-debug=([01])(?:&|$)/;

  const state = {
    enabled: Storage.readBool(META.STORAGE_KEY, true),
    debug: Storage.readBool(META.DEBUG_STORAGE_KEY, false),
    debugCollapsed: false,
    debugLog: [],
    composing: false,
    lastCompEnd: -Infinity,
    composerSeen: false,
    transient: null,
    transientTimer: null,
    warn: null,
  };

  let debugHudEls = null;

  function logDebug(type, detail) {
    if (!state.debug) return;
    state.debugLog.push({
      t: Math.round(performance.now()),
      type,
      detail: detail ?? null,
    });
    if (state.debugLog.length > META.DEBUG_LOG_LIMIT) {
      state.debugLog.splice(0, state.debugLog.length - META.DEBUG_LOG_LIMIT);
    }
    renderDebugHud();
  }

  function buildDebugSnapshot() {
    return {
      v: META.VERSION,
      adapter: adapter.id,
      url: `${location.origin}${location.pathname}${location.search}`,
      vp: `${window.innerWidth}x${window.innerHeight}`,
      enabled: state.enabled,
      route: {
        chat: adapter.isChatRoute(),
        expects: adapter.expectsComposer(),
        hasEditor: adapter.hasEditor(),
        composerSeen: state.composerSeen,
      },
      warn: state.warn,
      mount: window[META.STATUS_BAR_KEY]?.getMountInfo?.() || null,
      candidates: adapter.debugCandidates(),
      events: state.debugLog,
    };
  }

  function setDebugEnabled(next, reason) {
    state.debug = Boolean(next);
    Storage.writeBool(META.DEBUG_STORAGE_KEY, state.debug);
    if (state.debug) {
      logDebug('debug-on', reason);
    } else {
      state.debugLog.length = 0;
      renderDebugHud();
    }
  }

  function applyHashDebug() {
    const match = HASH_DEBUG_RE.exec(location.hash || '');
    if (!match) return;
    setDebugEnabled(match[1] === '1', `hash:${match[1]}`);
  }

  function renderDebugHud() {
    if (!state.debug) {
      const existing = document.getElementById(META.DEBUG_HOST_ID);
      if (existing) existing.remove();
      debugHudEls = null;
      return;
    }
    if (!document.body) return;

    if (!debugHudEls || !debugHudEls.host.isConnected) {
      const prev = document.getElementById(META.DEBUG_HOST_ID);
      if (prev) prev.remove();

      const host = document.createElement('div');
      host.id = META.DEBUG_HOST_ID;
      host.style.cssText = DEBUG_HOST_STYLE;

      const shadow = host.attachShadow({ mode: 'open' });
      const css = document.createElement('style');
      css.textContent = DEBUG_HUD_CSS;

      const hud = document.createElement('div');
      hud.className = 'hud';

      const hdr = document.createElement('div');
      hdr.className = 'hdr';

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'title';
      titleBtn.addEventListener('click', () => {
        state.debugCollapsed = !state.debugCollapsed;
        renderDebugHud();
      });

      const refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.className = 'btn';
      refreshBtn.textContent = 'Sync';
      refreshBtn.addEventListener('click', () => {
        renderPill();
        logDebug('manual-sync', location.pathname);
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        const json = JSON.stringify(buildDebugSnapshot(), null, 2);
        const ok = await DomUtils.copyText(json);
        copyBtn.textContent = ok ? 'Copied' : 'Err';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, TIMING.FLASH_MS);
      });

      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'btn danger';
      offBtn.textContent = 'Off';
      offBtn.addEventListener('click', () => setDebugEnabled(false, 'hud-off'));

      const body = document.createElement('pre');
      body.className = 'body';

      hdr.append(titleBtn, refreshBtn, copyBtn, offBtn);
      hud.append(hdr, body);
      shadow.append(css, hud);
      document.body.appendChild(host);

      debugHudEls = { host, hud, titleBtn, body };
    }

    const snap = buildDebugSnapshot();
    const chevron = state.debugCollapsed ? '▸' : '▾';
    debugHudEls.hud.dataset.collapsed = state.debugCollapsed ? '1' : '0';
    debugHudEls.titleBtn.textContent =
      `${chevron} wf-debug v${META.VERSION} · ${snap.adapter} · mount:${snap.mount?.connected ? snap.mount.parentTag : 'none'}`;
    if (!state.debugCollapsed) {
      debugHudEls.body.textContent = JSON.stringify(snap, null, 2);
    }
  }

  function onPillLongPress() {
    setDebugEnabled(!state.debug, 'pill-long-press');
  }

  function renderPill() {
    if (!document.body) return;
    if (!adapter.isChatRoute()) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      renderDebugHud();
      return;
    }

    adapter.ensurePageStyles();
    const bar = getOrCreateStatusBar(adapter.getStatusBarMount);

    if (!state.enabled) {
      bar.setPill(META.PILL_ID, {
        label: COPY.PAUSED_LABEL,
        state: PILL_STATE.OFF,
        title: COPY.PAUSED_TITLE,
        onClick: onPillToggle,
        onLongPress: onPillLongPress,
      });
      renderDebugHud();
      return;
    }

    if (state.transient && performance.now() < state.transient.until) {
      bar.setPill(META.PILL_ID, {
        label: state.transient.label,
        state: state.transient.state,
        title: state.transient.title,
        onClick: onPillToggle,
        onLongPress: onPillLongPress,
      });
      renderDebugHud();
      return;
    }
    state.transient = null;

    if (state.warn) {
      bar.setPill(META.PILL_ID, {
        label: state.warn.label,
        state: PILL_STATE.WARN,
        title: state.warn.title,
        onClick: onPillToggle,
        onLongPress: onPillLongPress,
        allowFixed: true,
      });
      renderDebugHud();
      return;
    }

    bar.setPill(META.PILL_ID, {
      label: state.composerSeen ? COPY.ARMED_LABEL : COPY.INIT_LABEL,
      state: state.composerSeen ? PILL_STATE.OK : PILL_STATE.OFF,
      title: state.composerSeen ? COPY.ARMED_TITLE : COPY.INIT_TITLE,
      onClick: onPillToggle,
      onLongPress: onPillLongPress,
    });
    renderDebugHud();
  }

  function onPillToggle() {
    state.enabled = !state.enabled;
    Storage.writeBool(META.STORAGE_KEY, state.enabled);
    clearTimeout(state.transientTimer);
    state.transient = null;
    state.warn = null;
    logDebug('toggle', state.enabled ? 'enabled' : 'paused');
    renderPill();
  }

  function flashPill(label, pillState, ms = TIMING.FLASH_MS) {
    clearTimeout(state.transientTimer);
    state.transient = {
      label,
      state: pillState,
      title: label,
      until: performance.now() + ms,
    };
    renderPill();
    state.transientTimer = setTimeout(() => {
      state.transient = null;
      renderPill();
    }, ms);
  }

  function warnWatchdog(code, reason, detail) {
    console.warn(META.LOG_PREFIX, reason, detail || '');
    state.warn = {
      code,
      label: `${COPY.WARN_PREFIX} ${reason}`,
      title: `${reason}${COPY.WARN_TITLE_SUFFIX}`,
    };
    logDebug('warn', `${code}:${reason}`);
    renderPill();
  }

  function clearWarn(code) {
    if (state.warn && (!code || state.warn.code === code)) {
      state.warn = null;
    }
  }

  function clearImeGraceIfReady(e) {
    if (!state.composing && InputClassifier.shouldClearImeGrace(e)) {
      state.lastCompEnd = -Infinity;
    }
  }

  function onKeyDown(e) {
    try {
      if (!state.enabled || !e.isTrusted || e.defaultPrevented) return;
      if (!adapter.isChatRoute()) return;
      if (InputClassifier.isImeKey(e)) return;

      if (!InputClassifier.isEnter(e)) {
        clearImeGraceIfReady(e);
        return;
      }

      if (state.composing || e.isComposing) return;

      const editor = adapter.findEditorFromEvent(e);
      if (!editor) return;

      if (performance.now() - state.lastCompEnd < TIMING.IME_GRACE_MS) {
        state.lastCompEnd = -Infinity;
        if (!adapter.isPopupOpen()) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      state.composerSeen = true;
      clearWarn(WARN_CODE.NO_COMPOSER);

      const container = adapter.getComposerContainer(editor);

      if (InputClassifier.isSendCombo(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;

        if (adapter.findActiveStopButton(container)) {
          flashPill(COPY.STREAMING_LABEL, PILL_STATE.BUSY);
          return;
        }

        const sendInfo = adapter.inspectSendButton(container);
        if (sendInfo.status === SEND_STATUS.READY) {
          clearWarn();
          logDebug('key-send', 'ok');
          renderPill();
          sendInfo.button.click();
          return;
        }

        if (sendInfo.status === SEND_STATUS.DISABLED) {
          if (adapter.hasContent(editor, container)) {
            flashPill(COPY.SEND_BUSY_LABEL, PILL_STATE.BUSY);
          }
          return;
        }

        if (adapter.hasContent(editor, container)) {
          const reason = sendInfo.status === SEND_STATUS.NO_CONTAINER
            ? COPY.ERR_NO_CONTAINER
            : COPY.ERR_NO_SEND;
          warnWatchdog(WARN_CODE.NO_SEND, reason, { status: sendInfo.status, container });
        }
        return;
      }

      if (InputClassifier.isPlainEnter(e)) {
        if (adapter.isPopupOpen()) return;
        e.preventDefault();
        e.stopPropagation();
        const ok = adapter.insertNewline(editor);
        logDebug('key-newline', ok ? 'ok' : 'fail');
        if (!ok) {
          warnWatchdog(WARN_CODE.NEWLINE_FAIL, COPY.ERR_NEWLINE_FAIL, { editor });
        }
        return;
      }

      if (InputClassifier.isShiftEnter(e)) return;

      // Fail-closed: swallow any other modified Enter chord (Option+Enter, Cmd+Enter, etc.).
      e.preventDefault();
      e.stopPropagation();
    } catch (err) {
      warnWatchdog(WARN_CODE.KEYDOWN_ERR, COPY.ERR_KEYDOWN, err);
    }
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', clearImeGraceIfReady, true);
  window.addEventListener('compositionstart', () => { state.composing = true; }, true);
  window.addEventListener('compositionend', () => {
    state.composing = false;
    state.lastCompEnd = performance.now();
  }, true);
  window.addEventListener('blur', () => {
    state.composing = false;
    state.lastCompEnd = -Infinity;
  }, true);
  window.addEventListener('hashchange', applyHashDebug);

  function bootUI() {
    let timer = null;

    applyHashDebug();

    function sync() {
      if (!adapter.isChatRoute()) {
        clearWarn(WARN_CODE.NO_COMPOSER);
        renderPill();
        return;
      }
      adapter.ensurePageStyles();
      if (adapter.hasEditor()) {
        state.composerSeen = true;
        clearWarn(WARN_CODE.NO_COMPOSER);
      }
      renderPill();
    }

    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(sync, TIMING.OBSERVER_DEBOUNCE_MS);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', sync);

    logDebug('boot', location.pathname);
    sync();

    setTimeout(() => {
      if (adapter.expectsComposer() && !state.composerSeen && !adapter.hasEditor()) {
        warnWatchdog(WARN_CODE.NO_COMPOSER, COPY.ERR_NO_COMPOSER, { path: location.pathname });
      }
    }, TIMING.BOOT_TIMEOUT_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootUI, { once: true });
  } else {
    bootUI();
  }

  window[META.GUARD_KEY] = Object.freeze({ version: META.VERSION, adapter: adapter.id, state });
})();
