// ==UserScript==
// @name         UAI AI Chat Enter Key Guard
// @namespace    MindTheGapLab.webfiles
// @version      0.3.2
// @description  Enter key guard for Gemini, Google Search AI Mode, Gemini Notebook, and Workspace Gemini (Drive AI & Gmail side panel): Enter/Shift+Enter inserts a newline, Cmd+Enter (macOS) / Ctrl+Enter sends, and stray modified Enter chords are blocked.
// @match        https://gemini.google.com/*
// @match        https://www.google.com/search*
// @match        https://www.google.com/aimode*
// @match        https://google.com/search*
// @match        https://google.com/aimode*
// @match        https://notebook.google.com/*
// @match        https://drive.google.com/*
// @match        https://mail.google.com/*
// @grant        none
// @noframes
// @run-at       document-start
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (window !== window.top) return;

  // =========================================================================
  // Pillar 1: Constants, Enums, Copy & Styles (future src/core/ + src/ui/*.css)
  // =========================================================================
  const META = Object.freeze({
    VERSION: '0.3.2',
    GUARD_KEY: '__wfEnterGuard',
    STATUS_BAR_KEY: '__wfStatusBar',
    PILL_ID: 'enter-guard',
    LOG_PREFIX: '[wf-enter-guard]',
    STORAGE_KEY: 'wf:enter-guard:enabled',
    DEBUG_STORAGE_KEY: 'wf:enter-guard:debug',
    HOST_ID: 'wf-status-bar-host',
    DEBUG_HOST_ID: 'wf-enter-guard-debug-host',
    DEBUG_LOG_LIMIT: 20,
    DEBUG_ANCESTOR_DEPTH: 5,
    DEBUG_SIBLING_LIMIT: 6,
  });

  if (window[META.GUARD_KEY]) return;

  // =========================================================================
  // Shared Cross-Script Telemetry Bus (window.__wfLog)
  // =========================================================================
  function getOrCreateWfLog() {
    if (window.__wfLog && window.__wfLog.__v >= 1) return window.__wfLog;
    const LEVEL_KEY = 'wf:log:level';
    const RANKS = Object.freeze({ silent: 0, warn: 1, info: 2, debug: 3 });
    const MAX_ENTRIES = 200;
    const buf = [];

    const readLevel = () => {
      try {
        const v = localStorage.getItem(LEVEL_KEY);
        return v && Object.prototype.hasOwnProperty.call(RANKS, v) ? v : 'info';
      } catch {
        return 'info';
      }
    };

    let level = readLevel();

    const emit = (lvl, scope, event, data) => {
      const entry = {
        ts: new Date().toISOString(),
        t: Math.round(performance.now()),
        lvl,
        scope,
        event,
        data: data === undefined ? null : data,
      };
      buf.push(entry);
      if (buf.length > MAX_ENTRIES) buf.shift();
      if (RANKS[lvl] > RANKS[level]) return;
      const fn = lvl === 'warn' ? console.warn : (lvl === 'debug' ? console.debug : console.info);
      if (data === undefined) fn(`[wf:${scope}] ${event}`);
      else fn(`[wf:${scope}] ${event}`, data);
    };

    const api = Object.freeze({
      __v: 1,
      get level() { return level; },
      setLevel(next) {
        if (!Object.prototype.hasOwnProperty.call(RANKS, next)) return level;
        level = next;
        try { localStorage.setItem(LEVEL_KEY, next); } catch { /* ignore */ }
        return level;
      },
      scope(name) {
        return Object.freeze({
          warn: (ev, d) => emit('warn', name, ev, d),
          info: (ev, d) => emit('info', name, ev, d),
          debug: (ev, d) => emit('debug', name, ev, d),
        });
      },
      tail(n = 30) { return buf.slice(-n); },
      dump() { return buf.slice(); },
      clear() { buf.length = 0; },
      copy() {
        const txt = JSON.stringify(buf, null, 2);
        try { navigator.clipboard?.writeText(txt); } catch { /* ignore */ }
        return txt;
      },
    });

    try { window.__wfLog = api; } catch { /* isolated world */ }
    return api;
  }

  const log = getOrCreateWfLog().scope('enter-guard');

  const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(
    navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ''
  );

  const SEND_CHORD_LABEL = IS_MAC ? 'Cmd+Enter' : 'Ctrl+Enter';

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
    DELAYED_SNAP_SEC: 3,
  });

  const LAYOUT = Object.freeze({
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    DEBUG_Z_INDEX: 2147483647,
    BAR_HEIGHT_PX: 32,
    DISCLAIMER_INNER_PX: 28,
    NOTEBOOK_SLOT_PX: 34,
    FALLBACK_BOTTOM_PX: 6,
  });

  const MOUNT_MODE = Object.freeze({
    OVERLAY: 'overlay',
    BELOW_OVERLAY: 'below-overlay',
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
    [MOUNT_MODE.BELOW_OVERLAY]: [
      'position:absolute',
      'left:0',
      'right:0',
      'top:100%',
      'margin-top:1px',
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
    ARMED_TITLE: `Enter / Shift+Enter: newline | ${SEND_CHORD_LABEL}: send | Right-click or long-press: debug HUD (click to pause)`,
    PAUSED_LABEL: 'enter:native',
    PAUSED_TITLE: 'Enter Key Guard paused — Enter uses native submit | Right-click or long-press: debug HUD (click to re-enable)',
    INIT_LABEL: 'enter:init',
    INIT_TITLE: 'Enter Key Guard waiting for composer | Right-click or long-press: debug HUD (click to pause)',
    PROBE_LABEL: 'enter:probe',
    PROBE_TITLE: 'Probe-only adapter — Enter stays native | Click, right-click, or long-press: debug HUD',
    STREAMING_LABEL: 'streaming...',
    SEND_BUSY_LABEL: 'send busy...',
    WARN_PREFIX: 'WARN:',
    WARN_TITLE_SUFFIX: ' — right-click or long-press pill for debug HUD (click to reset/toggle)',
    ERR_NO_COMPOSER: 'composer not found',
    ERR_NO_CONTAINER: 'composer container not found',
    ERR_NO_SEND: 'send button not found',
    ERR_NEWLINE_FAIL: 'newline insert failed',
    ERR_KEYDOWN: 'keydown error',
  });

  const STATUS_BAR_CSS = /* css */ `
    :host {
      all: initial;
      container-type: inline-size;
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
      flex-wrap: nowrap;
      gap: 8px;
      padding: 2px 6px;
      pointer-events: none;
    }
    .pill {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      white-space: nowrap;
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

  const PILL_NOWRAP_PATCH_ID = 'wf-pill-nowrap-patch';
  const PILL_NOWRAP_PATCH_CSS = ':host{container-type:inline-size;}.bar{flex-wrap:nowrap;}.pill{white-space:nowrap;flex-shrink:0;}';

  const PILL_MOBILE_PATCH_ID = 'wf-pill-mobile-patch';
  const PILL_MOBILE_PATCH_CSS = [
    '@media (max-width: 600px), (pointer: coarse) {',
    '.bar{gap:5px;max-width:100%;overflow-x:auto;justify-content:flex-start;pointer-events:auto;touch-action:pan-x;scrollbar-width:none;box-sizing:border-box;}',
    '.bar::-webkit-scrollbar{display:none;}',
    '.pill{font-size:11px;padding:4px 8px;gap:5px;}',
    '}',
    '@container (max-width: 460px) {',
    '.bar{gap:5px;max-width:100%;overflow-x:auto;justify-content:flex-start;pointer-events:auto;touch-action:pan-x;scrollbar-width:none;box-sizing:border-box;}',
    '.bar::-webkit-scrollbar{display:none;}',
    '.pill{font-size:11px;padding:4px 8px;gap:5px;}',
    '}',
  ].join('');

  const DEBUG_HUD_CSS = /* css */ `
    :host {
      all: initial;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .hud {
      pointer-events: auto;
      max-width: 720px;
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
    .btn.active {
      border-color: rgba(56, 189, 248, 0.7);
      color: #7dd3fc;
      background: rgba(12, 74, 110, 0.55);
    }
    .btn.danger {
      border-color: rgba(239, 68, 68, 0.45);
      color: #fecaca;
    }
    .body {
      margin: 0;
      padding: 8px;
      max-height: 44vh;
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
      return IS_MAC
        ? e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
        : e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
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
    formatMods(e) {
      const mods = [];
      if (e.ctrlKey) mods.push('C');
      if (e.metaKey) mods.push('M');
      if (e.altKey) mods.push('A');
      if (e.shiftKey) mods.push('S');
      return mods.length ? mods.join('+') : 'plain';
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
    injectShadowStyleOnce(shadow, id, cssText) {
      if (!shadow || shadow.getElementById(id)) return;
      const style = document.createElement('style');
      style.id = id;
      style.textContent = cssText;
      shadow.appendChild(style);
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
    formatRect(r) {
      return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}..${Math.round(r.bottom)}`;
    },
    shortCls(el, max = 40) {
      return typeof el?.className === 'string' ? el.className.trim().slice(0, max) : '';
    },
    normalizeBg(bg) {
      return bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? bg : 'transparent';
    },
    inspectEl(name, el) {
      if (!(el instanceof HTMLElement)) return { name, exists: false };
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const ov = s.overflowX === s.overflowY ? s.overflow : `${s.overflowX}/${s.overflowY}`;
      return {
        name,
        exists: true,
        tag: el.tagName.toLowerCase(),
        layoutBox: this.isLayoutBox(el),
        visible: this.isVisible(el),
        pos: s.position,
        disp: s.display,
        ov,
        bg: this.normalizeBg(s.backgroundColor),
        vis: s.visibility,
        op: s.opacity,
        mb: s.marginBottom !== '0px' ? s.marginBottom : undefined,
        pb: s.paddingBottom !== '0px' ? s.paddingBottom : undefined,
        rect: this.formatRect(r),
        gapBtm: Math.round(window.innerHeight - r.bottom),
      };
    },
    inspectNode(el, includeSiblings = false) {
      if (!(el instanceof HTMLElement)) return null;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const ov = s.overflowX === s.overflowY ? s.overflow : `${s.overflowX}/${s.overflowY}`;
      const info = {
        tag: el.tagName.toLowerCase(),
        id: el.id || undefined,
        cls: this.shortCls(el, 48) || undefined,
        role: el.getAttribute('role') || undefined,
        xid: el.getAttribute('data-xid') || el.getAttribute('data-test-id') || undefined,
        pos: s.position,
        disp: s.display,
        dir: s.display.includes('flex') ? s.flexDirection : undefined,
        ov,
        z: s.zIndex !== 'auto' ? s.zIndex : undefined,
        bg: this.normalizeBg(s.backgroundColor),
        vis: s.visibility !== 'visible' ? s.visibility : undefined,
        op: s.opacity !== '1' ? s.opacity : undefined,
        mb: s.marginBottom !== '0px' ? s.marginBottom : undefined,
        pb: s.paddingBottom !== '0px' ? s.paddingBottom : undefined,
        rect: this.formatRect(r),
        gapBtm: Math.round(window.innerHeight - r.bottom),
        kids: el.children.length,
      };
      if (includeSiblings && el.parentElement) {
        const siblings = [...el.parentElement.children];
        const idx = siblings.indexOf(el);
        const after = siblings
          .slice(idx + 1, idx + 1 + META.DEBUG_SIBLING_LIMIT)
          .filter((sib) => sib instanceof HTMLElement && sib.id !== META.HOST_ID && sib.id !== META.DEBUG_HOST_ID)
          .map((sib) => {
            const sr = sib.getBoundingClientRect();
            const ss = getComputedStyle(sib);
            return {
              tag: sib.tagName.toLowerCase(),
              id: sib.id || undefined,
              cls: this.shortCls(sib, 32) || undefined,
              pos: ss.position,
              bg: this.normalizeBg(ss.backgroundColor),
              h: Math.round(sr.height),
              y: `${Math.round(sr.top)}..${Math.round(sr.bottom)}`,
              vis: this.isVisible(sib),
            };
          });
        if (after.length > 0) info.nextSibs = after;
      }
      return info;
    },
    inspectAncestors(startEl, depth = META.DEBUG_ANCESTOR_DEPTH) {
      if (!(startEl instanceof HTMLElement)) return [];
      const chain = [];
      let cur = startEl;
      for (let i = 0; i <= depth && cur instanceof HTMLElement; i += 1, cur = cur.parentElement) {
        chain.push({ depth: i, ...this.inspectNode(cur, i < 3) });
        if (cur === document.body) break;
      }
      return chain;
    },
    summarizeButtons(scopeRoot, limit = 16) {
      if (!(scopeRoot instanceof HTMLElement)) return [];
      return [...scopeRoot.querySelectorAll('button')].slice(0, limit).map((b) => {
        const r = b.getBoundingClientRect();
        const iconEl = b.querySelector('mat-icon, [aria-hidden="true"]');
        const icon = iconEl?.textContent?.trim().slice(0, 24) || undefined;
        const text = (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24) || undefined;
        return {
          xid: b.getAttribute('data-xid') || b.getAttribute('data-test-id') || undefined,
          cls: this.shortCls(b, 32) || undefined,
          type: b.getAttribute('type') || undefined,
          aria: b.getAttribute('aria-label')?.slice(0, 40) || undefined,
          icon,
          text,
          dis: b.disabled || b.getAttribute('aria-disabled') === 'true' || undefined,
          vis: this.isVisible(b),
          rect: this.formatRect(r),
        };
      });
    },
    probeComposers(scopeRoot) {
      const summarizeInput = (el) => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id || undefined,
          cls: this.shortCls(el, 32) || undefined,
          role: el.getAttribute('role') || undefined,
          aria: el.getAttribute('aria-label')?.slice(0, 40) || undefined,
          ph: el.getAttribute('placeholder')?.slice(0, 40) || undefined,
          dph: el.getAttribute('data-placeholder')?.slice(0, 40) || undefined,
          parentTag: el.parentElement?.tagName.toLowerCase() || undefined,
          parentCls: this.shortCls(el.parentElement, 32) || undefined,
          vis: this.isVisible(el),
          rect: this.formatRect(r),
        };
      };
      const textareas = [...document.querySelectorAll('textarea')].slice(0, 8).map(summarizeInput);
      const editables = [...document.querySelectorAll('[contenteditable="true"]')].slice(0, 8).map(summarizeInput);
      const scopedButtons = this.summarizeButtons(scopeRoot, 16);
      return { textareas, editables, scopedButtons };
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
    insertEditableNewline(editor) {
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
  function ensureStatusBarPatches() {
    const shadow = document.getElementById(META.HOST_ID)?.shadowRoot;
    if (!shadow) return;
    DomUtils.injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    DomUtils.injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
  }

  function getOrCreateStatusBar(mountResolver) {
    if (window[META.STATUS_BAR_KEY]) {
      window[META.STATUS_BAR_KEY].setMountResolver?.(mountResolver);
      ensureStatusBarPatches();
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
    DomUtils.injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    DomUtils.injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);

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
          visible: DomUtils.isVisible(host),
          mode: host.dataset.wfMode || null,
          parentTag: host.parentElement?.tagName.toLowerCase() || null,
          parentCls: DomUtils.shortCls(host.parentElement, 40) || null,
          rect: r ? DomUtils.formatRect(r) : null,
          gapBtm: r ? Math.round(window.innerHeight - r.bottom) : null,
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
            if (ev.button !== 0) return;
            keepFocus(ev);
            clearPress();
            const lp = longPressHandlers.get(id);
            if (!lp) return;
            pressTimer = setTimeout(() => {
              pressTimer = null;
              suppressClick = true;
              lp('pill-long-press');
            }, TIMING.LONG_PRESS_MS);
          });
          btn.addEventListener('pointerup', clearPress);
          btn.addEventListener('pointercancel', clearPress);
          btn.addEventListener('pointerleave', clearPress);
          btn.addEventListener('mousedown', (ev) => {
            if (ev.button === 0) keepFocus(ev);
          });
          btn.addEventListener('contextmenu', (ev) => {
            const lp = longPressHandlers.get(id);
            if (!lp) return;
            ev.preventDefault();
            ev.stopPropagation();
            clearPress();
            lp('pill-contextmenu');
          });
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
    sendBtnFallback: '[data-test-id="send-button-container"] button, button[aria-label="Send message"]',
    stopBtn: 'gem-icon-button.send-button.stop button, [data-test-id="send-button-container"] .send-button.stop button, button[aria-label="Stop response"]',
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
    getPrimaryEditor() {
      return document.querySelector(GEMINI_SEL.editor);
    },
    debugAnchor() {
      return document.querySelector(GEMINI_SEL.memoryContainer) ||
        document.querySelector(GEMINI_SEL.disclaimer) ||
        document.querySelector(GEMINI_SEL.container) ||
        document.querySelector(GEMINI_SEL.inputArea);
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
      return Boolean(this.getPrimaryEditor());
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
      return editor?.closest?.(GEMINI_SEL.memoryContainer) ||
        editor?.closest?.(GEMINI_SEL.container) ||
        editor?.closest?.(GEMINI_SEL.inputArea) ||
        document.querySelector(GEMINI_SEL.container) ||
        document.querySelector(GEMINI_SEL.inputArea);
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
      if (container?.matches?.(GEMINI_SEL.memoryContainer)) return null;
      const scope = container || document;
      const btn = scope.querySelector(GEMINI_SEL.stopBtn);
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
            .find((b) => !b.closest(GEMINI_SEL.stopWrapper) && b.getAttribute('aria-label') !== 'Stop response') ||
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
      return DomUtils.insertEditableNewline(editor);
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
        return { parent: plate, mode: MOUNT_MODE.BELOW_OVERLAY };
      }
      return null;
    },
    getPrimaryEditor() {
      return findSearchAiPlate()?.querySelector('textarea') || null;
    },
    debugAnchor() {
      return findSearchAiPlate();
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
      return Boolean(this.getPrimaryEditor());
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
  // Pillar 4C: Site Adapter — Gemini Notebook (future src/adapters/notebook.js)
  // =========================================================================
  const NOTEBOOK_SEL = Object.freeze({
    omnibar: 'omnibar',
    omnibarContainer: 'omnibar .omnibar-container',
    queryBox: 'omnibar .query-box, .query-box',
    editor: 'omnibar textarea.query-box-input, .query-box-input-wrapper textarea.query-box-input',
    bottomRight: '.bottom-right-container',
    disclaimer: 'omnibar .disclaimer',
    overlayPopup: '.cdk-overlay-container [role="menu"], .cdk-overlay-container [role="listbox"], .cdk-overlay-container [role="option"]',
  });

  const NOTEBOOK_HOST_RE = /^notebook\.google\.com$/;
  const NOTEBOOK_ROUTE_RE = /^(?:\/u\/\d+)?\/notebook\/.+/;
  const NOTEBOOK_PAGE_STYLE_ID = 'wf-notebook-hide-disclaimer';
  const NOTEBOOK_PAGE_CSS = /* css */ `
    ${NOTEBOOK_SEL.disclaimer} {
      position: relative !important;
      box-sizing: border-box !important;
      visibility: hidden !important;
      pointer-events: none !important;
      height: ${LAYOUT.NOTEBOOK_SLOT_PX}px !important;
      min-height: ${LAYOUT.NOTEBOOK_SLOT_PX}px !important;
      padding: 0 !important;
      margin: 0 !important;
      font-size: 0 !important;
      line-height: 0 !important;
    }
  `;

  function isNotebookButtonDisabled(btn) {
    return btn.disabled || btn.getAttribute('aria-disabled') === 'true';
  }

  function getNotebookButtonIcon(btn) {
    return btn.querySelector('mat-icon')?.textContent?.trim().toLowerCase() || '';
  }

  function isNotebookStopButton(btn) {
    const icon = getNotebookButtonIcon(btn);
    if (icon === 'stop' || icon === 'stop_circle') return true;
    return /\bstop\b/i.test(btn.getAttribute('aria-label') || '');
  }

  const NotebookAdapter = Object.freeze({
    id: 'gemini-notebook',
    matches() {
      return NOTEBOOK_HOST_RE.test(location.hostname);
    },
    isChatRoute() {
      return NOTEBOOK_ROUTE_RE.test(location.pathname);
    },
    expectsComposer() {
      return this.isChatRoute();
    },
    ensurePageStyles() {
      DomUtils.injectStyleOnce(NOTEBOOK_PAGE_STYLE_ID, NOTEBOOK_PAGE_CSS);
    },
    getStatusBarMount() {
      const disclaimer = document.querySelector(NOTEBOOK_SEL.disclaimer);
      if (DomUtils.isLayoutBox(disclaimer)) {
        return { parent: disclaimer, mode: MOUNT_MODE.OVERLAY };
      }
      const omnibarContainer = document.querySelector(NOTEBOOK_SEL.omnibarContainer);
      if (DomUtils.isLayoutBox(omnibarContainer)) {
        return { parent: omnibarContainer, mode: MOUNT_MODE.FLOW };
      }
      const queryBox = document.querySelector(NOTEBOOK_SEL.queryBox);
      if (DomUtils.isLayoutBox(queryBox)) {
        return { parent: queryBox, mode: MOUNT_MODE.FLOW };
      }
      return null;
    },
    getPrimaryEditor() {
      return document.querySelector(NOTEBOOK_SEL.editor);
    },
    debugAnchor() {
      return document.querySelector(NOTEBOOK_SEL.disclaimer) ||
        document.querySelector(NOTEBOOK_SEL.omnibarContainer) ||
        document.querySelector(NOTEBOOK_SEL.queryBox);
    },
    debugCandidates() {
      const editor = this.getPrimaryEditor();
      const container = editor ? this.getComposerContainer(editor) : null;
      return [
        DomUtils.inspectEl('disclaimer', document.querySelector(NOTEBOOK_SEL.disclaimer)),
        DomUtils.inspectEl('omnibarContainer', document.querySelector(NOTEBOOK_SEL.omnibarContainer)),
        DomUtils.inspectEl('queryBox', document.querySelector(NOTEBOOK_SEL.queryBox)),
        DomUtils.inspectEl('form', container),
        DomUtils.inspectEl('editor', editor),
      ];
    },
    hasEditor() {
      return Boolean(this.getPrimaryEditor());
    },
    findEditorFromEvent(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      for (const node of path) {
        if (!(node instanceof HTMLTextAreaElement)) continue;
        if (node.matches(NOTEBOOK_SEL.editor)) return node;
      }
      return null;
    },
    getComposerContainer(editor) {
      return editor.closest('form') ||
        editor.closest(NOTEBOOK_SEL.queryBox) ||
        editor.closest(NOTEBOOK_SEL.omnibar);
    },
    isPopupOpen() {
      for (const node of document.querySelectorAll(NOTEBOOK_SEL.overlayPopup)) {
        if (DomUtils.isVisible(node)) return true;
      }
      return false;
    },
    hasContent(editor) {
      return editor instanceof HTMLTextAreaElement && editor.value.trim().length > 0;
    },
    findActiveStopButton(container) {
      if (!container) return null;
      const scoped = container.querySelector(NOTEBOOK_SEL.bottomRight) || container;
      const btn = [...scoped.querySelectorAll('button')].find(isNotebookStopButton) || null;
      if (!(btn instanceof HTMLButtonElement)) return null;
      return !isNotebookButtonDisabled(btn) && DomUtils.isVisible(btn) ? btn : null;
    },
    inspectSendButton(container) {
      if (!container) return { status: SEND_STATUS.NO_CONTAINER, button: null };
      const scoped = container.querySelector(NOTEBOOK_SEL.bottomRight) || container;
      const buttons = [...scoped.querySelectorAll('button')];
      const btn = buttons.find((b) => !isNotebookStopButton(b) && b.type === 'submit') ||
        buttons.find((b) => {
          if (isNotebookStopButton(b)) return false;
          const icon = getNotebookButtonIcon(b);
          return icon === 'arrow_upward' || icon === 'send';
        }) ||
        null;
      if (!(btn instanceof HTMLButtonElement)) return { status: SEND_STATUS.MISSING, button: null };
      if (isNotebookButtonDisabled(btn)) return { status: SEND_STATUS.DISABLED, button: btn };
      if (!DomUtils.isVisible(btn)) return { status: SEND_STATUS.HIDDEN, button: btn };
      return { status: SEND_STATUS.READY, button: btn };
    },
    insertNewline(editor) {
      if (!(editor instanceof HTMLTextAreaElement)) return false;
      return DomUtils.insertTextareaNewline(editor);
    },
  });

  // =========================================================================
  // Pillar 4D: Site Adapter — Workspace Gemini (Drive AI & Gmail Side Panel)
  // Shared Wiz footer component (footer.IND6xd / jscontroller="q9d2Hb")
  // =========================================================================
  const WORKSPACE_SEL = Object.freeze({
    editor: 'div[jsname="ZeIRi"][contenteditable="true"]',
    sendBtn: 'button[jsname="LgbsSe"]',
    sendBtnFallback: 'button[aria-label="Submit"]',
    disclaimerCls: '.W37tNe',
    disclaimerLink: 'a[href*="gw_gemini_responses"]',
  });

  const WORKSPACE_HOSTS = Object.freeze(new Set(['drive.google.com', 'mail.google.com']));
  const WORKSPACE_PAGE_STYLE_ID = 'wf-workspace-hide-disclaimer';
  const WORKSPACE_PAGE_CSS = /* css */ `
    [data-wf-ws-disclaimer="1"] {
      position: relative !important;
      box-sizing: border-box !important;
      min-height: ${LAYOUT.BAR_HEIGHT_PX}px !important;
      padding: 2px 0 !important;
      margin: 0 !important;
    }
    [data-wf-ws-disclaimer="1"] > :not(#${META.HOST_ID}) {
      visibility: hidden !important;
      pointer-events: none !important;
    }
  `;

  function isWorkspaceFooter(footer) {
    if (!(footer instanceof HTMLElement) || !footer.isConnected) return false;
    return Boolean(
      footer.querySelector(WORKSPACE_SEL.sendBtn) ||
      footer.querySelector(WORKSPACE_SEL.disclaimerLink)
    );
  }

  function findWorkspaceFooter(fromEditor) {
    if (fromEditor instanceof HTMLElement) {
      const footer = fromEditor.closest('footer');
      return isWorkspaceFooter(footer) ? footer : null;
    }
    const editors = document.querySelectorAll(`footer ${WORKSPACE_SEL.editor}`);
    for (const ed of editors) {
      const footer = ed.closest('footer');
      if (isWorkspaceFooter(footer) && DomUtils.isLayoutBox(footer)) return footer;
    }
    return null;
  }

  function findWorkspaceDisclaimer(footer) {
    if (!footer) return null;
    const byCls = footer.querySelector(WORKSPACE_SEL.disclaimerCls);
    if (byCls instanceof HTMLElement) return byCls;
    const linkParent = footer.querySelector(WORKSPACE_SEL.disclaimerLink)?.parentElement;
    return linkParent instanceof HTMLElement && linkParent !== footer ? linkParent : null;
  }

  const WorkspaceGeminiAdapter = Object.freeze({
    id: 'workspace-gemini',
    matches() {
      return WORKSPACE_HOSTS.has(location.hostname);
    },
    isChatRoute() {
      return Boolean(findWorkspaceFooter());
    },
    expectsComposer() {
      return false;
    },
    ensurePageStyles() {
      DomUtils.injectStyleOnce(WORKSPACE_PAGE_STYLE_ID, WORKSPACE_PAGE_CSS);
    },
    getStatusBarMount() {
      const footer = findWorkspaceFooter();
      if (!footer) return null;
      const disclaimer = findWorkspaceDisclaimer(footer);
      if (DomUtils.isLayoutBox(disclaimer)) {
        if (disclaimer.dataset.wfWsDisclaimer !== '1') disclaimer.dataset.wfWsDisclaimer = '1';
        return { parent: disclaimer, mode: MOUNT_MODE.OVERLAY };
      }
      if (DomUtils.isLayoutBox(footer)) {
        return { parent: footer, mode: MOUNT_MODE.FLOW };
      }
      return null;
    },
    getPrimaryEditor() {
      return findWorkspaceFooter()?.querySelector(WORKSPACE_SEL.editor) || null;
    },
    debugAnchor() {
      const footer = findWorkspaceFooter();
      return findWorkspaceDisclaimer(footer) || footer;
    },
    debugCandidates() {
      const footer = findWorkspaceFooter();
      return [
        DomUtils.inspectEl('disclaimer', findWorkspaceDisclaimer(footer)),
        DomUtils.inspectEl('footer', footer),
        DomUtils.inspectEl('editor', footer?.querySelector(WORKSPACE_SEL.editor) || null),
        DomUtils.inspectEl('sendBtn', footer?.querySelector(WORKSPACE_SEL.sendBtn) || null),
      ];
    },
    hasEditor() {
      return Boolean(this.getPrimaryEditor());
    },
    findEditorFromEvent(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      for (const node of path) {
        if (!(node instanceof Element)) continue;
        const ed = node.matches(WORKSPACE_SEL.editor) ? node : node.closest(WORKSPACE_SEL.editor);
        if (ed instanceof HTMLElement && findWorkspaceFooter(ed)) return ed;
      }
      return null;
    },
    getComposerContainer(editor) {
      return findWorkspaceFooter(editor);
    },
    isPopupOpen() {
      const ed = this.getPrimaryEditor();
      return Boolean(ed && ed.getAttribute('aria-expanded') === 'true');
    },
    hasContent(editor) {
      const text = (editor.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
      return text.length > 0;
    },
    findActiveStopButton(container) {
      if (!container) return null;
      const btn = [...container.querySelectorAll('button')].find((b) => {
        if (b.getAttribute('jsname') === 'LgbsSe') return false;
        return /\bstop\b/i.test(b.getAttribute('aria-label') || '');
      });
      if (!(btn instanceof HTMLButtonElement)) return null;
      const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
      return !disabled && DomUtils.isVisible(btn) ? btn : null;
    },
    inspectSendButton(container) {
      if (!container) return { status: SEND_STATUS.NO_CONTAINER, button: null };
      const btn = container.querySelector(WORKSPACE_SEL.sendBtn) ||
        container.querySelector(WORKSPACE_SEL.sendBtnFallback);
      if (!(btn instanceof HTMLButtonElement)) return { status: SEND_STATUS.MISSING, button: null };
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
        return { status: SEND_STATUS.DISABLED, button: btn };
      }
      if (!DomUtils.isVisible(btn)) return { status: SEND_STATUS.HIDDEN, button: btn };
      return { status: SEND_STATUS.READY, button: btn };
    },
    insertNewline(editor) {
      return DomUtils.insertEditableNewline(editor);
    },
  });

  // =========================================================================
  // Pillar 5: Guard, Watchdog & Opt-in Debug HUD (future src/core/guard.js)
  // =========================================================================
  const ADAPTERS = [GeminiAdapter, SearchAiModeAdapter, NotebookAdapter, WorkspaceGeminiAdapter];
  const adapter = ADAPTERS.find((a) => a.matches());
  if (!adapter) return;

  const state = {
    enabled: Storage.readBool(META.STORAGE_KEY, true),
    debug: Storage.readBool(META.DEBUG_STORAGE_KEY, false),
    debugCollapsed: false,
    debugLog: [],
    debugFrozenSnap: null,
    debugCountdownLeft: 0,
    composing: false,
    lastCompEnd: -Infinity,
    composerSeen: false,
    transient: null,
    transientTimer: null,
    warn: null,
  };

  let debugHudEls = null;
  let debugCountdownTimer = null;
  let debugResizeObs = null;
  let debugObservedAnchor = null;
  let lastDebugAnchorSize = null;
  let lastDebugMountSig = null;

  function clearDebugCountdown() {
    if (debugCountdownTimer !== null) {
      clearInterval(debugCountdownTimer);
      debugCountdownTimer = null;
    }
    state.debugCountdownLeft = 0;
  }

  function disconnectDebugResizeObserver() {
    if (debugResizeObs) {
      debugResizeObs.disconnect();
      debugResizeObs = null;
    }
    debugObservedAnchor = null;
    lastDebugAnchorSize = null;
  }

  function syncDebugResizeObserver() {
    if (!state.debug || typeof ResizeObserver !== 'function') {
      disconnectDebugResizeObserver();
      return;
    }
    const anchor = adapter.debugAnchor();
    if (!(anchor instanceof HTMLElement) || !anchor.isConnected) {
      disconnectDebugResizeObserver();
      return;
    }
    if (anchor === debugObservedAnchor && debugResizeObs) return;

    disconnectDebugResizeObserver();
    debugObservedAnchor = anchor;
    const initRect = anchor.getBoundingClientRect();
    lastDebugAnchorSize = `${Math.round(initRect.width)}x${Math.round(initRect.height)}`;
    debugResizeObs = new ResizeObserver(() => {
      if (!state.debug || !anchor.isConnected) return;
      const r = anchor.getBoundingClientRect();
      const next = `${Math.round(r.width)}x${Math.round(r.height)}`;
      if (next !== lastDebugAnchorSize) {
        const prev = lastDebugAnchorSize;
        lastDebugAnchorSize = next;
        logDebug('anchor-resize', `${prev}->${next}@${Math.round(r.top)}..${Math.round(r.bottom)}`);
      }
    });
    debugResizeObs.observe(anchor);
  }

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

  function buildDebugSnapshot(captureReason = 'live') {
    const editor = adapter.getPrimaryEditor();
    const container = editor ? adapter.getComposerContainer(editor) : null;
    const anchor = adapter.debugAnchor();
    const mountInfo = window[META.STATUS_BAR_KEY]?.getMountInfo?.() || null;
    const sendInfo = adapter.inspectSendButton(container);
    const stopBtn = adapter.findActiveStopButton(container);
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const vv = window.visualViewport;

    return {
      v: META.VERSION,
      capture: captureReason,
      adapter: adapter.id,
      probeOnly: Boolean(adapter.probeOnly) || undefined,
      url: `${location.origin}${location.pathname}${location.search}`,
      env: {
        isMac: IS_MAC,
        vp: `${window.innerWidth}x${window.innerHeight}`,
        vvp: vv
          ? `${Math.round(vv.width)}x${Math.round(vv.height)}@y${Math.round(vv.offsetTop)}@${Number(vv.scale.toFixed(2))}x`
          : null,
        dpr: window.devicePixelRatio,
        pointer: window.matchMedia?.('(pointer: coarse)').matches ? 'coarse' : 'fine',
        touch: navigator.maxTouchPoints || 0,
        ua: navigator.userAgent,
      },
      enabled: state.enabled,
      route: {
        chat: adapter.isChatRoute(),
        expects: adapter.expectsComposer(),
        hasEditor: adapter.hasEditor(),
        composerSeen: state.composerSeen,
      },
      composer: {
        hasContent: editor ? adapter.hasContent(editor, container) : false,
        popupOpen: adapter.isPopupOpen(),
        stopActive: Boolean(stopBtn),
        sendStatus: sendInfo.status,
        sendBtn: sendInfo.button ? DomUtils.inspectEl('send', sendInfo.button) : null,
        activeEl: active ? {
          tag: active.tagName.toLowerCase(),
          id: active.id || undefined,
          cls: DomUtils.shortCls(active, 32) || undefined,
          role: active.getAttribute('role') || undefined,
          ce: active.isContentEditable || undefined,
          isEditor: active === editor,
        } : null,
      },
      warn: state.warn,
      mount: mountInfo,
      candidates: adapter.debugCandidates(),
      ancestors: DomUtils.inspectAncestors(anchor),
      probe: DomUtils.probeComposers(container || anchor),
      extra: adapter.debugExtra ? adapter.debugExtra() : undefined,
      events: state.debugLog,
    };
  }

  function setDebugEnabled(next, reason) {
    state.debug = Boolean(next);
    Storage.writeBool(META.DEBUG_STORAGE_KEY, state.debug);
    clearDebugCountdown();
    state.debugFrozenSnap = null;
    log.info('debug-hud', { enabled: state.debug, reason });
    if (state.debug) {
      lastDebugMountSig = null;
      syncDebugResizeObserver();
      logDebug('debug-on', reason);
    } else {
      state.debugLog.length = 0;
      lastDebugMountSig = null;
      disconnectDebugResizeObserver();
      renderDebugHud();
    }
  }

  function startDelayedCapture() {
    if (debugCountdownTimer !== null) {
      clearDebugCountdown();
      renderDebugHud();
      return;
    }
    state.debugFrozenSnap = null;
    state.debugCountdownLeft = TIMING.DELAYED_SNAP_SEC;
    renderDebugHud();

    debugCountdownTimer = setInterval(() => {
      state.debugCountdownLeft -= 1;
      if (state.debugCountdownLeft <= 0) {
        clearDebugCountdown();
        const snap = buildDebugSnapshot(`delayed-${TIMING.DELAYED_SNAP_SEC}s`);
        state.debugFrozenSnap = snap;
        logDebug('delayed-snap', snap.mount?.rect || 'unmounted');
      } else {
        renderDebugHud();
      }
    }, 1000);
  }

  function renderDebugHud() {
    if (!state.debug) {
      const existing = document.getElementById(META.DEBUG_HOST_ID);
      if (existing) existing.remove();
      debugHudEls = null;
      return;
    }
    if (!document.body) return;

    syncDebugResizeObserver();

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

      const syncBtn = document.createElement('button');
      syncBtn.type = 'button';
      syncBtn.className = 'btn';
      syncBtn.textContent = 'Sync';
      syncBtn.title = 'Unfreeze and re-sync pill & live snapshot';
      syncBtn.addEventListener('click', () => {
        clearDebugCountdown();
        state.debugFrozenSnap = null;
        renderPill();
        logDebug('manual-sync', location.pathname);
      });

      const delayBtn = document.createElement('button');
      delayBtn.type = 'button';
      delayBtn.className = 'btn';
      delayBtn.textContent = `${TIMING.DELAYED_SNAP_SEC}s`;
      delayBtn.title = `Capture and freeze snapshot after ${TIMING.DELAYED_SNAP_SEC}s (useful for unfocused/collapsed states)`;
      delayBtn.addEventListener('click', startDelayedCapture);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        const snap = state.debugFrozenSnap || buildDebugSnapshot('copy');
        const json = JSON.stringify(snap, null, 2);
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

      hdr.append(titleBtn, syncBtn, delayBtn, copyBtn, offBtn);
      hud.append(hdr, body);
      shadow.append(css, hud);
      document.body.appendChild(host);

      debugHudEls = { host, hud, titleBtn, delayBtn, body };
    }

    const snap = state.debugFrozenSnap || buildDebugSnapshot('live');
    const chevron = state.debugCollapsed ? '▸' : '▾';
    const modeTag = state.debugFrozenSnap ? ' · FROZEN' : '';
    debugHudEls.hud.dataset.collapsed = state.debugCollapsed ? '1' : '0';
    debugHudEls.titleBtn.textContent =
      `${chevron} wf-debug v${META.VERSION} · ${snap.adapter} · mount:${snap.mount?.connected ? snap.mount.parentTag : 'none'}${modeTag}`;

    if (state.debugCountdownLeft > 0) {
      debugHudEls.delayBtn.textContent = `${state.debugCountdownLeft}s...`;
      debugHudEls.delayBtn.classList.add('active');
    } else if (state.debugFrozenSnap) {
      debugHudEls.delayBtn.textContent = `${TIMING.DELAYED_SNAP_SEC}s*`;
      debugHudEls.delayBtn.classList.add('active');
    } else {
      debugHudEls.delayBtn.textContent = `${TIMING.DELAYED_SNAP_SEC}s`;
      debugHudEls.delayBtn.classList.remove('active');
    }

    if (!state.debugCollapsed) {
      debugHudEls.body.textContent = JSON.stringify(snap, null, 2);
    }
  }

  function onPillDebugToggle(source) {
    setDebugEnabled(!state.debug, source || 'pill-long-press');
  }

  function trackDebugMountChange() {
    if (!state.debug) return;
    const m = window[META.STATUS_BAR_KEY]?.getMountInfo?.();
    const sig = m ? `${m.connected}|${m.mode}|${m.parentTag}|${m.rect}` : 'none';
    if (sig !== lastDebugMountSig) {
      lastDebugMountSig = sig;
      logDebug('mount-change', sig);
    }
  }

  function renderPill() {
    if (!document.body) return;
    if (!adapter.isChatRoute()) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      trackDebugMountChange();
      renderDebugHud();
      return;
    }

    adapter.ensurePageStyles();
    const bar = getOrCreateStatusBar(adapter.getStatusBarMount);

    if (adapter.probeOnly) {
      bar.setPill(META.PILL_ID, {
        label: COPY.PROBE_LABEL,
        state: PILL_STATE.BUSY,
        title: COPY.PROBE_TITLE,
        onClick: () => onPillDebugToggle('pill-click-probe'),
        onLongPress: onPillDebugToggle,
        allowFixed: true,
      });
      trackDebugMountChange();
      renderDebugHud();
      return;
    }

    if (!state.enabled) {
      bar.setPill(META.PILL_ID, {
        label: COPY.PAUSED_LABEL,
        state: PILL_STATE.OFF,
        title: COPY.PAUSED_TITLE,
        onClick: onPillToggle,
        onLongPress: onPillDebugToggle,
      });
      trackDebugMountChange();
      renderDebugHud();
      return;
    }

    if (state.transient && performance.now() < state.transient.until) {
      bar.setPill(META.PILL_ID, {
        label: state.transient.label,
        state: state.transient.state,
        title: state.transient.title,
        onClick: onPillToggle,
        onLongPress: onPillDebugToggle,
      });
      trackDebugMountChange();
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
        onLongPress: onPillDebugToggle,
        allowFixed: true,
      });
      trackDebugMountChange();
      renderDebugHud();
      return;
    }

    bar.setPill(META.PILL_ID, {
      label: state.composerSeen ? COPY.ARMED_LABEL : COPY.INIT_LABEL,
      state: state.composerSeen ? PILL_STATE.OK : PILL_STATE.OFF,
      title: state.composerSeen ? COPY.ARMED_TITLE : COPY.INIT_TITLE,
      onClick: onPillToggle,
      onLongPress: onPillDebugToggle,
    });
    trackDebugMountChange();
    renderDebugHud();
  }

  function onPillToggle() {
    state.enabled = !state.enabled;
    Storage.writeBool(META.STORAGE_KEY, state.enabled);
    clearTimeout(state.transientTimer);
    state.transient = null;
    state.warn = null;
    log.info('toggle', { enabled: state.enabled, adapter: adapter.id });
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
    log.warn(code, { reason, adapter: adapter.id, detail: detail || null });
    state.warn = {
      code,
      label: `${COPY.WARN_PREFIX} ${reason}`,
      title: `${reason}${COPY.WARN_TITLE_SUFFIX}`,
    };
    logDebug('warn', `${code}:${reason}`);
    renderPill();
  }

  function clearWarn(code, reason) {
    if (state.warn && (!code || state.warn.code === code)) {
      const prev = state.warn.code;
      state.warn = null;
      if (reason) log.info('warn-cleared', { code: prev, reason });
    }
  }

  function clearImeGraceIfReady(e) {
    if (!state.composing && InputClassifier.shouldClearImeGrace(e)) {
      state.lastCompEnd = -Infinity;
    }
  }

  function onKeyDown(e) {
    try {
      if (adapter.probeOnly) return;
      if (!state.enabled || !e.isTrusted || e.defaultPrevented) return;
      if (!adapter.isChatRoute()) return;
      if (InputClassifier.isImeKey(e)) return;

      if (!InputClassifier.isEnter(e)) {
        clearImeGraceIfReady(e);
        return;
      }

      const mods = InputClassifier.formatMods(e);

      if (state.composing || e.isComposing) {
        logDebug('key-enter', `${mods}:ime-composing`);
        return;
      }

      let editor = adapter.findEditorFromEvent(e);
      if (!editor) {
        logDebug('key-enter', `${mods}:outside-editor`);
        return;
      }
      if (!editor.isConnected) {
        editor = adapter.getPrimaryEditor() || editor;
      }

      if (performance.now() - state.lastCompEnd < TIMING.IME_GRACE_MS) {
        state.lastCompEnd = -Infinity;
        if (!adapter.isPopupOpen()) {
          e.preventDefault();
          e.stopPropagation();
        }
        logDebug('key-enter', `${mods}:ime-grace`);
        return;
      }

      state.composerSeen = true;
      clearWarn(WARN_CODE.NO_COMPOSER, 'editor-keydown');

      const container = adapter.getComposerContainer(editor);

      if (InputClassifier.isSendCombo(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;

        if (adapter.findActiveStopButton(container)) {
          log.debug('send-blocked-streaming', { adapter: adapter.id });
          logDebug('key-send', 'streaming-busy');
          flashPill(COPY.STREAMING_LABEL, PILL_STATE.BUSY);
          return;
        }

        const sendInfo = adapter.inspectSendButton(container);
        if (sendInfo.status === SEND_STATUS.READY) {
          clearWarn(null, 'send-ready');
          log.debug('send-click', { adapter: adapter.id });
          logDebug('key-send', 'ok');
          renderPill();
          sendInfo.button.click();
          return;
        }

        if (sendInfo.status === SEND_STATUS.DISABLED || sendInfo.status === SEND_STATUS.HIDDEN) {
          if (sendInfo.status === SEND_STATUS.HIDDEN) {
            log.warn('send-hidden-transient', { adapter: adapter.id, hasContent: adapter.hasContent(editor, container) });
          } else {
            log.debug('send-disabled', { adapter: adapter.id });
          }
          logDebug('key-send', sendInfo.status);
          if (adapter.hasContent(editor, container)) {
            flashPill(COPY.SEND_BUSY_LABEL, PILL_STATE.BUSY);
          }
          return;
        }

        logDebug('key-send', `missing:${sendInfo.status}`);
        if (adapter.hasContent(editor, container)) {
          const reason = sendInfo.status === SEND_STATUS.NO_CONTAINER
            ? COPY.ERR_NO_CONTAINER
            : COPY.ERR_NO_SEND;
          warnWatchdog(WARN_CODE.NO_SEND, reason, {
            status: sendInfo.status,
            editorConnected: editor.isConnected,
            hasContainer: Boolean(container),
          });
        }
        return;
      }

      if (InputClassifier.isPlainEnter(e)) {
        if (adapter.isPopupOpen()) {
          logDebug('key-enter', 'plain:pass-popup');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const ok = adapter.insertNewline(editor);
        logDebug('key-newline', ok ? 'ok' : 'fail');
        if (!ok) {
          warnWatchdog(WARN_CODE.NEWLINE_FAIL, COPY.ERR_NEWLINE_FAIL, { tag: editor.tagName });
        }
        return;
      }

      if (InputClassifier.isShiftEnter(e)) {
        logDebug('key-enter', 'S:pass-native');
        return;
      }

      // Fail-closed: swallow any other modified Enter chord (Option+Enter, stray Ctrl/Cmd+Enter, etc.).
      e.preventDefault();
      e.stopPropagation();
      logDebug('key-enter', `${mods}:blocked`);
    } catch (err) {
      warnWatchdog(WARN_CODE.KEYDOWN_ERR, COPY.ERR_KEYDOWN, String(err?.message || err));
    }
  }

  function onDebugFocusChange(ev) {
    if (!state.debug) return;
    const editor = adapter.findEditorFromEvent(ev);
    if (!editor) return;
    const anchor = adapter.debugAnchor();
    const rect = anchor instanceof HTMLElement ? DomUtils.formatRect(anchor.getBoundingClientRect()) : 'none';
    logDebug(ev.type === 'focusin' ? 'editor-focus' : 'editor-blur', rect);
  }

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', clearImeGraceIfReady, true);
  window.addEventListener('focusin', onDebugFocusChange, true);
  window.addEventListener('focusout', onDebugFocusChange, true);
  window.addEventListener('compositionstart', () => { state.composing = true; }, true);
  window.addEventListener('compositionend', () => {
    state.composing = false;
    state.lastCompEnd = performance.now();
  }, true);
  window.addEventListener('blur', () => {
    state.composing = false;
    state.lastCompEnd = -Infinity;
  }, true);

  function bootUI() {
    let timer = null;
    let lastRouteState = null;

    function sync() {
      const onChatRoute = adapter.isChatRoute();
      if (onChatRoute !== lastRouteState) {
        lastRouteState = onChatRoute;
        log.info('route-state', { adapter: adapter.id, chat: onChatRoute, path: location.pathname });
      }
      if (!onChatRoute) {
        state.composerSeen = false;
        clearWarn(WARN_CODE.NO_COMPOSER);
        clearWarn(WARN_CODE.NO_SEND);
        renderPill();
        return;
      }
      adapter.ensurePageStyles();
      const editor = adapter.getPrimaryEditor();
      if (editor) {
        state.composerSeen = true;
        clearWarn(WARN_CODE.NO_COMPOSER, 'editor-detected');
        if (state.warn?.code === WARN_CODE.NO_SEND) {
          const container = adapter.getComposerContainer(editor);
          const stopBtn = adapter.findActiveStopButton(container);
          const sendInfo = adapter.inspectSendButton(container);
          if (stopBtn || sendInfo.status === SEND_STATUS.READY || sendInfo.status === SEND_STATUS.DISABLED) {
            clearWarn(WARN_CODE.NO_SEND, stopBtn ? 'streaming-active' : `send-${sendInfo.status}`);
          }
        }
      }
      renderPill();
    }

    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(sync, TIMING.OBSERVER_DEBOUNCE_MS);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', sync);

    log.info('boot', {
      v: META.VERSION,
      adapter: adapter.id,
      enabled: state.enabled,
      vp: `${window.innerWidth}x${window.innerHeight}`,
      path: location.pathname,
    });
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
