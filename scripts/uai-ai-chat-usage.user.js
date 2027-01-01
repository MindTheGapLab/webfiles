// ==UserScript==
// @name         UAI AI Chat Usage Limits
// @namespace    MindTheGapLab.webfiles
// @version      0.1.4
// @description  Displays compact Gemini 5-hour and weekly usage percentages and reset countdowns inside the shared #wf-status-bar-host pill bar by reading /usage on demand with multi-tab caching.
// @match        https://gemini.google.com/*
// @grant        none
// @noframes
// @run-at       document-start
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-usage.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-usage.user.js
// ==/UserScript==

(() => {
  'use strict';

  if (window !== window.top) return;
  if (location.hostname !== 'gemini.google.com') return;

  const META = Object.freeze({
    VERSION: '0.1.4',
    SCRIPT_KEY: '__wfChatUsage',
    STATUS_BAR_KEY: '__wfStatusBar',
    STATUS_HOST_ID: 'wf-status-bar-host',
    PILL_ID: 'chat-usage',
    CACHE_PREFIX: 'wf:chat-usage:cache:',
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

  const log = getOrCreateWfLog().scope('usage');

  const TIMING = Object.freeze({
    BOOT_DELAY_MS: 1400,
    OBSERVER_DEBOUNCE_MS: 500,
    CACHE_TTL_MS: 5 * 60 * 1000,
    RESET_REFETCH_COOLDOWN_MS: 30 * 1000,
    RESPONSE_COOLDOWN_MS: 90 * 1000,
    MANUAL_COOLDOWN_MS: 3000,
    FAIL_BACKOFF_MS: 10 * 60 * 1000,
    LONG_PRESS_MS: 600,
  });

  const LAYOUT = Object.freeze({
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    BAR_HEIGHT_PX: 32,
    DISCLAIMER_INNER_PX: 28,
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

  const USAGE_PILL_STYLE_ID = 'wf-usage-pill-style';
  const USAGE_PILL_CSS = /* css */ `
    .pill[data-wf-pill-id="${META.PILL_ID}"][data-wf-usage-split="1"] {
      padding: 0;
      gap: 0;
      overflow: hidden;
      background: var(--wf-bg);
      border-color: var(--wf-border);
      color: var(--wf-fg);
    }
    .pill[data-wf-pill-id="${META.PILL_ID}"][data-wf-usage-split="1"]:hover {
      border-color: var(--wf-border-hover);
      color: var(--wf-fg-hover);
    }
    .pill[data-wf-pill-id="${META.PILL_ID}"][data-wf-usage-split="1"] .dot,
    .pill[data-wf-pill-id="${META.PILL_ID}"][data-wf-usage-split="1"] .txt {
      display: none;
    }
    .pill[data-wf-pill-id="${META.PILL_ID}"][data-wf-usage-fetching="1"] .wf-u-wrap {
      opacity: 0.55;
    }
    .wf-u-wrap {
      display: inline-flex;
      align-items: stretch;
      transition: opacity 150ms ease;
    }
    .wf-u-seg {
      position: relative;
      display: inline-flex;
      align-items: center;
      padding: 5px 9px;
      line-height: 1.2;
      overflow: hidden;
      --wf-u-accent: #22c55e;
      --wf-u-tint: rgba(34, 197, 94, 0.16);
    }
    .wf-u-seg + .wf-u-seg {
      border-left: 1px solid rgba(255, 255, 255, 0.14);
    }
    .wf-u-seg[data-tier="mid"] {
      color: #fde68a;
      --wf-u-accent: #f59e0b;
      --wf-u-tint: rgba(245, 158, 11, 0.18);
    }
    .wf-u-seg[data-tier="high"] {
      color: #fed7aa;
      --wf-u-accent: #f97316;
      --wf-u-tint: rgba(249, 115, 22, 0.22);
    }
    .wf-u-seg[data-tier="crit"] {
      color: #fecaca;
      --wf-u-accent: #ef4444;
      --wf-u-tint: rgba(239, 68, 68, 0.26);
    }
    .wf-u-fill {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: var(--wf-u-pct, 0%);
      background: var(--wf-u-tint);
      pointer-events: none;
      transition: width 200ms ease;
    }
    .wf-u-bar {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 2px;
      width: var(--wf-u-pct, 0%);
      background: var(--wf-u-accent);
      pointer-events: none;
      transition: width 200ms ease;
    }
    .wf-u-lbl {
      position: relative;
      z-index: 1;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 600px), (pointer: coarse) {
      .wf-u-seg { padding: 4px 6px; }
    }
    @container (max-width: 460px) {
      .wf-u-seg { padding: 4px 6px; }
    }
  `;

  const GEMINI_STOP_SEL = 'gem-icon-button.send-button.stop, button[aria-label="Stop response"], mat-icon[fonticon="stop"]';

  const GEMINI_ROUTE_RE = /^(?:\/u\/\d+)?(?:\/(?:app|notebook|students|scheduled)(?:\/.*)?|\/)?$/;
  const GEMINI_PAGE_STYLE_ID = 'wf-gemini-hide-disclaimer';
  const GEMINI_PAGE_CSS = /* css */ `
    hallucination-disclaimer {
      position: relative !important;
      box-sizing: border-box !important;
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

  function injectStyleOnce(id, cssText) {
    if (!cssText || document.getElementById(id)) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = cssText;
    parent.appendChild(style);
  }

  function injectShadowStyleOnce(shadow, id, cssText) {
    if (!shadow || shadow.getElementById(id)) return;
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

  function getStatusBarMount() {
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

  function ensureStatusBarPatches() {
    const shadow = document.getElementById(META.STATUS_HOST_ID)?.shadowRoot;
    if (!shadow) return;
    injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
    injectShadowStyleOnce(shadow, USAGE_PILL_STYLE_ID, USAGE_PILL_CSS);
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
    injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
    injectShadowStyleOnce(shadow, USAGE_PILL_STYLE_ID, USAGE_PILL_CSS);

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
  // Usage Data Extraction & Multi-Tab Cache
  // =========================================================================
  function getAccountPrefix() {
    const m = location.pathname.match(/^\/u\/\d+/);
    return m ? m[0] : '';
  }

  function getUsageUrl() {
    return `${getAccountPrefix()}/usage`;
  }

  function getCacheKey() {
    return `${META.CACHE_PREFIX}${getAccountPrefix() || 'u0'}`;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(getCacheKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeCache(snapshot) {
    try {
      localStorage.setItem(getCacheKey(), JSON.stringify(snapshot));
    } catch { /* ignore storage restrictions */ }
  }

  function extractPoolsFromHtml(rawHtml) {
    const text = rawHtml.replace(/\\+"/g, '"');
    const pools = {};
    for (const type of ['GXU_FIVE_HOURLY', 'GXU_WEEKLY']) {
      const needle = `"poolType":"${type}"`;
      let pos = 0;
      while ((pos = text.indexOf(needle, pos)) !== -1) {
        let start = pos;
        let depth = 0;
        const minStart = Math.max(0, pos - 400);
        while (start > minStart) {
          start -= 1;
          const ch = text[start];
          if (ch === '}') depth += 1;
          else if (ch === '{') {
            if (depth === 0) break;
            depth -= 1;
          }
        }
        if (text[start] !== '{') {
          pos += needle.length;
          continue;
        }

        let end = start;
        depth = 0;
        const maxEnd = Math.min(text.length, start + 600);
        let inStr = false;
        let esc = false;
        while (end < maxEnd) {
          const ch = text[end];
          if (inStr) {
            if (esc) esc = false;
            else if (ch === '\\') esc = true;
            else if (ch === '"') inStr = false;
          } else if (ch === '"') {
            inStr = true;
          } else if (ch === '{') {
            depth += 1;
          } else if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
              end += 1;
              break;
            }
          }
          end += 1;
        }

        try {
          const obj = JSON.parse(text.slice(start, end));
          if (
            obj &&
            obj.poolType === type &&
            typeof obj.percentageUsed === 'number' &&
            Number.isFinite(obj.percentageUsed) &&
            obj.percentageUsed >= 0
          ) {
            const resetsAtMs = obj.gxu?.windowRefreshesAt ? Date.parse(obj.gxu.windowRefreshesAt) : NaN;
            pools[type] = {
              pct: Math.round(obj.percentageUsed * 100),
              resetsAtMs: Number.isFinite(resetsAtMs) ? resetsAtMs : null,
            };
            break;
          }
        } catch { /* ignore malformed candidate and scan next */ }
        pos += needle.length;
      }
    }
    return {
      fiveHour: pools.GXU_FIVE_HOURLY || null,
      weekly: pools.GXU_WEEKLY || null,
    };
  }

  function isResetDue(snap, now = Date.now()) {
    if (!snap) return false;
    return Boolean(
      (snap.fiveHour?.resetsAtMs && snap.fiveHour.resetsAtMs <= now) ||
      (snap.weekly?.resetsAtMs && snap.weekly.resetsAtMs <= now)
    );
  }

  function formatReset(ms, includeDate) {
    if (!ms) return '';
    try {
      const opts = includeDate
        ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
        : { hour: 'numeric', minute: '2-digit' };
      return new Intl.DateTimeFormat(undefined, opts).format(new Date(ms));
    } catch {
      return '';
    }
  }

  function formatCountdown(ms, compact = false) {
    if (!ms) return '';
    const diffMs = ms - Date.now();
    if (diffMs <= 0) return 'due';
    const totalMins = Math.max(1, Math.round(diffMs / 60000));
    const pfx = compact ? '' : 'in ';
    if (totalMins < 60) return `${pfx}${totalMins}m`;
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hours < 24) return mins ? `${pfx}${hours}h${mins}m` : `${pfx}${hours}h`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `${pfx}${days}d${remHours}h` : `${pfx}${days}d`;
  }

  function formatAge(fetchedAt) {
    const mins = Math.max(0, Math.round((Date.now() - fetchedAt) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    return `${Math.round(mins / 60)}h ago`;
  }

  function getUsageTier(pct) {
    if (pct >= 95) return 'crit';
    if (pct >= 80) return 'high';
    if (pct >= 60) return 'mid';
    return 'ok';
  }

  function buildSplitSegment(pool) {
    const pct = pool.pct;
    const clamped = Math.max(0, Math.min(100, pct));
    const seg = document.createElement('span');
    seg.className = 'wf-u-seg';
    seg.dataset.tier = getUsageTier(pct);
    seg.style.setProperty('--wf-u-pct', `${clamped}%`);

    const fill = document.createElement('span');
    fill.className = 'wf-u-fill';
    const barEl = document.createElement('span');
    barEl.className = 'wf-u-bar';
    const lbl = document.createElement('span');
    lbl.className = 'wf-u-lbl';
    const cd = formatCountdown(pool.resetsAtMs, true);
    lbl.textContent = cd ? `${pct}% · ${cd}` : `${pct}%`;

    seg.append(fill, barEl, lbl);
    return seg;
  }

  function renderSplitUsageDom(snap) {
    const shadow = document.getElementById(META.STATUS_HOST_ID)?.shadowRoot;
    const btn = shadow?.querySelector(`[data-wf-pill-id="${META.PILL_ID}"]`);
    if (!(btn instanceof HTMLElement)) return;

    const hasPools = Boolean(snap && (snap.fiveHour || snap.weekly));
    btn.dataset.wfUsageFetching = state.fetching ? '1' : '0';

    if (!hasPools) {
      delete btn.dataset.wfUsageSplit;
      btn.querySelector('.wf-u-wrap')?.remove();
      return;
    }

    btn.dataset.wfUsageSplit = '1';
    let wrap = btn.querySelector('.wf-u-wrap');
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.className = 'wf-u-wrap';
      const txt = btn.querySelector('.txt') || btn.lastElementChild;
      // Preserve .txt as lastElementChild for shared status-bar compatibility.
      if (txt) {
        btn.insertBefore(wrap, txt);
      } else {
        btn.appendChild(wrap);
      }
    }

    const frag = document.createDocumentFragment();
    if (snap.fiveHour) frag.appendChild(buildSplitSegment(snap.fiveHour));
    if (snap.weekly) frag.appendChild(buildSplitSegment(snap.weekly));
    wrap.replaceChildren(frag);
  }

  // =========================================================================
  // Controller
  // =========================================================================
  const state = {
    snapshot: null,
    fetching: false,
    unavailableUntil: 0,
    lastManualAt: 0,
    lastResetRefetchAt: 0,
    wasStreaming: false,
  };

  function isChatRoute() {
    return GEMINI_ROUTE_RE.test(location.pathname);
  }

  function isStreamingNow() {
    const el = document.querySelector(GEMINI_STOP_SEL);
    return Boolean(el && isVisible(el));
  }

  function openUsagePage() {
    const url = getUsageUrl();
    log.info('open-usage-page', { url });
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function onPillClick(ev) {
    if (ev?.shiftKey || ev?.metaKey || ev?.ctrlKey) {
      openUsagePage();
      return;
    }
    if (Date.now() - state.lastManualAt < TIMING.MANUAL_COOLDOWN_MS) {
      log.debug('manual-refresh-debounced');
      return;
    }
    state.lastManualAt = Date.now();
    state.unavailableUntil = 0;
    refreshUsage({ force: true, reason: 'manual-click' });
  }

  function renderPill() {
    if (!document.body) return;
    if (!isChatRoute()) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }
    const snap = state.snapshot;
    if (!snap && !state.fetching && Date.now() < state.unavailableUntil) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }
    if (!snap && !state.fetching) return;

    injectStyleOnce(GEMINI_PAGE_STYLE_ID, GEMINI_PAGE_CSS);
    const bar = getOrCreateStatusBar(getStatusBarMount);

    let label = 'usage…';
    let pillState = 'busy';
    let title = 'Fetching Gemini usage limits…';

    if (snap && (snap.fiveHour || snap.weekly)) {
      label = '';
      const peak = Math.max(snap.fiveHour?.pct ?? 0, snap.weekly?.pct ?? 0);
      pillState = state.fetching
        ? 'busy'
        : (peak >= 95 ? 'warn' : (peak >= 80 ? 'busy' : 'ok'));

      const lines = [];
      if (snap.fiveHour) {
        const rst = formatReset(snap.fiveHour.resetsAtMs, false);
        const cd = formatCountdown(snap.fiveHour.resetsAtMs, false);
        lines.push(`5h: ${snap.fiveHour.pct}%${cd ? ` (${cd}` : ''}${rst ? `${cd ? ', ' : ' ('}${rst})` : (cd ? ')' : '')}`);
      }
      if (snap.weekly) {
        const rst = formatReset(snap.weekly.resetsAtMs, true);
        const cd = formatCountdown(snap.weekly.resetsAtMs, false);
        lines.push(`7d: ${snap.weekly.pct}%${cd ? ` (${cd}` : ''}${rst ? `${cd ? ', ' : ' ('}${rst})` : (cd ? ')' : '')}`);
      }
      lines.push(`${formatAge(snap.fetchedAt)} · click refresh · right-click /usage`);
      title = lines.join('\n');
    }

    bar.setPill(META.PILL_ID, {
      label,
      state: pillState,
      title,
      onClick: onPillClick,
      onLongPress: openUsagePage,
    });
    renderSplitUsageDom(snap);
  }

  async function refreshUsage({ force = false, reason = 'auto' } = {}) {
    if (state.fetching || !isChatRoute()) return;
    const now = Date.now();
    if (!force && now < state.unavailableUntil) {
      log.debug('fetch-skipped-backoff', { reason });
      return;
    }

    const cached = readCache();
    if (cached && (cached.fiveHour || cached.weekly)) {
      state.snapshot = cached;
      const ageMs = now - cached.fetchedAt;
      const staleByAge = ageMs >= TIMING.CACHE_TTL_MS;
      const resetDue = isResetDue(cached, now);
      const staleByReset = resetDue && now - state.lastResetRefetchAt >= TIMING.RESET_REFETCH_COOLDOWN_MS;
      if (!force && !staleByAge && !staleByReset) {
        log.debug('cache-hit', { reason, ageSec: Math.round(ageMs / 1000), resetDue });
        renderPill();
        return;
      }
      if (resetDue) state.lastResetRefetchAt = now;
    }

    const url = getUsageUrl();
    const t0 = performance.now();
    state.fetching = true;
    log.info('fetch-start', { reason, url, force });
    renderPill();
    try {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const { fiveHour, weekly } = extractPoolsFromHtml(html);
      const ms = Math.round(performance.now() - t0);
      if (!fiveHour && !weekly) {
        state.unavailableUntil = Date.now() + TIMING.FAIL_BACKOFF_MS;
        log.warn('fetch-empty', { reason, ms, url, backoffMin: TIMING.FAIL_BACKOFF_MS / 60000 });
      } else {
        const snap = { fetchedAt: Date.now(), fiveHour, weekly };
        state.snapshot = snap;
        state.unavailableUntil = 0;
        writeCache(snap);
        log.info('fetch-ok', {
          reason,
          ms,
          h5: fiveHour ? `${fiveHour.pct}%` : null,
          d7: weekly ? `${weekly.pct}%` : null,
        });
      }
    } catch (err) {
      state.unavailableUntil = Date.now() + TIMING.FAIL_BACKOFF_MS;
      log.warn('fetch-error', {
        reason,
        ms: Math.round(performance.now() - t0),
        error: String(err?.message || err),
      });
    } finally {
      state.fetching = false;
      renderPill();
    }
  }

  function sync() {
    if (!document.body) return;
    if (!isChatRoute()) {
      state.wasStreaming = false;
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }

    const streaming = isStreamingNow();
    if (state.wasStreaming && !streaming) {
      const age = state.snapshot ? Date.now() - state.snapshot.fetchedAt : Infinity;
      if (age >= TIMING.RESPONSE_COOLDOWN_MS) {
        refreshUsage({ force: true, reason: 'stream-end' });
      }
    }
    state.wasStreaming = streaming;

    if (!state.snapshot) {
      const cached = readCache();
      if (cached && (cached.fiveHour || cached.weekly)) state.snapshot = cached;
    }
    if (isResetDue(state.snapshot) && Date.now() - state.lastResetRefetchAt >= TIMING.RESET_REFETCH_COOLDOWN_MS) {
      refreshUsage({ force: false, reason: 'reset-due' });
    }
    renderPill();
  }

  function boot() {
    const cached = readCache();
    log.info('boot', {
      v: META.VERSION,
      path: location.pathname,
      acct: getAccountPrefix() || 'u0',
      cached: Boolean(cached && (cached.fiveHour || cached.weekly)),
    });
    if (cached && (cached.fiveHour || cached.weekly)) {
      state.snapshot = cached;
      renderPill();
    }

    let timer = null;
    const scheduleSync = () => {
      clearTimeout(timer);
      timer = setTimeout(sync, TIMING.OBSERVER_DEBOUNCE_MS);
    };

    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('storage', (ev) => {
      if (ev.key !== getCacheKey()) return;
      const next = readCache();
      if (next && (next.fiveHour || next.weekly)) {
        state.snapshot = next;
        log.debug('storage-sync', { h5: next.fiveHour?.pct, d7: next.weekly?.pct });
        renderPill();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !isChatRoute()) return;
      const age = state.snapshot ? Date.now() - state.snapshot.fetchedAt : Infinity;
      if (age >= TIMING.CACHE_TTL_MS || isResetDue(state.snapshot)) {
        refreshUsage({ force: false, reason: 'visibility' });
      }
    });

    setTimeout(() => {
      if (isChatRoute()) refreshUsage({ force: false, reason: 'boot' });
    }, TIMING.BOOT_DELAY_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window[META.SCRIPT_KEY] = Object.freeze({
    version: META.VERSION,
    state,
    refresh: () => refreshUsage({ force: true, reason: 'api' }),
    sync,
  });
})();
