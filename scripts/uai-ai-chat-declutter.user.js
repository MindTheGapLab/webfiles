// ==UserScript==
// @name         UAI AI Chat Declutter
// @namespace    MindTheGapLab.webfiles
// @version      0.1.9
// @description  Declutters Gemini and Google Search AI Mode: unified Declutter pill, Gemini wider reading lane + 10% wider chatbox, Search AI Mode RHS rail hide with pencil-aligned right border, Gemini zero-state declutter, inline Canvas auto-collapse, zero-DOM-injection default-folded code blocks, and expand/collapse chevrons on all tables.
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
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (window !== window.top) return;

  const META = Object.freeze({
    VERSION: '0.1.9',
    SCRIPT_KEY: '__wfSearchAiRhsToggle',
    STATUS_BAR_KEY: '__wfStatusBar',
    HOST_ID: 'wf-status-bar-host',
    PILL_ID: 'rhs-toggle',
    GEMINI_STORAGE_KEY: 'wf:gemini:declutter',
    SEARCH_STORAGE_KEY: 'wf:search-ai:hide-rhs',
    GEMINI_HTML_ATTR: 'data-wf-declutter',
    SEARCH_HTML_ATTR: 'data-wf-hide-rhs',
    HAS_RHS_ATTR: 'data-wf-has-rhs',
    AIM_LIMIT_ATTR: 'data-wf-aim-limit',
    TAG_DONE: 'wfRhsTagged',
    TAG_WRAP: 'wfRhsWrap',
    TAG_WIDE: 'wfRhsWide',
    TAG_DOCK: 'wfRhsDock',
  });

  if (window[META.SCRIPT_KEY]) return;

  const IS_GEMINI = location.hostname === 'gemini.google.com';
  const IS_SEARCH_AI_HOST = /^(?:www\.)?google\.com$/.test(location.hostname) &&
    (location.pathname === '/search' || location.pathname.startsWith('/aimode'));

  if (!IS_GEMINI && !IS_SEARCH_AI_HOST) return;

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

  const log = getOrCreateWfLog().scope('declutter');

  const TIMING = Object.freeze({
    OBSERVER_DEBOUNCE_MS: 250,
    LONG_PRESS_MS: 600,
  });

  const LAYOUT = Object.freeze({
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    BAR_HEIGHT_PX: 32,
    DISCLAIMER_INNER_PX: 28,
    FALLBACK_BOTTOM_PX: 6,
    MAX_ANCESTOR_STEPS: 10,
    DOCK_ANCESTOR_STEPS: 6,
    MIN_DOCK_GRID_COLS: 5,
    MIN_CONTENT_WIDTH_PX: 200,
    AIM_DESKTOP_MIN_PX: 769,
    AIM_MIN_TURN_CONTENT_PX: 480,
    AIM_MIN_RIGHT_PAD_PX: 48,
    AIM_FALLBACK_RIGHT_INSET_PX: 164,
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
  const PILL_NOWRAP_PATCH_CSS = ':host{container-type:normal;}.bar{flex-wrap:nowrap;}.pill{white-space:nowrap;flex-shrink:0;}';

  const PILL_MOBILE_PATCH_ID = 'wf-pill-mobile-patch';
  const PILL_MOBILE_PATCH_CSS = [
    '@media (max-width: 600px), (pointer: coarse) {',
    '.bar{gap:5px;max-width:100%;overflow-x:auto;justify-content:flex-start;pointer-events:auto;touch-action:pan-x;scrollbar-width:none;box-sizing:border-box;}',
    '.bar::-webkit-scrollbar{display:none;}',
    '.pill{font-size:11px;padding:4px 8px;gap:5px;}',
    '}',
  ].join('');

  // Zero-DOM-injection folding styles for code blocks & tables (shared across Gemini & Search AI Mode).
  const FOLD_STYLE_ID = 'wf-declutter-fold-style';
  const FOLD_CSS = /* css */ `
    /* Gemini code blocks */
    code-block[data-wf-code-folded="1"] pre {
      display: none !important;
    }
    code-block[data-wf-code-folded] .code-block-decoration {
      cursor: pointer;
      user-select: none;
    }
    code-block[data-wf-code-folded="0"] .code-block-decoration > span:first-child::before {
      content: "▾ ";
      opacity: 0.75;
    }
    code-block[data-wf-code-folded="1"] .code-block-decoration > span:first-child::before {
      content: "▸ ";
      opacity: 0.9;
    }

    /* Search AI Mode code blocks (keeps .iMHp6c Copy footer visible) */
    .aiModeUiCodeBlock__Container[data-wf-code-folded="1"] [data-wf-code-body="1"] {
      display: none !important;
    }
    .aiModeUiCodeBlock__Container[data-wf-code-folded] [data-wf-code-hdr="1"] {
      cursor: pointer;
      user-select: none;
    }
    .aiModeUiCodeBlock__Container[data-wf-code-folded="0"] [data-wf-code-lbl="1"]::before {
      content: "▾ ";
      opacity: 0.75;
    }
    .aiModeUiCodeBlock__Container[data-wf-code-folded="1"] [data-wf-code-lbl="1"]::before {
      content: "▸ ";
      opacity: 0.9;
    }

    /* Code block line-count meta badge */
    [data-wf-code-meta]::after {
      content: "  ·  " attr(data-wf-code-meta);
      opacity: 0.6;
      font-size: 0.85em;
      font-weight: 400;
    }

    /* Tables (all tables on Gemini & Search AI Mode; top-left chevron clears right-edge Navigator) */
    table[data-wf-table-folded="1"][data-wf-table-mode="thead"] tbody {
      display: none !important;
    }
    table[data-wf-table-folded="1"][data-wf-table-mode="first-row"] tr:not([data-wf-table-hdr="1"]) {
      display: none !important;
    }
    table[data-wf-table-folded] [data-wf-table-hdr="1"] {
      cursor: pointer;
    }
    table[data-wf-table-folded="0"] [data-wf-table-meta]::before {
      content: "▾ ";
      opacity: 0.75;
    }
    table[data-wf-table-folded="1"] [data-wf-table-meta]::before {
      content: "▸ ";
      opacity: 0.9;
    }
    table[data-wf-table-folded] [data-wf-table-meta]::after {
      content: " (" attr(data-wf-table-meta) ")";
      opacity: 0.55;
      font-size: 0.85em;
      font-weight: 400;
    }
  `;

  function readBool(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : raw === 'true';
    } catch {
      return fallback;
    }
  }

  function writeBool(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch { /* ignore storage restrictions */ }
  }

  function setRootAttr(name, enabled) {
    const root = document.documentElement;
    if (!root) return;
    if (enabled) {
      if (root.getAttribute(name) !== '1') root.setAttribute(name, '1');
    } else if (root.hasAttribute(name)) {
      root.removeAttribute(name);
    }
  }

  function injectStyleOnce(id, cssText) {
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
  }

  function upsertShadowStyle(shadow, id, cssText) {
    if (!shadow) return;
    const existing = shadow.getElementById(id);
    if (existing) {
      if (existing.textContent !== cssText) existing.textContent = cssText;
      return;
    }
    const patch = document.createElement('style');
    patch.id = id;
    patch.textContent = cssText;
    shadow.appendChild(patch);
  }

  function isLayoutBox(el) {
    if (!(el instanceof HTMLElement) || !el.isConnected) return false;
    const { display } = getComputedStyle(el);
    return display !== 'none' && display !== 'contents';
  }

  function isVisible(el) {
    if (!(el instanceof HTMLElement) || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
    const op = parseFloat(s.opacity);
    return Number.isNaN(op) || op > 0;
  }

  function ensureStatusBarPatches() {
    const shadow = document.getElementById(META.HOST_ID)?.shadowRoot;
    if (!shadow) return;
    upsertShadowStyle(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    upsertShadowStyle(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
  }

  // Compatible with uai-ai-chat-enter-guard's shared window.__wfStatusBar contract.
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
    upsertShadowStyle(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    upsertShadowStyle(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);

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
          visible: isVisible(host),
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
  // Shared Zero-DOM-Injection Table Folding Engine
  // =========================================================================
  function countCodeLines(codeEl) {
    if (!codeEl) return 0;
    const raw = (codeEl.textContent || '').replace(/\n$/, '');
    if (!raw) return 0;
    return raw.split('\n').length;
  }

  function enhanceTables(rootSelector, excludeSelector) {
    const tables = document.querySelectorAll(rootSelector);
    for (const table of tables) {
      if (!(table instanceof HTMLTableElement) || !table.isConnected) continue;
      if (excludeSelector && table.closest(excludeSelector)) continue;

      let hdrEl = null;
      let hdrRow = null;
      let bodyRows = 0;
      let mode = 'thead';

      if (table.tHead && table.tHead.rows.length > 0) {
        hdrEl = table.tHead;
        hdrRow = table.tHead.rows[0];
        for (const tb of table.tBodies) bodyRows += tb.rows.length;
        mode = 'thead';
      } else if (table.rows.length >= 2) {
        hdrEl = table.rows[0];
        hdrRow = table.rows[0];
        bodyRows = table.rows.length - 1;
        mode = 'first-row';
      }

      if (!hdrEl || !hdrRow || bodyRows < 1) continue;
      const firstCell = hdrRow.cells[0];
      if (!(firstCell instanceof HTMLElement)) continue;

      const cols = hdrRow.cells.length;
      const meta = `${bodyRows}×${cols}`;
      if (hdrEl.dataset.wfTableHdr !== '1') hdrEl.dataset.wfTableHdr = '1';
      if (table.dataset.wfTableMode !== mode) table.dataset.wfTableMode = mode;
      if (firstCell.dataset.wfTableMeta !== meta) firstCell.dataset.wfTableMeta = meta;
      if (table.dataset.wfTableFolded === undefined) {
        table.dataset.wfTableFolded = '0';
      }
    }
  }

  function bindTableToggleListener() {
    document.addEventListener('click', (ev) => {
      if (!ev.isTrusted || !(ev.target instanceof Element)) return;
      if (ev.target.closest('a, button, input, select, textarea, [role="button"]')) return;
      const selText = window.getSelection?.()?.toString?.().trim();
      if (selText) return;
      const hdr = ev.target.closest('[data-wf-table-hdr="1"]');
      if (!hdr) return;
      const table = hdr.closest('table[data-wf-table-folded]');
      if (!(table instanceof HTMLTableElement)) return;
      const next = table.dataset.wfTableFolded === '1' ? '0' : '1';
      table.dataset.wfTableFolded = next;
      const firstMeta = hdr.querySelector('[data-wf-table-meta]')?.getAttribute('data-wf-table-meta') || null;
      log.info('table-toggle', { folded: next === '1', meta: firstMeta });
    });
  }

  // =========================================================================
  // Branch A: Gemini — Unified Declutter, Wide Lane + 10% Wider Chatbox,
  //           Zero-State, Canvas, Code & Table Folding
  // =========================================================================
  if (IS_GEMINI) {
    const GEMINI_ROUTE_RE = /^(?:\/u\/\d+)?(?:\/(?:app|notebook|students|scheduled)(?:\/.*)?|\/)?$/;
    const GEMINI_STOP_SEL = 'gem-icon-button.send-button.stop, button[aria-label="Stop response"], mat-icon[fonticon="stop"]';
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
    const GEMINI_ZERO_STATE_STYLE_ID = 'wf-gemini-zero-state-declutter';
    const GEMINI_ZERO_STATE_CSS = /* css */ `
      html[${META.GEMINI_HTML_ATTR}="1"] div.top-section-container.visible-primary-message.lm-centered,
      html[${META.GEMINI_HTML_ATTR}="1"] div.modular-zero-state-container:nth-of-type(2):not(:has(input-area-v2, rich-textarea, [contenteditable="true"])) {
        display: none !important;
      }
    `;
    // Desktop wide reading lane (80%, max 1080px) + chatbox 10% wider (88%, max 1188px).
    // Outer composer wrappers stay 100% so percentages never compound and hallucination-disclaimer keeps full width.
    const GEMINI_WIDE_STYLE_ID = 'wf-gemini-wide-layout';
    const GEMINI_WIDE_CSS = /* css */ `
      @media (min-width: 769px) {
        html[${META.GEMINI_HTML_ATTR}="1"] {
          --wf-gem-lane-w: min(1080px, 80%, calc(100% - 120px));
          --wf-gem-box-w: min(1188px, 88%, calc(100% - 88px));
          --bard-chat-window-max-width-default: 1080px !important;
          --bard-chat-window-content-width-default: 1080px !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container,
        html[${META.GEMINI_HTML_ATTR}="1"] conversation-container {
          width: var(--wf-gem-lane-w) !important;
          max-width: var(--wf-gem-lane-w) !important;
          margin-inline: auto !important;
          box-sizing: border-box !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container user-query,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container model-response,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .model-response,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .response-container,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .response-container-header,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .response-footer,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .response-container-footer,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container model-response-disclaimers,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .md-content,
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .message-content {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container model-response .md-content > * {
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container model-response .table-block .table-content {
          padding-inline: 0 !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .conversation-container .user-query-bubble-with-background:not(.edit-mode) {
          max-width: min(75%, 860px) !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] input-container,
        html[${META.GEMINI_HTML_ATTR}="1"] .input-area-container,
        html[${META.GEMINI_HTML_ATTR}="1"] .bottom-container,
        html[${META.GEMINI_HTML_ATTR}="1"] .bottom-bar-container,
        html[${META.GEMINI_HTML_ATTR}="1"] .initial-input-area .initial-input-area-container {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .input-glow-anchor,
        html[${META.GEMINI_HTML_ATTR}="1"] input-container > input-area-v2,
        html[${META.GEMINI_HTML_ATTR}="1"] .input-area-container > input-area-v2,
        html[${META.GEMINI_HTML_ATTR}="1"] .initial-input-area-container > input-area-v2 {
          width: var(--wf-gem-box-w) !important;
          max-width: var(--wf-gem-box-w) !important;
          margin-inline: auto !important;
          box-sizing: border-box !important;
        }
        html[${META.GEMINI_HTML_ATTR}="1"] .input-glow-anchor input-area-v2,
        html[${META.GEMINI_HTML_ATTR}="1"] input-area-v2 xapfileselectordropzone {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
      }
    `;

    const GEMINI_COPY = Object.freeze({
      ON_LABEL: 'Declutter',
      ON_TITLE: 'Declutter active (wider lane & chatbox, zero-state hidden, Canvas & code blocks auto-folded) — click to disable',
      OFF_LABEL: 'Declutter',
      OFF_TITLE: 'Declutter off (raw Gemini layout & expanded code blocks) — click to enable',
    });

    const GEMINI_COLLAPSE_RULES = Object.freeze([
      Object.freeze({
        id: 'inline-canvas-preview',
        hostSelector: 'immersive-entry-chip',
        expandedSelector: 'inline-preview',
        busySelector: '[aria-busy="true"]',
        closeSelector: 'gem-icon-button[fonticonname="close"] button, button[aria-label="Close"]',
      }),
    ]);

    const handledHosts = new WeakSet();
    const userToggledCode = new WeakSet();
    const state = {
      site: 'gemini',
      enabled: readBool(META.GEMINI_STORAGE_KEY, true),
      collapsedCount: 0,
      foldedCodeCount: 0,
    };

    // Apply root flag + zero-state/wide CSS at document-start to prevent first-paint flicker.
    setRootAttr(META.GEMINI_HTML_ATTR, state.enabled);
    injectStyleOnce(GEMINI_ZERO_STATE_STYLE_ID, GEMINI_ZERO_STATE_CSS);
    injectStyleOnce(GEMINI_WIDE_STYLE_ID, GEMINI_WIDE_CSS);
    injectStyleOnce(FOLD_STYLE_ID, FOLD_CSS);

    function isGeminiStreaming() {
      const el = document.querySelector(GEMINI_STOP_SEL);
      return Boolean(el && isVisible(el));
    }

    function getGeminiStatusBarMount() {
      const disclaimer = document.querySelector('hallucination-disclaimer');
      if (isLayoutBox(disclaimer)) return { parent: disclaimer, mode: MOUNT_MODE.OVERLAY };
      const container = document.querySelector('input-container');
      if (isLayoutBox(container)) return { parent: container, mode: MOUNT_MODE.FLOW };
      const inputArea = document.querySelector('input-area-v2');
      const inputAnchor = inputArea?.closest('.input-glow-anchor');
      if (isLayoutBox(inputAnchor)) return { parent: inputAnchor, mode: MOUNT_MODE.FLOW };
      if (isLayoutBox(inputArea)) return { parent: inputArea, mode: MOUNT_MODE.FLOW };
      return null;
    }

    function isEditable(el) {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable;
    }

    function collapseExpandedElements() {
      if (!state.enabled) return;
      for (const rule of GEMINI_COLLAPSE_RULES) {
        const hosts = document.querySelectorAll(rule.hostSelector);
        for (const host of hosts) {
          if (!(host instanceof HTMLElement) || handledHosts.has(host)) continue;
          const expanded = host.querySelector(rule.expandedSelector);
          if (!(expanded instanceof HTMLElement)) continue;
          if (rule.busySelector && expanded.querySelector(rule.busySelector)) continue;
          const closeBtn = expanded.querySelector(rule.closeSelector);
          if (!(closeBtn instanceof HTMLButtonElement)) continue;
          if (closeBtn.disabled || closeBtn.getAttribute('aria-disabled') === 'true') continue;

          const prevFocus = isEditable(document.activeElement) ? document.activeElement : null;
          handledHosts.add(host);
          closeBtn.click();
          state.collapsedCount += 1;
          log.info('canvas-auto-collapse', { rule: rule.id, total: state.collapsedCount });
          if (prevFocus && prevFocus.isConnected && document.activeElement !== prevFocus) {
            try { prevFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
          }
        }
      }
    }

    function enhanceGeminiCodeBlocks() {
      const streaming = isGeminiStreaming();
      const responses = streaming ? document.querySelectorAll('model-response') : null;
      const activeResponse = responses && responses.length > 0 ? responses[responses.length - 1] : null;

      for (const host of document.querySelectorAll('code-block')) {
        if (!(host instanceof HTMLElement) || !host.isConnected) continue;
        if (activeResponse && activeResponse.contains(host)) continue;
        const hdr = host.querySelector('.code-block-decoration');
        const lbl = hdr?.querySelector(':scope > span:first-child') || hdr?.querySelector('span');
        const codeEl = host.querySelector('pre code') || host.querySelector('pre');
        if (!(lbl instanceof HTMLElement) || !codeEl) continue;

        const lines = countCodeLines(codeEl);
        if (lines > 0) {
          const meta = `${lines} ${lines === 1 ? 'line' : 'lines'}`;
          if (lbl.dataset.wfCodeMeta !== meta) lbl.dataset.wfCodeMeta = meta;
        }

        if (!userToggledCode.has(host)) {
          const want = state.enabled ? '1' : '0';
          if (host.dataset.wfCodeFolded !== want) {
            host.dataset.wfCodeFolded = want;
            if (want === '1') state.foldedCodeCount += 1;
          }
        } else if (host.dataset.wfCodeFolded === undefined) {
          host.dataset.wfCodeFolded = '0';
        }
      }
    }

    function onGeminiPillToggle() {
      state.enabled = !state.enabled;
      writeBool(META.GEMINI_STORAGE_KEY, state.enabled);
      setRootAttr(META.GEMINI_HTML_ATTR, state.enabled);
      log.info('toggle', { site: 'gemini', enabled: state.enabled });
      syncGemini();
    }

    function renderGeminiPill() {
      if (!document.body) return;
      if (!GEMINI_ROUTE_RE.test(location.pathname)) {
        window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
        return;
      }
      injectStyleOnce(GEMINI_PAGE_STYLE_ID, GEMINI_PAGE_CSS);
      const bar = getOrCreateStatusBar(getGeminiStatusBarMount);
      bar.setPill(META.PILL_ID, {
        label: state.enabled ? GEMINI_COPY.ON_LABEL : GEMINI_COPY.OFF_LABEL,
        state: state.enabled ? 'ok' : 'off',
        title: state.enabled ? GEMINI_COPY.ON_TITLE : GEMINI_COPY.OFF_TITLE,
        onClick: onGeminiPillToggle,
      });
    }

    function syncGemini() {
      if (!document.body) return;
      const onRoute = GEMINI_ROUTE_RE.test(location.pathname);
      setRootAttr(META.GEMINI_HTML_ATTR, onRoute && state.enabled);
      if (!onRoute) {
        window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
        return;
      }
      injectStyleOnce(GEMINI_ZERO_STATE_STYLE_ID, GEMINI_ZERO_STATE_CSS);
      injectStyleOnce(GEMINI_WIDE_STYLE_ID, GEMINI_WIDE_CSS);
      injectStyleOnce(FOLD_STYLE_ID, FOLD_CSS);
      collapseExpandedElements();
      enhanceGeminiCodeBlocks();
      enhanceTables('model-response table', null);
      renderGeminiPill();
    }

    function bootGemini() {
      log.info('boot', { v: META.VERSION, site: 'gemini', enabled: state.enabled, path: location.pathname });

      // Respect manual Canvas opens + toggle code-block fold on header click.
      document.addEventListener('click', (ev) => {
        if (!ev.isTrusted || !(ev.target instanceof Element)) return;
        for (const rule of GEMINI_COLLAPSE_RULES) {
          const host = ev.target.closest(rule.hostSelector);
          if (host) handledHosts.add(host);
        }
        const hdr = ev.target.closest('code-block .code-block-decoration');
        if (hdr && !ev.target.closest('.buttons, button, gem-icon-button, a')) {
          const host = hdr.closest('code-block');
          if (host instanceof HTMLElement) {
            const next = host.dataset.wfCodeFolded === '1' ? '0' : '1';
            host.dataset.wfCodeFolded = next;
            userToggledCode.add(host);
            log.info('code-toggle', { site: 'gemini', folded: next === '1' });
          }
        }
      }, { capture: true });

      bindTableToggleListener();

      let timer = null;
      const scheduleSync = () => {
        clearTimeout(timer);
        timer = setTimeout(syncGemini, TIMING.OBSERVER_DEBOUNCE_MS);
      };

      const observer = new MutationObserver(scheduleSync);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-busy'],
      });
      window.addEventListener('popstate', scheduleSync);
      syncGemini();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootGemini, { once: true });
    } else {
      bootGemini();
    }

    window[META.SCRIPT_KEY] = Object.freeze({
      version: META.VERSION,
      state,
      sync: syncGemini,
    });
    return;
  }

  // =========================================================================
  // Branch B: Google Search AI Mode — RHS Rail, Pencil-Aligned Right Limit,
  //           Code & Table Folding
  // =========================================================================
  const SEL = Object.freeze({
    rhsCol: '[data-container-id="rhs-col"]',
    untaggedRhsCol: '[data-container-id="rhs-col"]:not([data-wf-rhs-tagged])',
    sendBtn: 'button[data-xid="input-plate-send-button"]',
    aiCodeBlock: '.aiModeUiCodeBlock__Container',
  });

  const SEARCH_STYLE_ID = 'wf-search-ai-rhs-style';
  const SEARCH_COPY = Object.freeze({
    HIDDEN_LABEL: 'Declutter',
    HIDDEN_TITLE: 'Declutter active (RHS sources rail hidden, right border aligned to temp-chat button & code blocks auto-folded) — click for raw page',
    SHOWN_LABEL: 'Declutter',
    SHOWN_TITLE: 'Declutter off (RHS sources rail visible & code blocks expanded) — click to declutter',
  });

  // Pure attribute selectors (zero :has() overhead during streaming mutations).
  const PAGE_CSS = /* css */ `
    html[${META.SEARCH_HTML_ATTR}="1"] [data-container-id="rhs-col"],
    html[${META.SEARCH_HTML_ATTR}="1"] [data-wf-rhs-wrap="1"] {
      display: none !important;
    }
    html[${META.SEARCH_HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-wide="1"] {
      width: 100% !important;
      max-width: 100% !important;
      flex: 1 1 0% !important;
      min-width: 0 !important;
    }
    html[${META.SEARCH_HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-wide="1"] > div {
      max-width: 100% !important;
    }
    html[${META.SEARCH_HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-dock="1"] {
      grid-column: 2 / -2 !important;
      width: 100% !important;
      max-width: 100% !important;
      margin-right: 0 !important;
    }
    html[${META.AIM_LIMIT_ATTR}="1"] div[data-scope-id="turn"] {
      padding-right: var(--wf-aim-turn-pr, ${LAYOUT.AIM_FALLBACK_RIGHT_INSET_PX}px) !important;
      box-sizing: border-box !important;
    }
  `;

  function isSearchAiUrl() {
    if (location.pathname.startsWith('/aimode')) return true;
    const params = new URLSearchParams(location.search);
    return params.get('udm') === '50' || params.get('atvm') === '1';
  }

  function findSearchAiPlate() {
    const sendBtn = document.querySelector(SEL.sendBtn);
    if (!sendBtn) return null;
    let node = sendBtn.parentElement;
    for (let i = 0; i < LAYOUT.MAX_ANCESTOR_STEPS && node; i += 1, node = node.parentElement) {
      if (node.querySelector('textarea')) return node;
    }
    return null;
  }

  function findSearchAiAvatar() {
    const vw = window.innerWidth;
    const isAvatarBox = (el) => {
      if (!(el instanceof HTMLElement) || !isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= 130 && r.left > vw * 0.6 &&
        r.width >= 20 && r.width <= 64 && r.height >= 20 && r.height <= 64;
    };
    const sels = [
      'a[aria-label^="Google Account"]',
      'a[href*="SignOutOptions"]',
      '#gb a[aria-label*="Google Account"]',
      '#gb img[src*="googleusercontent.com"]',
      'img[src*="googleusercontent.com"]',
    ];
    for (const sel of sels) {
      const matches = [...document.querySelectorAll(sel)].filter(isAvatarBox);
      if (matches.length) {
        return matches.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
      }
    }
    return null;
  }

  function findSearchAiTempChatBtn() {
    const vw = window.innerWidth;
    const isTopRightCtrl = (el) => {
      if (!(el instanceof HTMLElement) || !isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= 120 && r.left > vw * 0.5 &&
        r.width >= 18 && r.width <= 64 && r.height >= 18 && r.height <= 64;
    };

    const directSels = [
      'button[aria-label*="Temporary" i]',
      'a[aria-label*="Temporary" i]',
      'button[data-tooltip*="Temporary" i]',
      'a[data-tooltip*="Temporary" i]',
      'button[title*="Temporary" i]',
      'a[title*="Temporary" i]',
      'button[aria-label*="temporár" i]',
      'a[aria-label*="temporár" i]',
      'button[aria-label*="Incognito" i]',
      'a[aria-label*="Incognito" i]',
    ];
    for (const sel of directSels) {
      const el = [...document.querySelectorAll(sel)].find(isTopRightCtrl);
      if (el) return el;
    }

    // Geometric fallback: icon button immediately left of the 9-dots Google apps button.
    const appsBtn = [
      ...document.querySelectorAll(
        'a[aria-label="Google apps"], button[aria-label="Google apps"], a[aria-label*="Google apps" i], #gb a[href*="about/products"], #gb a[role="button"][aria-expanded]'
      ),
    ].find(isTopRightCtrl);
    if (appsBtn) {
      const appsRect = appsBtn.getBoundingClientRect();
      const leftOfApps = [...document.querySelectorAll('button, a')].filter((el) => {
        if (el === appsBtn || !isTopRightCtrl(el)) return false;
        const r = el.getBoundingClientRect();
        return r.right <= appsRect.left - 2 && r.right >= appsRect.left - 96 &&
          Math.abs((r.top + r.bottom) / 2 - (appsRect.top + appsRect.bottom) / 2) <= 24;
      });
      if (leftOfApps.length) {
        return leftOfApps.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
      }
    }
    return null;
  }

  function syncSearchRightLimit(hasVisibleRhs) {
    const root = document.documentElement;
    if (!root) return;
    if (window.innerWidth < LAYOUT.AIM_DESKTOP_MIN_PX || hasVisibleRhs) {
      setRootAttr(META.AIM_LIMIT_ATTR, false);
      root.style.removeProperty('--wf-aim-turn-pr');
      return;
    }

    const turnEl = [...document.querySelectorAll('div[data-scope-id="turn"]')].find(isVisible);
    if (!(turnEl instanceof HTMLElement)) {
      setRootAttr(META.AIM_LIMIT_ATTR, false);
      return;
    }

    const turnRect = turnEl.getBoundingClientRect();
    let targetRight = window.innerWidth - LAYOUT.AIM_FALLBACK_RIGHT_INSET_PX;
    const tempBtn = findSearchAiTempChatBtn();
    if (tempBtn) {
      targetRight = Math.round(tempBtn.getBoundingClientRect().right);
    } else {
      const avatar = findSearchAiAvatar();
      if (avatar) {
        targetRight = Math.round(avatar.getBoundingClientRect().left - 74);
      }
    }

    const rawPad = Math.round(turnRect.right - targetRight);
    const maxPad = Math.max(
      LAYOUT.AIM_MIN_RIGHT_PAD_PX,
      Math.round(turnRect.width - LAYOUT.AIM_MIN_TURN_CONTENT_PX)
    );
    const clampedPad = Math.max(LAYOUT.AIM_MIN_RIGHT_PAD_PX, Math.min(maxPad, rawPad));
    if (rawPad > 0) {
      const nextVal = `${clampedPad}px`;
      if (root.style.getPropertyValue('--wf-aim-turn-pr') !== nextVal) {
        root.style.setProperty('--wf-aim-turn-pr', nextVal);
      }
      setRootAttr(META.AIM_LIMIT_ATTR, true);
    } else {
      setRootAttr(META.AIM_LIMIT_ATTR, false);
      root.style.removeProperty('--wf-aim-turn-pr');
    }
  }

  function isContentSibling(el) {
    if (!(el instanceof HTMLElement) || el.tagName !== 'DIV') return false;
    if (getComputedStyle(el).display === 'none') return false;
    const r = el.getBoundingClientRect();
    if (r.width >= LAYOUT.MIN_CONTENT_WIDTH_PX) return true;
    return el.childElementCount > 0 && (el.textContent || '').trim().length > 0;
  }

  function getSearchStatusBarMount() {
    const plate = findSearchAiPlate();
    if (isLayoutBox(plate)) {
      return { parent: plate, mode: MOUNT_MODE.BELOW_OVERLAY };
    }
    return null;
  }

  const userToggledCode = new WeakSet();
  const state = {
    site: 'search-ai-mode',
    hidden: readBool(META.SEARCH_STORAGE_KEY, true),
    foldedCodeCount: 0,
  };

  function isAiModeActive() {
    return isSearchAiUrl() || Boolean(findSearchAiPlate());
  }

  function applyRootFlags(hasRhs) {
    const active = isAiModeActive();
    setRootAttr(META.SEARCH_HTML_ATTR, active && state.hidden);
    setRootAttr(META.HAS_RHS_ATTR, active && Boolean(hasRhs));
  }

  function tagRhsLayouts() {
    const nodes = document.querySelectorAll(SEL.untaggedRhsCol);
    if (!nodes.length) return;

    const toMarkDone = [];
    const toWrap = [];
    const toWide = [];

    for (const rhs of nodes) {
      if (!(rhs instanceof HTMLElement)) continue;
      const wrap = rhs.parentElement;
      if (!(wrap instanceof HTMLElement) || wrap === document.body) continue;

      if (wrap.children.length === 1) {
        toWrap.push(wrap);
      }

      const flexRow = wrap.parentElement;
      if (!(flexRow instanceof HTMLElement) || flexRow === document.body) continue;
      if (!getComputedStyle(flexRow).display.includes('flex')) continue;

      let foundContentSibling = false;
      for (const child of flexRow.children) {
        if (child !== wrap && isContentSibling(child)) {
          toWide.push(child);
          foundContentSibling = true;
        }
      }

      const turnWrap = flexRow.parentElement;
      const turnRoot = turnWrap?.parentElement;
      if (
        turnWrap instanceof HTMLElement &&
        turnWrap.children.length === 1 &&
        turnRoot instanceof HTMLElement &&
        turnRoot !== document.body &&
        turnRoot !== document.documentElement
      ) {
        for (const child of turnRoot.children) {
          if (child !== turnWrap && isContentSibling(child)) {
            toWide.push(child);
          }
        }
      }

      if (foundContentSibling) {
        toMarkDone.push(rhs);
      }
    }

    for (const rhs of toMarkDone) rhs.dataset[META.TAG_DONE] = '1';
    for (const el of toWrap) el.dataset[META.TAG_WRAP] = '1';
    for (const el of toWide) el.dataset[META.TAG_WIDE] = '1';
  }

  function tagComposerDock() {
    const plate = findSearchAiPlate();
    if (!plate || plate.closest('[data-wf-rhs-dock="1"]')) return;

    let cur = plate;
    for (let i = 0; i < LAYOUT.DOCK_ANCESTOR_STEPS && cur instanceof HTMLElement; i += 1, cur = cur.parentElement) {
      const parent = cur.parentElement;
      if (!(parent instanceof HTMLElement) || parent === document.body) break;
      const ps = getComputedStyle(parent);
      if (ps.position === 'fixed' && ps.display.includes('grid')) {
        const trackCount = ps.gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length;
        if (trackCount >= LAYOUT.MIN_DOCK_GRID_COLS) {
          if (cur.dataset[META.TAG_DOCK] !== '1') {
            cur.dataset[META.TAG_DOCK] = '1';
          }
        }
        return;
      }
    }
  }

  function enhanceSearchCodeBlocks() {
    const hosts = document.querySelectorAll(`${SEL.aiCodeBlock}[data-complete="true"]`);
    let count = 0;
    for (const host of hosts) {
      if (!(host instanceof HTMLElement) || !host.isConnected) continue;
      const pre = host.querySelector('pre');
      if (!pre) continue;
      const body = host.querySelector('.PGvq2d') || (pre.parentElement !== host ? pre.parentElement : null);
      if (!(body instanceof HTMLElement)) continue;
      const hdr = host.querySelector('.a2TNg') || body.previousElementSibling;
      if (!(hdr instanceof HTMLElement)) continue;
      const lbl = host.querySelector('.GlO4G') || hdr.firstElementChild || hdr;
      if (!(lbl instanceof HTMLElement)) continue;

      if (body.dataset.wfCodeBody !== '1') body.dataset.wfCodeBody = '1';
      if (hdr.dataset.wfCodeHdr !== '1') hdr.dataset.wfCodeHdr = '1';
      if (lbl.dataset.wfCodeLbl !== '1') lbl.dataset.wfCodeLbl = '1';

      const codeEl = pre.querySelector('code') || pre;
      const lines = countCodeLines(codeEl);
      if (lines > 0) {
        const meta = `${lines} ${lines === 1 ? 'line' : 'lines'}`;
        if (lbl.dataset.wfCodeMeta !== meta) lbl.dataset.wfCodeMeta = meta;
      }

      if (!userToggledCode.has(host)) {
        const want = state.hidden ? '1' : '0';
        if (host.dataset.wfCodeFolded !== want) {
          host.dataset.wfCodeFolded = want;
          if (want === '1') state.foldedCodeCount += 1;
        }
      } else if (host.dataset.wfCodeFolded === undefined) {
        host.dataset.wfCodeFolded = '0';
      }
      count += 1;
    }
    return count;
  }

  function onSearchPillToggle() {
    state.hidden = !state.hidden;
    writeBool(META.SEARCH_STORAGE_KEY, state.hidden);
    log.info('toggle', { site: 'search-ai-mode', enabled: state.hidden });
    syncSearch();
  }

  function renderSearchPill(showPill) {
    if (!document.body) return;
    if (!isAiModeActive() || !showPill) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }

    const bar = getOrCreateStatusBar(getSearchStatusBarMount);
    bar.setPill(META.PILL_ID, {
      label: state.hidden ? SEARCH_COPY.HIDDEN_LABEL : SEARCH_COPY.SHOWN_LABEL,
      state: state.hidden ? 'ok' : 'off',
      title: state.hidden ? SEARCH_COPY.HIDDEN_TITLE : SEARCH_COPY.SHOWN_TITLE,
      onClick: onSearchPillToggle,
    });
  }

  function syncSearch() {
    const active = isAiModeActive();
    if (!active) {
      applyRootFlags(false);
      syncSearchRightLimit(true);
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }
    const rhsNodes = [...document.querySelectorAll(SEL.rhsCol)];
    const hasRhs = rhsNodes.length > 0;
    injectStyleOnce(SEARCH_STYLE_ID, PAGE_CSS);
    injectStyleOnce(FOLD_STYLE_ID, FOLD_CSS);
    applyRootFlags(hasRhs);
    if (hasRhs) {
      tagRhsLayouts();
      tagComposerDock();
    }
    const hasVisibleRhs = !state.hidden && rhsNodes.some(isVisible);
    syncSearchRightLimit(hasVisibleRhs);
    const codeCount = enhanceSearchCodeBlocks();
    enhanceTables('div[data-scope-id="turn"] table', SEL.rhsCol);
    renderSearchPill(hasRhs || codeCount > 0);
  }

  // Apply root flag + pre-paint stylesheet at document-start when URL is already AI Mode.
  if (isSearchAiUrl()) {
    injectStyleOnce(SEARCH_STYLE_ID, PAGE_CSS);
    injectStyleOnce(FOLD_STYLE_ID, FOLD_CSS);
    setRootAttr(META.SEARCH_HTML_ATTR, state.hidden);
  }

  function bootSearch() {
    log.info('boot', { v: META.VERSION, site: 'search-ai-mode', enabled: state.hidden, path: location.pathname });

    document.addEventListener('click', (ev) => {
      if (!ev.isTrusted || !(ev.target instanceof Element)) return;
      const hdr = ev.target.closest('[data-wf-code-hdr="1"]');
      if (hdr && !ev.target.closest('button, a')) {
        const host = hdr.closest(SEL.aiCodeBlock);
        if (host instanceof HTMLElement) {
          const next = host.dataset.wfCodeFolded === '1' ? '0' : '1';
          host.dataset.wfCodeFolded = next;
          userToggledCode.add(host);
          log.info('code-toggle', { site: 'search-ai-mode', folded: next === '1' });
        }
      }
    }, { capture: true });

    bindTableToggleListener();

    let timer = null;
    const scheduleSync = () => {
      clearTimeout(timer);
      timer = setTimeout(syncSearch, TIMING.OBSERVER_DEBOUNCE_MS);
    };
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', syncSearch);
    window.addEventListener('resize', scheduleSync, { passive: true });
    syncSearch();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSearch, { once: true });
  } else {
    bootSearch();
  }

  window[META.SCRIPT_KEY] = Object.freeze({ version: META.VERSION, state, sync: syncSearch });
})();
