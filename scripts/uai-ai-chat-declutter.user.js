// ==UserScript==
// @name         UAI AI Chat Declutter
// @namespace    MindTheGapLab.webfiles
// @version      0.1.6
// @description  Declutters AI chat interfaces: hides Google Search AI Mode's RHS rail by default (expanding reading lane & composer dock), hides Gemini zero-state hero greeting & suggestions, and enforces collapse-by-default for collapsible elements (starting with Gemini inline Canvas previews).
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
    VERSION: '0.1.6',
    SCRIPT_KEY: '__wfSearchAiRhsToggle',
    STATUS_BAR_KEY: '__wfStatusBar',
    HOST_ID: 'wf-status-bar-host',
    STYLE_ID: 'wf-search-ai-rhs-style',
    PILL_ID: 'rhs-toggle',
    STORAGE_KEY: 'wf:search-ai:hide-rhs',
    HTML_ATTR: 'data-wf-hide-rhs',
    HAS_RHS_ATTR: 'data-wf-has-rhs',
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

  const TIMING = Object.freeze({
    OBSERVER_DEBOUNCE_MS: 250,
    LONG_PRESS_MS: 600,
  });

  // =========================================================================
  // Branch A: Gemini — Collapse-by-Default Doctrine & Zero-State Declutter
  // Rule: Anything collapsible starts collapsed by default; manual re-opens
  // are respected via per-host WeakSet tracking + trusted click detection.
  // =========================================================================
  if (IS_GEMINI) {
    const GEMINI_ROUTE_RE = /^(?:\/u\/\d+)?(?:\/(?:app|notebook|students|scheduled)(?:\/.*)?|\/)?$/;
    const GEMINI_ZERO_STATE_STYLE_ID = 'wf-gemini-zero-state-declutter';
    const GEMINI_ZERO_STATE_CSS = /* css */ `
      div.top-section-container.visible-primary-message.lm-centered,
      div.modular-zero-state-container:nth-of-type(2):not(:has(input-area-v2, rich-textarea, [contenteditable="true"])) {
        display: none !important;
      }
    `;

    function injectGeminiZeroStateStyle() {
      if (document.getElementById(GEMINI_ZERO_STATE_STYLE_ID)) return;
      const parent = document.head || document.documentElement;
      if (!parent) return;
      const style = document.createElement('style');
      style.id = GEMINI_ZERO_STATE_STYLE_ID;
      style.textContent = GEMINI_ZERO_STATE_CSS;
      parent.appendChild(style);
    }

    // Apply zero-state declutter CSS at document-start to prevent first-paint flicker.
    injectGeminiZeroStateStyle();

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
    const state = {
      site: 'gemini',
      collapsedCount: 0,
    };

    function isEditable(el) {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'TEXTAREA' || tag === 'INPUT' || el.isContentEditable;
    }

    function collapseExpandedElements() {
      if (!document.body || !GEMINI_ROUTE_RE.test(location.pathname)) return;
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
          if (prevFocus && prevFocus.isConnected && document.activeElement !== prevFocus) {
            try { prevFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
          }
        }
      }
    }

    function bootGemini() {
      injectGeminiZeroStateStyle();

      // Never re-collapse a host the user explicitly clicked (e.g., clicking "Open").
      document.addEventListener('click', (ev) => {
        if (!ev.isTrusted || !(ev.target instanceof Element)) return;
        for (const rule of GEMINI_COLLAPSE_RULES) {
          const host = ev.target.closest(rule.hostSelector);
          if (host) handledHosts.add(host);
        }
      }, { capture: true, passive: true });

      let timer = null;
      const scheduleSync = () => {
        clearTimeout(timer);
        timer = setTimeout(collapseExpandedElements, TIMING.OBSERVER_DEBOUNCE_MS);
      };

      const observer = new MutationObserver(scheduleSync);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-busy'],
      });
      window.addEventListener('popstate', scheduleSync);
      collapseExpandedElements();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootGemini, { once: true });
    } else {
      bootGemini();
    }

    window[META.SCRIPT_KEY] = Object.freeze({
      version: META.VERSION,
      state,
      sync: collapseExpandedElements,
    });
    return;
  }

  // =========================================================================
  // Branch B: Google Search AI Mode — RHS Rail Toggle & Full-Width Lane
  // =========================================================================
  const SEL = Object.freeze({
    rhsCol: '[data-container-id="rhs-col"]',
    untaggedRhsCol: '[data-container-id="rhs-col"]:not([data-wf-rhs-tagged])',
    sendBtn: 'button[data-xid="input-plate-send-button"]',
  });

  const LAYOUT = Object.freeze({
    HOST_Z_INDEX: 100,
    EMBEDDED_Z_INDEX: 1,
    BAR_HEIGHT_PX: 32,
    FALLBACK_BOTTOM_PX: 6,
    MAX_ANCESTOR_STEPS: 10,
    DOCK_ANCESTOR_STEPS: 6,
    MIN_DOCK_GRID_COLS: 5,
    MIN_CONTENT_WIDTH_PX: 200,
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
    HIDDEN_LABEL: 'Declutter',
    HIDDEN_TITLE: 'Declutter active (RHS sources rail hidden) — click to show raw page',
    SHOWN_LABEL: 'Declutter',
    SHOWN_TITLE: 'Declutter off (RHS sources rail visible) — click to hide',
  });

  // Pure attribute selectors (zero :has() overhead during streaming mutations).
  const PAGE_CSS = /* css */ `
    html[${META.HTML_ATTR}="1"] [data-container-id="rhs-col"],
    html[${META.HTML_ATTR}="1"] [data-wf-rhs-wrap="1"] {
      display: none !important;
    }
    html[${META.HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-wide="1"] {
      width: 100% !important;
      max-width: 100% !important;
      flex: 1 1 0% !important;
      min-width: 0 !important;
    }
    html[${META.HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-wide="1"] > div {
      max-width: 100% !important;
    }
    html[${META.HTML_ATTR}="1"][${META.HAS_RHS_ATTR}="1"] [data-wf-rhs-dock="1"] {
      grid-column: 2 / -2 !important;
      width: 100% !important;
      max-width: 100% !important;
      margin-right: 0 !important;
    }
  `;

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
  const PILL_NOWRAP_PATCH_CSS = '.bar{flex-wrap:nowrap;}.pill{white-space:nowrap;flex-shrink:0;}';

  const PILL_MOBILE_PATCH_ID = 'wf-pill-mobile-patch';
  const PILL_MOBILE_PATCH_CSS = [
    '@media (max-width: 600px), (pointer: coarse) {',
    '.bar{gap:5px;max-width:100%;overflow-x:auto;justify-content:flex-start;pointer-events:auto;touch-action:pan-x;scrollbar-width:none;box-sizing:border-box;}',
    '.bar::-webkit-scrollbar{display:none;}',
    '.pill{font-size:11px;padding:4px 8px;gap:5px;}',
    '}',
  ].join('');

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

  function isContentSibling(el) {
    if (!(el instanceof HTMLElement) || el.tagName !== 'DIV') return false;
    if (getComputedStyle(el).display === 'none') return false;
    const r = el.getBoundingClientRect();
    if (r.width >= LAYOUT.MIN_CONTENT_WIDTH_PX) return true;
    return el.childElementCount > 0 && (el.textContent || '').trim().length > 0;
  }

  function getStatusBarMount() {
    const plate = findSearchAiPlate();
    if (isLayoutBox(plate)) {
      return { parent: plate, mode: MOUNT_MODE.BELOW_OVERLAY };
    }
    return null;
  }

  function injectStyleOnce() {
    if (document.getElementById(META.STYLE_ID)) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    const style = document.createElement('style');
    style.id = META.STYLE_ID;
    style.textContent = PAGE_CSS;
    parent.appendChild(style);
  }

  function injectShadowStyleOnce(shadow, id, cssText) {
    if (!shadow || shadow.getElementById(id)) return;
    const patch = document.createElement('style');
    patch.id = id;
    patch.textContent = cssText;
    shadow.appendChild(patch);
  }

  function ensureStatusBarPatches() {
    const shadow = document.getElementById(META.HOST_ID)?.shadowRoot;
    if (!shadow) return;
    injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);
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
    injectShadowStyleOnce(shadow, PILL_NOWRAP_PATCH_ID, PILL_NOWRAP_PATCH_CSS);
    injectShadowStyleOnce(shadow, PILL_MOBILE_PATCH_ID, PILL_MOBILE_PATCH_CSS);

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

  const state = {
    site: 'search-ai-mode',
    hidden: readBool(META.STORAGE_KEY, true),
  };

  function isAiModeActive() {
    return isSearchAiUrl() || Boolean(findSearchAiPlate());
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

  function applyRootFlags(hasRhs) {
    const active = isAiModeActive();
    setRootAttr(META.HTML_ATTR, active && state.hidden);
    setRootAttr(META.HAS_RHS_ATTR, active && Boolean(hasRhs));
  }

  function tagRhsLayouts() {
    const nodes = document.querySelectorAll(SEL.untaggedRhsCol);
    if (!nodes.length) return;

    const toMarkDone = [];
    const toWrap = [];
    const toWide = [];

    // Read pass: identify each rhs-col's flex wrapper and active content lanes.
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

    // Write pass: apply attributes in one batch to avoid layout thrashing.
    for (const rhs of toMarkDone) {
      rhs.dataset[META.TAG_DONE] = '1';
    }
    for (const el of toWrap) {
      el.dataset[META.TAG_WRAP] = '1';
    }
    for (const el of toWide) {
      el.dataset[META.TAG_WIDE] = '1';
    }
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

  function onPillToggle() {
    state.hidden = !state.hidden;
    writeBool(META.STORAGE_KEY, state.hidden);
    const hasRhs = Boolean(document.querySelector(SEL.rhsCol));
    applyRootFlags(hasRhs);
    renderPill(hasRhs);
  }

  function renderPill(hasRhs) {
    if (!document.body) return;
    if (!isAiModeActive() || !hasRhs) {
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }

    const bar = getOrCreateStatusBar(getStatusBarMount);
    bar.setPill(META.PILL_ID, {
      label: state.hidden ? COPY.HIDDEN_LABEL : COPY.SHOWN_LABEL,
      state: state.hidden ? 'ok' : 'off',
      title: state.hidden ? COPY.HIDDEN_TITLE : COPY.SHOWN_TITLE,
      onClick: onPillToggle,
    });
  }

  function sync() {
    const active = isAiModeActive();
    if (!active) {
      applyRootFlags(false);
      window[META.STATUS_BAR_KEY]?.removePill(META.PILL_ID);
      return;
    }
    const hasRhs = Boolean(document.querySelector(SEL.rhsCol));
    injectStyleOnce();
    applyRootFlags(hasRhs);
    if (hasRhs) {
      tagRhsLayouts();
      tagComposerDock();
    }
    renderPill(hasRhs);
  }

  // Apply root flag + pre-paint stylesheet at document-start when URL is already AI Mode.
  if (isSearchAiUrl()) {
    injectStyleOnce();
    setRootAttr(META.HTML_ATTR, state.hidden);
  }

  function boot() {
    let timer = null;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(sync, TIMING.OBSERVER_DEBOUNCE_MS);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', sync);
    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window[META.SCRIPT_KEY] = Object.freeze({ version: META.VERSION, state, sync });
})();
