// ==UserScript==
// @name         UAI AI Chat Navigator (Minimap)
// @namespace    MindTheGapLab.webfiles
// @version      0.2.1
// @description  AI Studio-style proportional right-edge minimap scrollbar with top/bottom jumps, turn hover previews, intra-turn section navigation, Search AI Mode avatar-aligned rail & gutter clearance, Gemini 3-dots rail alignment, deterministic status-bar pill order, and one-shot full-history loader for Gemini and Google Search AI Mode.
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
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (window !== window.top) return;

  // =========================================================================
  // Pillar 1: Constants, Layout & Shadow DOM Styles
  // =========================================================================
  const META = Object.freeze({
    VERSION: '0.2.1',
    SCRIPT_KEY: '__wfChatNavigator',
    STATUS_BAR_KEY: '__wfStatusBar',
    STATUS_HOST_ID: 'wf-status-bar-host',
    RAIL_HOST_ID: 'wf-chat-nav-host',
    PILL_ID: 'chat-nav',
    ALL_PILL_ID: 'chat-nav-all',
    STORAGE_KEY: 'wf:chat-nav:enabled',
    NAV_RAIL_ATTR: 'data-wf-nav-rail',
  });

  if (window[META.SCRIPT_KEY]) return;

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

  const log = getOrCreateWfLog().scope('navigator');

  const TIMING = Object.freeze({
    OBSERVER_DEBOUNCE_MS: 280,
    POPOVER_HIDE_MS: 160,
    LONG_PRESS_MS: 600,
    LOAD_ALL_STEP_MS: 650,
    LOAD_ALL_SETTLE_MS: 1950,
    LOAD_ALL_MAX_STEPS: 40,
  });

  const LAYOUT = Object.freeze({
    RAIL_Z_INDEX: 2000,
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    BAR_HEIGHT_PX: 32,
    DISCLAIMER_INNER_PX: 28,
    FALLBACK_BOTTOM_PX: 6,
    MIN_TURNS: 2,
    SINGLE_TURN_SCROLL_DELTA_PX: 80,
    MIN_HANDLE_PX: 28,
    MAX_SECTIONS_PER_TURN: 12,
    MAX_PREVIEW_CHARS: 240,
    MAX_SECTION_CHARS: 64,
    ACTIVE_VIEWPORT_RATIO: 0.32,
    SCROLL_TOP_MARGIN_GEMINI: 16,
    SCROLL_TOP_MARGIN_SEARCH: 76,
    RAIL_TOP_PX: 52,
    RAIL_TOP_SEARCH_PX: 76,
    RAIL_BOTTOM_PX: 44,
    RAIL_RIGHT_GAP_PX: 18,
    RAIL_SCROLLBAR_PAD_PX: 14,
    RAIL_WIDTH_PX: 36,
    MOBILE_BREAKPOINT_PX: 600,
    RAIL_WIDTH_MOBILE_PX: 24,
    RAIL_RIGHT_MOBILE_PX: 2,
    SEARCH_GUTTER_PAD_PX: 48,
    MAX_ANCESTOR_STEPS: 10,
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

  const COPY = Object.freeze({
    ON_LABEL: 'Navigator',
    ON_TITLE: 'Chat navigator minimap visible — click to hide',
    OFF_LABEL: 'Navigator',
    OFF_TITLE: 'Chat navigator minimap hidden — click to show',
    ALL_IDLE_LABEL: 'Load full chat',
    ALL_IDLE_TITLE: 'Load full conversation history for this chat (steps to top once)',
    ALL_BUSY_LABEL: 'Loading…',
    ALL_BUSY_TITLE: 'Loading earlier turns — click to cancel',
    ALL_DONE_LABEL: 'Full chat',
    ALL_DONE_TITLE: 'Full conversation loaded for this chat — Shift+click or right-click/long-press to re-check top',
    ALL_STREAMING_TITLE: 'History loading paused while Gemini is generating',
    TOP_TITLE: 'Jump to top',
    BOTTOM_TITLE: 'Jump to bottom',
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
      flex-wrap: nowrap;
      gap: 5px;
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
  const PILL_NOWRAP_PATCH_CSS = ':host{container-type:normal;}.bar{flex-wrap:nowrap;}.pill{white-space:nowrap;flex-shrink:0;}';

  const PILL_MOBILE_PATCH_ID = 'wf-pill-mobile-patch';
  const PILL_MOBILE_PATCH_CSS = [
    '@media (max-width: 600px), (pointer: coarse) {',
    '.bar{gap:4px;max-width:100%;overflow-x:auto;justify-content:flex-start;pointer-events:auto;touch-action:pan-x;scrollbar-width:none;box-sizing:border-box;}',
    '.bar::-webkit-scrollbar{display:none;}',
    '.pill{font-size:11px;padding:4px 8px;gap:5px;}',
    '}',
  ].join('');

  // Deterministic flex order + compact pill spacing across scripts regardless of boot/fetch timing.
  const PILL_ORDER_PATCH_ID = 'wf-pill-order-patch';
  const PILL_ORDER_PATCH_CSS = [
    '.bar{gap:5px;}',
    '@media (max-width: 600px), (pointer: coarse){.bar{gap:4px;}}',
    '.pill{order:90;}',
    '.pill[data-wf-pill-id="chat-usage"]{order:10;}',
    '.pill[data-wf-pill-id="enter-guard"]{order:20;}',
    '.pill[data-wf-pill-id="rhs-toggle"]{order:30;}',
    '.pill[data-wf-pill-id="chat-nav"]{order:40;}',
    '.pill[data-wf-pill-id="chat-nav-all"]{order:50;}',
  ].join('');

  const NAV_PILL_STYLE_ID = 'wf-nav-pill-style';
  const NAV_PILL_CSS = [
    `.pill[data-wf-pill-id="${META.ALL_PILL_ID}"][data-state="ok"]{cursor:default;}`,
    `.pill[data-wf-pill-id="${META.ALL_PILL_ID}"][aria-disabled="true"]{opacity:0.48;cursor:not-allowed;}`,
  ].join('');

  const SEARCH_GUTTER_STYLE_ID = 'wf-nav-search-gutter-style';
  const SEARCH_GUTTER_CSS = /* css */ `
    html[${META.NAV_RAIL_ATTR}="1"] div[data-scope-id="turn"] {
      padding-right: max(${LAYOUT.SEARCH_GUTTER_PAD_PX}px, var(--wf-aim-turn-pr, ${LAYOUT.SEARCH_GUTTER_PAD_PX}px)) !important;
      box-sizing: border-box !important;
    }
  `;

  const GEMINI_STOP_SEL = 'gem-icon-button.send-button.stop, button[aria-label="Stop response"], mat-icon[fonticon="stop"]';

  const RAIL_CSS = /* css */ `
    :host {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color-scheme: dark;
    }
    .rail {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
      height: 100%;
      user-select: none;
      -webkit-user-select: none;
      pointer-events: none;
    }
    .cap-btn {
      flex: 0 0 auto;
      width: 24px;
      height: 24px;
      padding: 0;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: rgba(212, 212, 216, 0.5);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      pointer-events: auto;
      transition: color 120ms ease, background 120ms ease;
    }
    .cap-btn:hover {
      color: #fafafa;
      background: rgba(255, 255, 255, 0.1);
    }
    .cap-btn svg {
      width: 14px;
      height: 14px;
      display: block;
    }
    .rail-count {
      flex: 0 0 auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 9.5px;
      line-height: 1.1;
      color: rgba(212, 212, 216, 0.55);
      text-align: center;
      letter-spacing: -0.02em;
      margin-bottom: 2px;
      white-space: nowrap;
      pointer-events: none;
      font-variant-numeric: tabular-nums;
    }
    .track {
      position: relative;
      flex: 1 1 auto;
      width: 14px;
      margin: 4px auto;
      cursor: pointer;
      pointer-events: auto;
      touch-action: none;
    }
    .line {
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      width: 1px;
      transform: translateX(-0.5px);
      background: rgba(255, 255, 255, 0.14);
      pointer-events: none;
    }
    .handle {
      position: absolute;
      left: 50%;
      top: 0;
      width: 8px;
      height: 36px;
      transform: translateX(-50%);
      border-radius: 999px;
      background: rgba(161, 161, 170, 0.38);
      cursor: grab;
      pointer-events: auto;
      z-index: 1;
      transition: background 120ms ease, width 120ms ease;
    }
    .track:hover .handle,
    .handle[data-dragging="1"] {
      background: rgba(212, 212, 216, 0.55);
      width: 10px;
    }
    .handle[data-dragging="1"] {
      cursor: grabbing;
    }
    .dots {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 2;
    }
    .item {
      position: absolute;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 28px;
      height: 22px;
      padding: 0;
      border: none;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      pointer-events: auto;
    }
    .item:hover,
    .item[data-active="1"] {
      z-index: 4;
    }
    .capsule {
      width: 8px;
      height: 12px;
      border-radius: 999px;
      background: rgba(161, 161, 170, 0.72);
      border: 1px solid rgba(18, 18, 20, 0.65);
      box-sizing: border-box;
      transition: transform 110ms ease, background 110ms ease, height 110ms ease, width 110ms ease;
    }
    .item:hover .capsule {
      width: 10px;
      height: 15px;
      background: #e4e4e7;
    }
    .item[data-active="1"] .capsule {
      width: 10px;
      height: 16px;
      background: #fafafa;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.25);
    }
    .popover {
      position: absolute;
      right: 42px;
      top: 0;
      width: 360px;
      max-height: 380px;
      display: none;
      flex-direction: column;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: #141417;
      color: #e4e4e7;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      overflow: hidden;
      z-index: 10;
      pointer-events: auto;
    }
    .popover[data-open="1"] {
      display: flex;
    }
    .pop-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 8px 10px;
      border: none;
      background: transparent;
      color: #fafafa;
      font: inherit;
      font-size: 12px;
      line-height: 1.35;
      text-align: left;
      cursor: pointer;
    }
    .pop-head:hover {
      background: rgba(255, 255, 255, 0.06);
    }
    .pop-idx {
      flex: 0 0 auto;
      margin-left: auto;
      text-align: right;
      white-space: nowrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
      color: #93c5fd;
    }
    .pop-title {
      flex: 1 1 auto;
      min-width: 0;
      display: -webkit-box;
      -webkit-line-clamp: 5;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }
    .pop-sections {
      display: flex;
      flex-direction: column;
      border-top: 1px solid rgba(255, 255, 255, 0.09);
      padding: 4px 0;
      overflow-y: auto;
      max-height: 240px;
      scrollbar-width: thin;
    }
    .pop-sec {
      width: 100%;
      padding: 5px 10px 5px 14px;
      border: none;
      background: transparent;
      color: #a1a1aa;
      font: inherit;
      font-size: 11.5px;
      line-height: 1.3;
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    .pop-sec[data-depth="3"] {
      padding-left: 24px;
      color: #8b8b95;
    }
    .pop-sec:hover {
      color: #fafafa;
      background: rgba(255, 255, 255, 0.07);
    }
    :host([data-compact="1"]) .cap-btn { width: 20px; height: 20px; }
    :host([data-compact="1"]) .cap-btn svg { width: 12px; height: 12px; }
    :host([data-compact="1"]) .track { width: 10px; }
    :host([data-compact="1"]) .item { width: 22px; height: 20px; }
    :host([data-compact="1"]) .capsule { width: 6px; height: 10px; }
    :host([data-compact="1"]) .item[data-active="1"] .capsule { width: 8px; height: 14px; }
    :host([data-compact="1"]) .handle { width: 6px; }
    :host([data-compact="1"]) .rail-count { font-size: 8.5px; }
    :host([data-compact="1"]) .popover { right: 28px; width: min(300px, calc(100vw - 40px)); }
  `;

  // =========================================================================
  // Pillar 2: Utilities & Shared Status Bar Contract
  // =========================================================================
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

  const Dom = Object.freeze({
    injectStyleOnce(id, cssText) {
      if (!cssText) return;
      const existing = document.getElementById(id);
      if (existing) {
        if (existing.textContent !== cssText) existing.textContent = cssText;
        return;
      }
      const parent = document.head || document.documentElement;
      if (!parent) return;
      const style = document.createElement('style');
      style.id = id;
      style.textContent = cssText;
      parent.appendChild(style);
    },
    upsertShadowStyle(shadow, id, cssText) {
      if (!shadow) return;
      const existing = shadow.getElementById(id);
      if (existing) {
        if (existing.textContent !== cssText) existing.textContent = cssText;
        return;
      }
      const style = document.createElement('style');
      style.id = id;
      style.textContent = cssText;
      shadow.appendChild(style);
    },
    isLayoutBox(el) {
      if (!(el instanceof HTMLElement) || !el.isConnected) return false;
      const { display } = getComputedStyle(el);
      return display !== 'none' && display !== 'contents';
    },
    isVisible(el) {
      if (!(el instanceof HTMLElement) || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
      const op = parseFloat(s.opacity);
      return Number.isNaN(op) || op > 0;
    },
    cleanText(raw, maxLen) {
      const text = (raw || '').replace(/\s+/g, ' ').trim();
      if (!text) return '';
      return text.length > maxLen ? `${text.slice(0, maxLen - 1).trimEnd()}…` : text;
    },
    setRootAttr(name, enabled) {
      const root = document.documentElement;
      if (!root) return;
      if (enabled) {
        if (root.getAttribute(name) !== '1') root.setAttribute(name, '1');
      } else if (root.hasAttribute(name)) {
        root.removeAttribute(name);
      }
    },
    makeChevronSvg(direction) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', direction === 'up' ? 'M3.5 10L8 5.5L12.5 10' : 'M3.5 6L8 10.5L12.5 6');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.75');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
      return svg;
    },
  });

  function ensureStatusBarPatches() {
    const shadow = document.getElementById(META.STATUS_HOST_ID)?.shadowRoot;
    if (!shadow) return;
    Dom.upsertShadowStyle(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, PILL_ORDER_PATCH_ID, PILL_ORDER_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, NAV_PILL_STYLE_ID, NAV_PILL_CSS);
  }

  function getOrCreateStatusBar(mountResolver) {
    if (window[META.STATUS_BAR_KEY]) {
      window[META.STATUS_BAR_KEY].setMountResolver?.(mountResolver);
      ensureStatusBarPatches();
      return window[META.STATUS_BAR_KEY];
    }

    let host = document.getElementById(META.STATUS_HOST_ID);
    let shadow = host?.shadowRoot || null;
    let bar = shadow?.querySelector('.bar') || null;
    let isOwner = false;

    if (!host || !shadow || !bar) {
      if (host && !shadow) host.remove();
      host = document.createElement('div');
      host.id = META.STATUS_HOST_ID;
      host.dataset.wfOwned = '1';

      shadow = host.attachShadow({ mode: 'open' });
      const css = document.createElement('style');
      css.textContent = STATUS_BAR_CSS;
      bar = document.createElement('div');
      bar.className = 'bar';
      shadow.append(css, bar);
      isOwner = true;
    }
    Dom.upsertShadowStyle(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, PILL_ORDER_PATCH_ID, PILL_ORDER_PATCH_CSS);
    Dom.upsertShadowStyle(shadow, NAV_PILL_STYLE_ID, NAV_PILL_CSS);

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
          visible: Dom.isVisible(host),
          mode: host.dataset.wfMode || null,
          parentTag: host.parentElement?.tagName.toLowerCase() || null,
          parentCls: typeof host.parentElement?.className === 'string'
            ? host.parentElement.className.trim().slice(0, 40) || null
            : null,
          rect: r ? `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top)}..${Math.round(r.bottom)}` : null,
          gapBtm: r ? Math.round(window.innerHeight - r.bottom) : null,
        };
      },
      setPill(id, { label, state: pillState = 'ok', title = '', onClick, onLongPress, allowFixed = false } = {}) {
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
  // Pillar 3A: Site Adapter — Gemini
  // =========================================================================
  const GEMINI_ROUTE_RE = /^(?:\/u\/\d+)?(?:\/(?:app|notebook|students|scheduled)(?:\/.*)?|\/)?$/;
  const GEMINI_PAGE_STYLE_ID = 'wf-gemini-hide-disclaimer';
  const GEMINI_PAGE_CSS = /* css */ `
    hallucination-disclaimer {
      position: relative !important;
      box-sizing: border-box !important;
      width: 100% !important;
      max-width: 100% !important;
      min-height: ${LAYOUT.BAR_HEIGHT_PX}px !important;
      padding: 2px 0 !important;
      margin: 0 !important;
    }
    hallucination-disclaimer .capabilities-disclaimer {
      visibility: hidden !important;
      pointer-events: none !important;
      min-height: ${LAYOUT.DISCLAIMER_INNER_PX}px !important;
      height: ${LAYOUT.DISCLAIMER_INNER_PX}px !important;
      padding: 0 !important;
      margin: 0 !important;
    }
    hallucination-disclaimer p {
      margin: 0 !important;
      padding: 0 !important;
      line-height: 1 !important;
    }
  `;

  function findGeminiThreeDotsBtn() {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const isTopRight = (el) => {
      if (!(el instanceof HTMLElement) || !Dom.isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= 104 && r.left > vw * 0.5 &&
        r.width >= 16 && r.width <= 68 && r.height >= 16 && r.height <= 68;
    };

    const explicit = [
      ...document.querySelectorAll('mat-icon[fonticon="more_vert"], mat-icon[data-mat-icon-name="more_vert"]'),
    ]
      .map((icon) => icon.closest('button') || icon)
      .filter(isTopRight);
    if (explicit.length) {
      return explicit.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    }

    const candidates = [...document.querySelectorAll('button')]
      .filter((btn) => isTopRight(btn) && btn.getBoundingClientRect().right >= vw - 96);
    if (candidates.length) {
      return candidates.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    }
    return null;
  }

  function extractGeminiPreview(uq, index) {
    const lines = [...uq.querySelectorAll('.query-text-line')]
      .map((el) => el.textContent.trim())
      .filter(Boolean);
    if (lines.length) return Dom.cleanText(lines.join(' '), LAYOUT.MAX_PREVIEW_CHARS);

    const queryBox = uq.querySelector('.query-text');
    if (queryBox) {
      const text = Dom.cleanText(queryBox.textContent, LAYOUT.MAX_PREVIEW_CHARS);
      if (text) return text;
    }

    const raw = (uq.textContent || '').replace(/^\s*You said\s*/i, '');
    const fallback = Dom.cleanText(raw, LAYOUT.MAX_PREVIEW_CHARS);
    if (fallback) return fallback;

    if (uq.querySelector('img')) return '[Image]';
    if (uq.querySelector('[data-test-id="uploaded-file"], uploader-file-preview')) return '[Attachment]';
    return `Turn #${index + 1}`;
  }

  function extractGeminiSections(turnRoot) {
    if (!(turnRoot instanceof HTMLElement)) return [];
    const reply = turnRoot.querySelector('model-response');
    if (!reply) return [];
    const out = [];
    for (const h of reply.querySelectorAll('h2, h3')) {
      if (!(h instanceof HTMLElement)) continue;
      if (h.classList.contains('cdk-visually-hidden') || !Dom.isVisible(h)) continue;
      const text = Dom.cleanText(h.textContent, LAYOUT.MAX_SECTION_CHARS);
      if (!text) continue;
      out.push({ el: h, text, depth: h.tagName === 'H3' ? 3 : 2 });
      if (out.length >= LAYOUT.MAX_SECTIONS_PER_TURN) break;
    }
    return out;
  }

  const GeminiAdapter = Object.freeze({
    id: 'gemini',
    scrollTopMargin: LAYOUT.SCROLL_TOP_MARGIN_GEMINI,
    supportsHistoryHydration: true,
    matches() {
      return location.hostname === 'gemini.google.com';
    },
    isChatRoute() {
      return GEMINI_ROUTE_RE.test(location.pathname);
    },
    ensurePageStyles() {
      Dom.injectStyleOnce(GEMINI_PAGE_STYLE_ID, GEMINI_PAGE_CSS);
    },
    getStatusBarMount() {
      const disclaimer = document.querySelector('hallucination-disclaimer');
      if (Dom.isLayoutBox(disclaimer)) return { parent: disclaimer, mode: MOUNT_MODE.OVERLAY };
      const container = document.querySelector('input-container');
      if (Dom.isLayoutBox(container)) return { parent: container, mode: MOUNT_MODE.FLOW };
      const inputArea = document.querySelector('input-area-v2');
      const inputAnchor = inputArea?.closest('.input-glow-anchor');
      if (Dom.isLayoutBox(inputAnchor)) return { parent: inputAnchor, mode: MOUNT_MODE.FLOW };
      if (Dom.isLayoutBox(inputArea)) return { parent: inputArea, mode: MOUNT_MODE.FLOW };
      return null;
    },
    getScroller() {
      return document.querySelector('infinite-scroller[data-test-id="chat-history-container"]');
    },
    getTurns(scroller) {
      if (!(scroller instanceof HTMLElement)) return [];
      const queries = [...scroller.querySelectorAll('user-query')];
      return queries.map((uq, i) => {
        let turnRoot = uq.parentElement;
        while (turnRoot && turnRoot.parentElement && turnRoot.parentElement !== scroller) {
          turnRoot = turnRoot.parentElement;
        }
        return {
          index: i,
          el: uq,
          root: turnRoot || uq,
          preview: extractGeminiPreview(uq, i),
          getSections: () => extractGeminiSections(turnRoot || uq),
        };
      });
    },
    getRailRect(scroller) {
      if (!(scroller instanceof HTMLElement) || !scroller.isConnected) return null;
      const r = scroller.getBoundingClientRect();
      if (r.width < 200 || r.height < 120) return null;
      let top = Math.max(LAYOUT.RAIL_TOP_PX, Math.round(r.top) + 6);
      let bottom = Math.max(LAYOUT.RAIL_BOTTOM_PX, Math.round(window.innerHeight - r.bottom) + 8);
      if (window.innerWidth <= LAYOUT.MOBILE_BREAKPOINT_PX) {
        const composer = document.querySelector('input-container, input-area-v2');
        if (composer instanceof HTMLElement && Dom.isVisible(composer)) {
          const cr = composer.getBoundingClientRect();
          bottom = Math.max(bottom, Math.round(window.innerHeight - cr.top) + 8);
        }
        return {
          top,
          bottom,
          right: LAYOUT.RAIL_RIGHT_MOBILE_PX,
          width: LAYOUT.RAIL_WIDTH_MOBILE_PX,
          compact: true,
          needsGutter: false,
        };
      }
      const vpWidth = document.documentElement.clientWidth || window.innerWidth;
      const scrollbarW = Math.max(0, scroller.offsetWidth - scroller.clientWidth);
      const dotsBtn = findGeminiThreeDotsBtn();
      let right;
      if (dotsBtn) {
        const dr = dotsBtn.getBoundingClientRect();
        top = Math.max(LAYOUT.RAIL_TOP_PX, Math.round(dr.bottom) + 6);
        const centerX = dr.left + dr.width / 2;
        const desiredRight = Math.round(vpWidth - (centerX + LAYOUT.RAIL_WIDTH_PX / 2));
        right = Math.max(
          scrollbarW + 2,
          Math.min(vpWidth - LAYOUT.RAIL_WIDTH_PX - 8, desiredRight)
        );
      } else {
        const gutter = Math.max(LAYOUT.RAIL_RIGHT_GAP_PX, scrollbarW + LAYOUT.RAIL_SCROLLBAR_PAD_PX);
        right = Math.max(
          gutter,
          Math.min(vpWidth - LAYOUT.RAIL_WIDTH_PX - 8, Math.round(vpWidth - r.right) + gutter)
        );
      }
      return { top, bottom, right, width: LAYOUT.RAIL_WIDTH_PX, compact: false, needsGutter: false };
    },
  });

  // =========================================================================
  // Pillar 3B: Site Adapter — Google Search AI Mode
  // =========================================================================
  const SEARCH_HOST_RE = /^(?:www\.)?google\.com$/;
  const SEARCH_SEND_BTN = 'button[data-xid="input-plate-send-button"]';
  const AI_MODE_HEADING_RE = /^AI Mode reply(?:\s+for)?\s*/i;
  const YOU_SENT_HEADING_RE = /^You sent:/i;

  function isSearchAiUrl() {
    if (location.pathname.startsWith('/aimode')) return true;
    const params = new URLSearchParams(location.search);
    return params.get('udm') === '50' || params.get('atvm') === '1';
  }

  function findSearchAiPlate() {
    const sendBtn = document.querySelector(SEARCH_SEND_BTN);
    if (!sendBtn) return null;
    let node = sendBtn.parentElement;
    for (let i = 0; i < LAYOUT.MAX_ANCESTOR_STEPS && node; i += 1, node = node.parentElement) {
      if (node.querySelector('textarea')) return node;
    }
    return null;
  }

  function findSearchAiAvatar() {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const isAvatarBox = (el) => {
      if (!(el instanceof HTMLElement) || !Dom.isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= 130 && r.left > vw * 0.6 &&
        r.width >= 20 && r.width <= 64 && r.height >= 20 && r.height <= 64;
    };

    const selectors = [
      'a[aria-label^="Google Account"] img',
      'a[href*="SignOutOptions"] img',
      '#gb img[src*="googleusercontent.com"]',
      'img[src*="googleusercontent.com"]',
      'a[aria-label^="Google Account"]',
      'a[href*="SignOutOptions"]',
      '#gb a[aria-label*="Google Account"]',
      '[data-ogsr-up] a[aria-label*="Google Account"]',
    ];
    for (const sel of selectors) {
      const matches = [...document.querySelectorAll(sel)].filter(isAvatarBox);
      if (matches.length) {
        return matches.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
      }
    }

    const imgs = [...document.querySelectorAll('img')].filter((img) => {
      if (!isAvatarBox(img)) return false;
      const r = img.getBoundingClientRect();
      return Math.abs(r.width - r.height) <= 6 && r.right >= vw - 96;
    });
    if (imgs.length) {
      return imgs.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    }
    return null;
  }

  function extractSearchAiPreview(turnEl, index) {
    const headings = turnEl.querySelectorAll('h3, h2, [role="heading"]');
    for (const h of headings) {
      const raw = (h.textContent || '').trim();
      if (AI_MODE_HEADING_RE.test(raw)) {
        const cleaned = Dom.cleanText(raw.replace(AI_MODE_HEADING_RE, ''), LAYOUT.MAX_PREVIEW_CHARS);
        if (cleaned) return cleaned;
      }
    }
    const firstText = Dom.cleanText(turnEl.textContent, LAYOUT.MAX_PREVIEW_CHARS);
    return firstText || `Turn #${index + 1}`;
  }

  function extractSearchAiSections(turnEl) {
    if (!(turnEl instanceof HTMLElement)) return [];
    const out = [];
    const seen = new Set();
    for (const h of turnEl.querySelectorAll('h2, h3, [role="heading"]')) {
      if (!(h instanceof HTMLElement)) continue;
      if (h.closest('[data-container-id="rhs-col"]')) continue;
      const raw = (h.textContent || '').trim();
      if (!raw || AI_MODE_HEADING_RE.test(raw) || YOU_SENT_HEADING_RE.test(raw)) continue;
      if (!Dom.isVisible(h)) continue;
      const text = Dom.cleanText(raw, LAYOUT.MAX_SECTION_CHARS);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      out.push({ el: h, text, depth: h.tagName === 'H3' ? 3 : 2 });
      if (out.length >= LAYOUT.MAX_SECTIONS_PER_TURN) break;
    }
    return out;
  }

  const SearchAiModeAdapter = Object.freeze({
    id: 'search-ai-mode',
    scrollTopMargin: LAYOUT.SCROLL_TOP_MARGIN_SEARCH,
    supportsHistoryHydration: false,
    matches() {
      return SEARCH_HOST_RE.test(location.hostname) &&
        (location.pathname === '/search' || location.pathname.startsWith('/aimode'));
    },
    isChatRoute() {
      return isSearchAiUrl() || Boolean(findSearchAiPlate());
    },
    ensurePageStyles() {
      Dom.injectStyleOnce(SEARCH_GUTTER_STYLE_ID, SEARCH_GUTTER_CSS);
    },
    getStatusBarMount() {
      const plate = findSearchAiPlate();
      if (Dom.isLayoutBox(plate)) return { parent: plate, mode: MOUNT_MODE.BELOW_OVERLAY };
      return null;
    },
    getScroller() {
      return window;
    },
    getTurns() {
      // Filter out hidden SPA turns retained from previous threads.
      const turns = [...document.querySelectorAll('div[data-scope-id="turn"]')]
        .filter((el) => Dom.isVisible(el));
      return turns.map((turnEl, i) => ({
        index: i,
        el: turnEl,
        root: turnEl,
        preview: extractSearchAiPreview(turnEl, i),
        getSections: () => extractSearchAiSections(turnEl),
      }));
    },
    getRailRect() {
      const plate = findSearchAiPlate();

      if (window.innerWidth <= LAYOUT.MOBILE_BREAKPOINT_PX) {
        let mobileBottom = LAYOUT.RAIL_BOTTOM_PX;
        if (plate instanceof HTMLElement && Dom.isVisible(plate)) {
          const pr = plate.getBoundingClientRect();
          mobileBottom = Math.max(mobileBottom, Math.round(window.innerHeight - pr.top) + 10);
        }
        return {
          top: LAYOUT.RAIL_TOP_SEARCH_PX,
          bottom: mobileBottom,
          right: LAYOUT.RAIL_RIGHT_MOBILE_PX,
          width: LAYOUT.RAIL_WIDTH_MOBILE_PX,
          compact: true,
          needsGutter: false,
        };
      }

      // position:fixed right:0 aligns to layout viewport (clientWidth), not window.innerWidth (which includes scrollbar).
      const vpWidth = document.documentElement.clientWidth || window.innerWidth;
      const avatar = findSearchAiAvatar();
      let top = LAYOUT.RAIL_TOP_SEARCH_PX;
      let right = LAYOUT.RAIL_RIGHT_GAP_PX;
      if (avatar) {
        const ar = avatar.getBoundingClientRect();
        top = Math.max(44, Math.round(ar.bottom) + 10);
        const centerX = ar.left + ar.width / 2;
        const desiredRight = Math.round(vpWidth - (centerX + LAYOUT.RAIL_WIDTH_PX / 2));
        right = Math.max(
          4,
          Math.min(vpWidth - LAYOUT.RAIL_WIDTH_PX - 8, desiredRight)
        );
      }

      const railLeft = vpWidth - right - LAYOUT.RAIL_WIDTH_PX;
      let bottom = LAYOUT.RAIL_BOTTOM_PX;
      if (plate instanceof HTMLElement && Dom.isVisible(plate)) {
        const pr = plate.getBoundingClientRect();
        if (pr.right > railLeft - 8) {
          // Composer horizontally overlaps the rail: stop cleanly above mic/send controls.
          bottom = Math.max(bottom, Math.round(window.innerHeight - pr.top) + 10);
        } else {
          // Composer clears the rail horizontally: extend down to composer's bottom edge to mirror Gemini.
          bottom = Math.max(24, Math.round(window.innerHeight - pr.bottom));
        }
      }

      // Scan all visible content lanes rather than querySelector's first (possibly hidden SPA) match.
      let maxRight = 0;
      for (const el of document.querySelectorAll('div[data-scope-id="turn"], [data-container-id="main-col"], [data-wf-rhs-wide="1"]')) {
        if (!(el instanceof HTMLElement) || !Dom.isVisible(el)) continue;
        const cr = el.getBoundingClientRect();
        if (cr.right > maxRight) maxRight = cr.right;
      }
      const needsGutter = maxRight > railLeft - 8;
      return {
        top,
        bottom,
        right,
        width: LAYOUT.RAIL_WIDTH_PX,
        compact: false,
        needsGutter,
      };
    },
  });

  // =========================================================================
  // Pillar 4: Navigator Controller (Shadow DOM Rail + Scrubbing + Popover)
  // =========================================================================
  const ADAPTERS = [GeminiAdapter, SearchAiModeAdapter];
  const adapter = ADAPTERS.find((a) => a.matches());
  if (!adapter) return;

  const state = {
    enabled: Storage.readBool(META.STORAGE_KEY, true),
    hydrating: false,
    turns: [],
    metrics: [],
    scrollHeight: 1,
    activeIndex: 0,
    hoveredIndex: -1,
    dragging: false,
    dragStartY: 0,
    dragStartScrollTop: 0,
  };

  let scroller = null;
  let scrollTarget = null;
  let resizeObs = null;
  let observedResizeEl = null;
  let scrollRaf = null;
  let popoverHideTimer = null;
  let railEls = null;
  let lastRouteKey = '';
  let hydratedRouteKey = null;
  let hydrateTimer = null;
  let hydrateSteps = 0;
  let lastHydrateCount = -1;
  let lastHydrateHeight = -1;
  let hydrateIdleMs = 0;
  let savedDistFromBottom = null;
  let savedWasAtBottom = false;

  function getRouteKey() {
    return `${location.pathname}${location.search}`;
  }

  function isGeminiStreaming() {
    if (adapter.id !== 'gemini') return false;
    const el = document.querySelector(GEMINI_STOP_SEL);
    return Boolean(el && Dom.isVisible(el));
  }

  function restoreHydrationScroll(targetScroller) {
    if (savedDistFromBottom === null) return;
    const dist = savedDistFromBottom;
    const wasAtBottom = savedWasAtBottom;
    savedDistFromBottom = null;
    savedWasAtBottom = false;
    if (targetScroller instanceof HTMLElement && targetScroller.isConnected) {
      const maxScroll = Math.max(0, targetScroller.scrollHeight - targetScroller.clientHeight);
      const targetTop = wasAtBottom
        ? maxScroll
        : Math.max(0, Math.min(maxScroll, targetScroller.scrollHeight - dist));
      targetScroller.scrollTo({ top: targetTop, behavior: 'instant' });
    }
  }

  function stopHydration(resetFlag = false, restoreScroll = false) {
    if (hydrateTimer !== null) {
      clearTimeout(hydrateTimer);
      hydrateTimer = null;
    }
    hydrateSteps = 0;
    lastHydrateCount = -1;
    lastHydrateHeight = -1;
    hydrateIdleMs = 0;
    if (resetFlag) state.hydrating = false;
    if (restoreScroll) {
      restoreHydrationScroll(scroller);
    } else {
      savedDistFromBottom = null;
      savedWasAtBottom = false;
    }
  }

  function scheduleHydrationStep() {
    if (!state.hydrating || !adapter.supportsHistoryHydration) {
      stopHydration(true, false);
      return;
    }
    const routeKey = getRouteKey();
    if (routeKey !== lastRouteKey || !(scroller instanceof HTMLElement) || !scroller.isConnected) {
      log.info('hydrate-abort', { reason: 'route-or-scroller-changed' });
      stopHydration(true, false);
      renderAllPill(false);
      return;
    }

    const turnCount = adapter.getTurns(scroller).length;
    const height = scroller.scrollHeight;
    if (turnCount === lastHydrateCount && height === lastHydrateHeight) {
      hydrateIdleMs += TIMING.LOAD_ALL_STEP_MS;
    } else {
      lastHydrateCount = turnCount;
      lastHydrateHeight = height;
      hydrateIdleMs = 0;
    }

    hydrateSteps += 1;
    if (hydrateIdleMs >= TIMING.LOAD_ALL_SETTLE_MS || hydrateSteps >= TIMING.LOAD_ALL_MAX_STEPS) {
      hydratedRouteKey = routeKey;
      log.info('hydrate-done', { turns: turnCount, steps: hydrateSteps });
      stopHydration(true, true);
      sync();
      return;
    }

    // Trigger lazy history hydration by stepping toward the top in chunks.
    scroller.scrollTo({ top: 0, behavior: 'instant' });
    sync();
    hydrateTimer = setTimeout(scheduleHydrationStep, TIMING.LOAD_ALL_STEP_MS);
  }

  function startHydration(routeKey = getRouteKey()) {
    if (!adapter.supportsHistoryHydration || isGeminiStreaming()) return;
    const currentScroller = adapter.getScroller();
    if (!(currentScroller instanceof HTMLElement) || !currentScroller.isConnected) return;
    stopHydration(false, false);
    scroller = currentScroller;
    lastRouteKey = routeKey;
    const maxScroll = Math.max(0, currentScroller.scrollHeight - currentScroller.clientHeight);
    savedWasAtBottom = maxScroll > 0 && currentScroller.scrollTop >= maxScroll - 48;
    savedDistFromBottom = Math.max(0, currentScroller.scrollHeight - currentScroller.scrollTop);
    state.hydrating = true;
    lastHydrateCount = adapter.getTurns(currentScroller).length;
    lastHydrateHeight = currentScroller.scrollHeight;
    hydrateIdleMs = 0;
    log.info('hydrate-start', { initialTurns: lastHydrateCount, atBottom: savedWasAtBottom });
    renderAllPill(true);
    currentScroller.scrollTo({ top: 0, behavior: 'instant' });
    hydrateTimer = setTimeout(scheduleHydrationStep, TIMING.LOAD_ALL_STEP_MS);
  }

  function getScrollMetrics(target) {
    if (target === window) {
      const docEl = document.scrollingElement || document.documentElement;
      const clientHeight = window.innerHeight || docEl.clientHeight || 1;
      const scrollHeight = Math.max(docEl.scrollHeight, document.body?.scrollHeight || 0, clientHeight);
      const scrollTop = window.scrollY || docEl.scrollTop || 0;
      return { scrollTop, scrollHeight, clientHeight };
    }
    if (target instanceof HTMLElement && target.isConnected) {
      const clientHeight = target.clientHeight || 1;
      const scrollHeight = Math.max(target.scrollHeight, clientHeight);
      return { scrollTop: target.scrollTop, scrollHeight, clientHeight };
    }
    return { scrollTop: 0, scrollHeight: 1, clientHeight: 1 };
  }

  function scrollToOffset(top, behavior = 'smooth') {
    const clamped = Math.max(0, top);
    if (scroller === window) {
      window.scrollTo({ top: clamped, behavior });
    } else if (scroller instanceof HTMLElement && scroller.isConnected) {
      scroller.scrollTo({ top: clamped, behavior });
    }
  }

  function scrollToElement(el) {
    if (!(el instanceof HTMLElement) || !el.isConnected) return;
    if (scroller === window) {
      const y = el.getBoundingClientRect().top + (window.scrollY || document.documentElement.scrollTop || 0);
      scrollToOffset(y - adapter.scrollTopMargin, 'smooth');
    } else if (scroller instanceof HTMLElement && scroller.isConnected) {
      const y = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      scrollToOffset(y - adapter.scrollTopMargin, 'smooth');
    }
  }

  function resolveTurnElement(index) {
    const cached = state.turns[index]?.el;
    if (cached instanceof HTMLElement && cached.isConnected) return cached;
    const fresh = scroller ? adapter.getTurns(scroller) : [];
    if (fresh.length) state.turns = fresh;
    return fresh[index]?.el || null;
  }

  function removeRail() {
    clearTimeout(popoverHideTimer);
    state.hoveredIndex = -1;
    Dom.setRootAttr(META.NAV_RAIL_ATTR, false);
    const existing = document.getElementById(META.RAIL_HOST_ID);
    if (existing) existing.remove();
    railEls = null;
  }

  function ensureRail() {
    if (railEls && railEls.host.isConnected) return railEls;
    const prev = document.getElementById(META.RAIL_HOST_ID);
    if (prev) prev.remove();

    const host = document.createElement('div');
    host.id = META.RAIL_HOST_ID;
    host.style.cssText = [
      'position:fixed',
      `top:${LAYOUT.RAIL_TOP_PX}px`,
      `bottom:${LAYOUT.RAIL_BOTTOM_PX}px`,
      `right:${LAYOUT.RAIL_RIGHT_GAP_PX}px`,
      `width:${LAYOUT.RAIL_WIDTH_PX}px`,
      `z-index:${LAYOUT.RAIL_Z_INDEX}`,
      'pointer-events:none',
      'visibility:visible',
    ].join(';');

    const shadow = host.attachShadow({ mode: 'open' });
    const css = document.createElement('style');
    css.textContent = RAIL_CSS;

    const rail = document.createElement('div');
    rail.className = 'rail';
    rail.setAttribute('role', 'navigation');
    rail.setAttribute('aria-label', 'Conversation turn navigation');

    const topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.className = 'cap-btn';
    topBtn.title = COPY.TOP_TITLE;
    topBtn.setAttribute('aria-label', COPY.TOP_TITLE);
    topBtn.appendChild(Dom.makeChevronSvg('up'));
    topBtn.addEventListener('click', () => scrollToOffset(0, 'smooth'));

    const track = document.createElement('div');
    track.className = 'track';

    const line = document.createElement('div');
    line.className = 'line';

    const handle = document.createElement('div');
    handle.className = 'handle';

    const dots = document.createElement('div');
    dots.className = 'dots';

    track.append(line, handle, dots);

    const counter = document.createElement('div');
    counter.className = 'rail-count';
    counter.textContent = '';

    const botBtn = document.createElement('button');
    botBtn.type = 'button';
    botBtn.className = 'cap-btn';
    botBtn.title = COPY.BOTTOM_TITLE;
    botBtn.setAttribute('aria-label', COPY.BOTTOM_TITLE);
    botBtn.appendChild(Dom.makeChevronSvg('down'));
    botBtn.addEventListener('click', () => {
      const m = getScrollMetrics(scroller);
      scrollToOffset(m.scrollHeight, 'smooth');
    });

    const popover = document.createElement('div');
    popover.className = 'popover';

    popover.addEventListener('pointerenter', () => {
      clearTimeout(popoverHideTimer);
    });
    popover.addEventListener('pointerleave', () => {
      scheduleHidePopover();
    });

    // Drag-to-scrub on handle.
    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      hidePopoverNow();
      const m = getScrollMetrics(scroller);
      state.dragging = true;
      state.dragStartY = ev.clientY;
      state.dragStartScrollTop = m.scrollTop;
      handle.dataset.dragging = '1';
      try { handle.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    });

    handle.addEventListener('pointermove', (ev) => {
      if (!state.dragging) return;
      const trackRect = track.getBoundingClientRect();
      const handleHeight = handle.offsetHeight || LAYOUT.MIN_HANDLE_PX;
      const usableTrack = Math.max(1, trackRect.height - handleHeight);
      const m = getScrollMetrics(scroller);
      const maxScroll = Math.max(1, m.scrollHeight - m.clientHeight);
      const deltaY = ev.clientY - state.dragStartY;
      const nextTop = state.dragStartScrollTop + (deltaY / usableTrack) * maxScroll;
      scrollToOffset(Math.max(0, Math.min(maxScroll, nextTop)), 'instant');
    });

    const endDrag = (ev) => {
      if (!state.dragging) return;
      state.dragging = false;
      delete handle.dataset.dragging;
      try { handle.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    // Click on empty track jumps proportionally.
    track.addEventListener('click', (ev) => {
      if (ev.target !== track) return;
      const trackRect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (ev.clientY - trackRect.top) / Math.max(1, trackRect.height)));
      const m = getScrollMetrics(scroller);
      const maxScroll = Math.max(0, m.scrollHeight - m.clientHeight);
      scrollToOffset(ratio * maxScroll, 'smooth');
    });

    rail.append(topBtn, track, counter, botBtn, popover);
    shadow.append(css, rail);
    document.body.appendChild(host);

    railEls = { host, rail, track, handle, dots, counter, popover };
    return railEls;
  }

  function positionRail() {
    if (!railEls) return;
    const rect = adapter.getRailRect(scroller);
    if (!rect) return;
    railEls.host.style.top = `${rect.top}px`;
    railEls.host.style.bottom = `${rect.bottom}px`;
    railEls.host.style.right = `${rect.right}px`;
    railEls.host.style.width = `${rect.width ?? LAYOUT.RAIL_WIDTH_PX}px`;
    railEls.host.dataset.compact = rect.compact ? '1' : '0';
    Dom.setRootAttr(META.NAV_RAIL_ATTR, Boolean(rect.needsGutter));
  }

  function hidePopoverNow() {
    clearTimeout(popoverHideTimer);
    state.hoveredIndex = -1;
    if (railEls?.popover) {
      railEls.popover.dataset.open = '0';
    }
  }

  function scheduleHidePopover() {
    clearTimeout(popoverHideTimer);
    popoverHideTimer = setTimeout(hidePopoverNow, TIMING.POPOVER_HIDE_MS);
  }

  function openPopover(index, dotBtn) {
    if (!railEls || state.dragging) return;
    const turn = state.turns[index];
    if (!turn) return;
    clearTimeout(popoverHideTimer);

    const { popover, rail } = railEls;
    if (state.hoveredIndex !== index) {
      state.hoveredIndex = index;
      popover.replaceChildren();

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'pop-head';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'pop-title';
      titleSpan.textContent = turn.preview;
      const idxSpan = document.createElement('span');
      idxSpan.className = 'pop-idx';
      idxSpan.textContent = `#${index + 1}/${state.turns.length}`;
      head.append(titleSpan, idxSpan);
      head.addEventListener('click', () => {
        const target = resolveTurnElement(index);
        if (target) scrollToElement(target);
        hidePopoverNow();
      });
      popover.appendChild(head);

      const sections = turn.getSections();
      if (sections.length > 0) {
        const list = document.createElement('div');
        list.className = 'pop-sections';
        for (const sec of sections) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pop-sec';
          btn.dataset.depth = String(sec.depth);
          btn.textContent = sec.text;
          btn.title = sec.text;
          btn.addEventListener('click', () => {
            let target = sec.el;
            if (!(target instanceof HTMLElement) || !target.isConnected) {
              resolveTurnElement(index);
              target = state.turns[index]?.getSections().find((s) => s.text === sec.text)?.el || null;
            }
            if (target) scrollToElement(target);
            hidePopoverNow();
          });
          list.appendChild(btn);
        }
        popover.appendChild(list);
      }
    }

    popover.dataset.open = '1';
    const railRect = rail.getBoundingClientRect();
    const dotRect = dotBtn.getBoundingClientRect();
    const popHeight = popover.offsetHeight || 64;
    const rawTop = dotRect.top + dotRect.height / 2 - railRect.top - popHeight / 2;
    const clampedTop = Math.max(0, Math.min(Math.max(0, railRect.height - popHeight), rawTop));
    popover.style.top = `${Math.round(clampedTop)}px`;
  }

  function measureTurnOffsets() {
    const m = getScrollMetrics(scroller);
    state.scrollHeight = m.scrollHeight;
    const baseTop = scroller === window
      ? 0
      : (scroller instanceof HTMLElement && scroller.isConnected ? scroller.getBoundingClientRect().top : 0);

    // Single read pass for all turn offsets.
    state.metrics = state.turns.map((turn) => {
      const top = scroller === window
        ? turn.el.getBoundingClientRect().top + m.scrollTop
        : turn.el.getBoundingClientRect().top - baseTop + m.scrollTop;
      const pct = m.scrollHeight > 0 ? Math.max(0, Math.min(100, (top / m.scrollHeight) * 100)) : 0;
      return { top, pct };
    });
  }

  function renderDots() {
    if (!railEls) return;
    const frag = document.createDocumentFragment();

    state.turns.forEach((turn, i) => {
      const pct = state.metrics[i]?.pct ?? 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item';
      btn.dataset.index = String(i);
      btn.style.top = `${pct.toFixed(3)}%`;
      btn.setAttribute('aria-label', `#${i + 1}: ${turn.preview}`);

      const capsule = document.createElement('span');
      capsule.className = 'capsule';
      btn.appendChild(capsule);

      btn.addEventListener('pointerenter', () => openPopover(i, btn));
      btn.addEventListener('pointerleave', scheduleHidePopover);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const target = resolveTurnElement(i);
        if (target) scrollToElement(target);
      });
      frag.appendChild(btn);
    });

    railEls.dots.replaceChildren(frag);
  }

  function updateScrollUI() {
    if (!railEls || !state.turns.length) return;
    const m = getScrollMetrics(scroller);
    const trackHeight = railEls.track.clientHeight || 1;
    const ratio = Math.min(1, m.clientHeight / Math.max(1, m.scrollHeight));
    const handleHeight = Math.max(LAYOUT.MIN_HANDLE_PX, Math.min(trackHeight, Math.round(ratio * trackHeight)));
    const rawMaxScroll = Math.max(0, m.scrollHeight - m.clientHeight);
    const maxScroll = Math.max(1, rawMaxScroll);
    const progress = Math.max(0, Math.min(1, m.scrollTop / maxScroll));
    const handleTop = Math.round(progress * Math.max(0, trackHeight - handleHeight));

    railEls.handle.style.height = `${handleHeight}px`;
    railEls.handle.style.top = `${handleTop}px`;

    // Determine active turn from cached offsets (zero DOM layout reads).
    let active = 0;
    if (rawMaxScroll > 0 && m.scrollTop >= rawMaxScroll - 4) {
      active = state.metrics.length - 1;
    } else if (m.scrollTop <= 4) {
      active = 0;
    } else {
      const threshold = m.scrollTop + m.clientHeight * LAYOUT.ACTIVE_VIEWPORT_RATIO;
      for (let i = 0; i < state.metrics.length; i += 1) {
        if (state.metrics[i].top <= threshold) {
          active = i;
        } else {
          break;
        }
      }
    }
    state.activeIndex = active;

    for (const child of railEls.dots.children) {
      if (!(child instanceof HTMLElement)) continue;
      const isActive = Number(child.dataset.index) === active;
      if (isActive) {
        if (child.dataset.active !== '1') child.dataset.active = '1';
      } else if (child.dataset.active === '1') {
        delete child.dataset.active;
      }
    }

    const counterLabel = `${active + 1}/${state.turns.length}`;
    if (railEls.counter && railEls.counter.textContent !== counterLabel) {
      railEls.counter.textContent = counterLabel;
    }
  }

  function onScroll() {
    if (state.hoveredIndex !== -1) hidePopoverNow();
    if (scrollRaf !== null) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      updateScrollUI();
    });
  }

  function bindScrollTarget(nextTarget) {
    if (scrollTarget === nextTarget) return;
    if (scrollTarget) {
      scrollTarget.removeEventListener('scroll', onScroll);
    }
    scrollTarget = nextTarget;
    if (scrollTarget) {
      scrollTarget.addEventListener('scroll', onScroll, { passive: true });
    }
  }

  function syncResizeObserver() {
    if (typeof ResizeObserver !== 'function') return;
    const targetEl = scroller === window ? document.body : scroller;
    if (!(targetEl instanceof HTMLElement) || !targetEl.isConnected) {
      if (resizeObs) {
        resizeObs.disconnect();
        resizeObs = null;
      }
      observedResizeEl = null;
      return;
    }
    if (targetEl === observedResizeEl && resizeObs) return;
    if (resizeObs) resizeObs.disconnect();
    observedResizeEl = targetEl;
    resizeObs = new ResizeObserver(() => {
      if (!railEls || !state.turns.length) return;
      positionRail();
      measureTurnOffsets();
      // Update dot positions without tearing down hover state.
      for (const child of railEls.dots.children) {
        if (!(child instanceof HTMLElement)) continue;
        const idx = Number(child.dataset.index);
        const pct = state.metrics[idx]?.pct;
        if (pct !== undefined) child.style.top = `${pct.toFixed(3)}%`;
      }
      updateScrollUI();
    });
    resizeObs.observe(targetEl);
  }

  function onPillToggle() {
    state.enabled = !state.enabled;
    Storage.writeBool(META.STORAGE_KEY, state.enabled);
    log.info('toggle', { enabled: state.enabled, adapter: adapter.id });
    sync();
  }

  function onAllPillClick(ev) {
    if (state.hydrating) {
      log.info('hydrate-cancel');
      stopHydration(true, true);
      renderAllPill(true);
      return;
    }
    if (isGeminiStreaming()) {
      log.debug('hydrate-blocked-streaming');
      return;
    }
    const loaded = hydratedRouteKey === getRouteKey();
    if (loaded && !ev?.shiftKey) return;
    hydratedRouteKey = null;
    startHydration();
  }

  function onAllPillForceRecheck() {
    if (state.hydrating || isGeminiStreaming()) return;
    log.info('hydrate-force-recheck');
    hydratedRouteKey = null;
    startHydration();
  }

  function renderAllPill(hasEnoughTurns) {
    if (!document.body || !adapter.isChatRoute() || !hasEnoughTurns || !adapter.supportsHistoryHydration) {
      window[META.STATUS_BAR_KEY]?.removePill(META.ALL_PILL_ID);
      return;
    }
    const bar = getOrCreateStatusBar(adapter.getStatusBarMount);
    const loaded = hydratedRouteKey === getRouteKey();
    const streaming = isGeminiStreaming();
    const blockedByStream = streaming && !state.hydrating;
    const pillState = state.hydrating ? 'busy' : (loaded ? 'ok' : 'off');
    const label = state.hydrating
      ? COPY.ALL_BUSY_LABEL
      : (loaded ? COPY.ALL_DONE_LABEL : COPY.ALL_IDLE_LABEL);
    const title = blockedByStream
      ? COPY.ALL_STREAMING_TITLE
      : (state.hydrating
        ? COPY.ALL_BUSY_TITLE
        : (loaded ? COPY.ALL_DONE_TITLE : COPY.ALL_IDLE_TITLE));
    bar.setPill(META.ALL_PILL_ID, {
      label,
      state: pillState,
      title,
      onClick: onAllPillClick,
      onLongPress: onAllPillForceRecheck,
    });

    const shadow = document.getElementById(META.STATUS_HOST_ID)?.shadowRoot;
    const allBtn = shadow?.querySelector(`[data-wf-pill-id="${META.ALL_PILL_ID}"]`);
    if (allBtn instanceof HTMLElement) {
      if (blockedByStream) {
        allBtn.setAttribute('aria-disabled', 'true');
      } else {
        allBtn.removeAttribute('aria-disabled');
      }
    }
  }

  function renderPill(hasAnyTurns, hasMultiTurns) {
    if (!document.body) return;
    if (!adapter.isChatRoute() || !hasAnyTurns) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      window[META.STATUS_BAR_KEY]?.removePill(META.ALL_PILL_ID);
      return;
    }
    adapter.ensurePageStyles();
    const bar = getOrCreateStatusBar(adapter.getStatusBarMount);
    bar.setPill(META.PILL_ID, {
      label: state.enabled ? COPY.ON_LABEL : COPY.OFF_LABEL,
      state: state.enabled ? 'ok' : 'off',
      title: state.enabled ? COPY.ON_TITLE : COPY.OFF_TITLE,
      onClick: onPillToggle,
    });
    renderAllPill(hasMultiTurns);
  }

  function sync() {
    if (!document.body) return;
    const routeKey = getRouteKey();
    if (routeKey !== lastRouteKey) {
      lastRouteKey = routeKey;
      hydratedRouteKey = null;
      if (state.hydrating) stopHydration(true, false);
      log.debug('route-change', { adapter: adapter.id, route: routeKey });
    }

    if (!adapter.isChatRoute()) {
      stopHydration(true, false);
      hydratedRouteKey = null;
      bindScrollTarget(null);
      state.turns = [];
      state.metrics = [];
      removeRail();
      renderPill(false, false);
      return;
    }

    const nextScroller = adapter.getScroller();
    scroller = nextScroller;
    const turns = nextScroller ? adapter.getTurns(nextScroller) : [];
    const hasAnyTurns = turns.length >= 1;
    const hasMultiTurns = turns.length >= LAYOUT.MIN_TURNS;
    const scrollMetrics = nextScroller ? getScrollMetrics(nextScroller) : null;
    const singleTurnScrollable = turns.length === 1 &&
      Boolean(scrollMetrics && scrollMetrics.scrollHeight > scrollMetrics.clientHeight + LAYOUT.SINGLE_TURN_SCROLL_DELTA_PX);
    const shouldShowRail = hasMultiTurns || singleTurnScrollable;

    renderPill(hasAnyTurns, hasMultiTurns);

    if (!shouldShowRail || !state.enabled) {
      bindScrollTarget(null);
      state.turns = turns;
      state.metrics = [];
      removeRail();
      return;
    }

    const prevSig = state.turns.map((t) => `${t.preview}`).join('\n');
    const nextSig = turns.map((t) => `${t.preview}`).join('\n');
    const countChanged = turns.length !== state.turns.length || prevSig !== nextSig;

    state.turns = turns;
    bindScrollTarget(nextScroller);
    ensureRail();
    positionRail();
    measureTurnOffsets();
    if (countChanged || railEls.dots.children.length !== turns.length) {
      state.hoveredIndex = -1;
      renderDots();
    } else {
      for (const child of railEls.dots.children) {
        if (!(child instanceof HTMLElement)) continue;
        const idx = Number(child.dataset.index);
        const pct = state.metrics[idx]?.pct;
        if (pct !== undefined) child.style.top = `${pct.toFixed(3)}%`;
      }
    }
    syncResizeObserver();
    updateScrollUI();
  }

  function boot() {
    log.info('boot', {
      v: META.VERSION,
      adapter: adapter.id,
      enabled: state.enabled,
      vp: `${window.innerWidth}x${window.innerHeight}`,
    });

    let timer = null;
    const scheduleSync = () => {
      clearTimeout(timer);
      timer = setTimeout(sync, TIMING.OBSERVER_DEBOUNCE_MS);
    };

    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });

    // Re-measure when companion scripts toggle root layout attributes (e.g., rhs/declutter/aim-limit).
    const attrObserver = new MutationObserver(scheduleSync);
    attrObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-wf-hide-rhs', 'data-wf-has-rhs', 'data-wf-declutter', 'data-wf-aim-limit'],
    });

    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('resize', () => {
      if (!railEls) return;
      positionRail();
      measureTurnOffsets();
      updateScrollUI();
    }, { passive: true });

    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window[META.SCRIPT_KEY] = Object.freeze({ version: META.VERSION, adapter: adapter.id, state, sync });
})();
