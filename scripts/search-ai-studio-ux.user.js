// ==UserScript==
// @name         Search AI -> Studio UX (Collapse + Minimap)
// @namespace    MindTheGapLab.webfiles
// @version      0.1.3
// @description  Auto-collapses finished turns (1..N-1), adds codeblock chevrons, and renders an AI Studio turn minimap
// @match        https://www.google.com/search*
// @match        https://gemini.google.com/*
// @grant        none
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/search-ai-studio-ux.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/search-ai-studio-ux.user.js
// ==/UserScript==

(function () {
  let timer = null;
  let busy = false;
  let activeUrl = '';

  function isSupportedRoute() {
    return (location.hostname === 'www.google.com' && location.pathname === '/search') ||
      location.hostname === 'gemini.google.com';
  }

  function cleanup() {
    document.querySelectorAll('.wb-bar').forEach(bar => {
      if (bar._target) {
        bar._target.style.display = bar._originalDisplay;
        delete bar._target.dataset.wbManual;
      }
      bar.remove();
    });
    document.querySelectorAll('[data-wb]').forEach(el => delete el.dataset.wb);
  }

  function addBar(el, label, open) {
    const bar = document.createElement('div');
    bar.className = 'wb-bar';
    bar._target = el;
    bar._originalDisplay = el.style.display;
    el.before(bar);
    bar._set = (state) => {
      el.style.display = state ? bar._originalDisplay : 'none';
      bar.textContent = `${state ? '▼' : '▶'} ${label}`;
    };
    bar.onclick = (e) => {
      e.stopPropagation();
      el.dataset.wbManual = '1';
      bar._set(el.style.display === 'none');
    };
    bar._set(open);
    return bar;
  }

  function findTurns() {
    const gem = [...document.querySelectorAll('model-response')];
    if (gem.length) return gem.map((el, i) => ({ el, title: `Turn ${i + 1}` }));

    const hs = [...document.querySelectorAll('[role="heading"], h2, h3')]
      .filter(h => /^AI Mode reply/i.test(h.textContent.trim()));
    if (hs.length < 2) return [];

    let list = hs[0].parentElement;
    while (list && !list.contains(hs[hs.length - 1])) list = list.parentElement;
    if (!list) return [];

    return [...new Set(hs.map(h => {
      let n = h;
      while (n.parentElement && n.parentElement !== list) n = n.parentElement;
      return n;
    }))].map((el, i) => ({
      el,
      title: hs[i]?.textContent.replace(/^AI Mode reply for\s*/i, '').trim().slice(0, 44) || `Turn ${i + 1}`
    }));
  }

  function sync() {
    busy = true;
    try {
      if (!isSupportedRoute()) {
        cleanup();
        activeUrl = '';
        return;
      }
      if (activeUrl && activeUrl !== location.href) cleanup();
      activeUrl = location.href;

      document.querySelectorAll('pre:not([data-wb])').forEach(pre => {
        pre.dataset.wb = '1';
        const lines = (pre.textContent.slice(0, 2000).match(/\n/g) || []).length + 1;
        if (lines >= 5) addBar(pre, `Code (${lines >= 40 ? '40+' : lines} lines)`, true);
      });

      const turns = findTurns();
      if (turns.length >= 2) {
        turns.forEach(({ el, title }, i) => {
          const isLast = i === turns.length - 1;
          const bar = el.previousElementSibling?.classList.contains('wb-bar')
            ? el.previousElementSibling
            : addBar(el, `#${i + 1} · ${title}`, isLast);
          if (!el.dataset.wbManual) bar._set(isLast);
        });
      }
    } finally {
      setTimeout(() => { busy = false; }, 50);
    }
  }

  new MutationObserver(ms => {
    if (!busy && ms.some(m => m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
      clearTimeout(timer);
      timer = setTimeout(sync, 1000);
    }
  }).observe(document.body, { childList: true, subtree: true });

  function scheduleSync() {
    clearTimeout(timer);
    timer = setTimeout(sync, 0);
  }
  window.addEventListener('popstate', scheduleSync);
  window.addEventListener('hashchange', scheduleSync);
  window.addEventListener('pageshow', scheduleSync);

  let observedUrl = location.href;
  setInterval(() => {
    if (location.href !== observedUrl) {
      observedUrl = location.href;
      scheduleSync();
    }
  }, 1000);

  setTimeout(sync, 700);
})();
