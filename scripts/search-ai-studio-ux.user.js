// ==UserScript==
// @name         Search AI -> Studio UX (Collapse + Minimap)
// @namespace    MindTheGapLab.webfiles
// @version      0.1.1
// @description  Auto-collapses finished turns (1..N-1), adds codeblock chevrons, and renders an AI Studio turn minimap
// @match        https://www.google.com/*
// @match        https://gemini.google.com/*
// @grant        none
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/search-ai-studio-ux.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/search-ai-studio-ux.user.js
// ==/UserScript==

(function () {
  let lastTurnCount = 0;
  let lastUrl = location.href;
  let timer = null;

  const BAR_CSS =
    'cursor:pointer;user-select:none;padding:5px 10px;margin:5px 0;' +
    'font:12px "IosevkaWeb",monospace;color:#9aa0a6;background:#1e1f22;' +
    'border:1px solid #3c4043;border-radius:6px;white-space:nowrap;' +
    'overflow:hidden;text-overflow:ellipsis;';

  function makeToggle(el, getLabel, startExpanded) {
    const bar = document.createElement('div');
    bar.className = 'wb-fold-bar';
    bar.style.cssText = BAR_CSS;
    el.parentNode.insertBefore(bar, el);

    const set = (open) => {
      el.style.display = open ? '' : 'none';
      bar.textContent = (open ? '▼ ' : '▶ ') + getLabel();
    };
    bar.onclick = (e) => {
      e.stopPropagation();
      el.dataset.wbManual = '1';
      set(el.style.display === 'none');
    };
    set(startExpanded);
    bar._setOpen = set;
    return bar;
  }

  function getTurns() {
    const gemini = Array.from(
      document.querySelectorAll('div.conversation-container, model-response')
    );
    if (gemini.length) return gemini;

    const main = document.querySelector('[data-subtree="aimc"], main, #rcnt');
    if (!main) return [];
    return Array.from(main.querySelectorAll('[data-tr-id], [data-hveid]')).filter(
      (el) =>
        el.offsetHeight > 120 &&
        el.querySelector('p, ul, pre, table') &&
        !el.querySelector('[data-tr-id]')
    );
  }

  function decorateCodeBlocks(root) {
    root.querySelectorAll('pre').forEach((pre) => {
      if (pre.dataset.wbCode) return;
      const lines = pre.textContent.split('\n').length;
      if (lines < 5) return;
      pre.dataset.wbCode = '1';
      makeToggle(pre, () => 'Code (' + lines + ' lines)', true);
    });
  }

  function renderMinimap(turns) {
    let rail = document.getElementById('wb-minimap');
    if (!rail) {
      rail = document.createElement('div');
      rail.id = 'wb-minimap';
      rail.style.cssText =
        'position:fixed;right:3px;top:18%;bottom:18%;width:9px;z-index:9999;' +
        'display:flex;flex-direction:column;justify-content:center;gap:4px;';
      document.body.appendChild(rail);
    }
    rail.innerHTML = '';
    turns.forEach((turn, i) => {
      const tick = document.createElement('div');
      const isLast = i === turns.length - 1;
      tick.style.cssText =
        'height:10px;width:7px;border-radius:3px;cursor:pointer;opacity:0.85;' +
        'background:' + (isLast ? '#8ab4f8' : '#5f6368') + ';';
      tick.onclick = () => {
        const bar = turn.previousElementSibling;
        if (bar && bar._setOpen) bar._setOpen(true);
        turn.scrollIntoView({ block: 'start' });
      };
      rail.appendChild(tick);
    });
  }

  function syncUI() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      lastTurnCount = 0;
    }

    decorateCodeBlocks(document);

    const turns = getTurns();
    if (turns.length < 2 || turns.length === lastTurnCount) return;
    lastTurnCount = turns.length;

    turns.forEach((turn, i) => {
      const isLast = i === turns.length - 1;
      let bar = turn.previousElementSibling;
      if (!bar || !bar.classList.contains('wb-fold-bar')) {
        const snippet = (turn.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 48);
        bar = makeToggle(turn, () => '#' + (i + 1) + ' · ' + snippet, isLast);
      } else if (!turn.dataset.wbManual) {
        bar._setOpen(isLast);
      }
    });

    renderMinimap(turns);
  }

  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(syncUI, 900);
  }).observe(document.body, { childList: true, subtree: true });
})();
