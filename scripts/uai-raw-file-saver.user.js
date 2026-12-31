// ==UserScript==
// @name         UAI Safari Raw Text File Saver
// @namespace    MindTheGapLab.webfiles
// @version      0.1.1
// @description  Adds a 1-tap native Download button whenever Safari renders raw .js/.css/.json/.txt/.md inline
// @match        *://*/*
// @grant        none
// @author       MindTheGapLab
// @homepageURL  https://github.com/MindTheGapLab/webfiles
// @updateURL    https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js
// @downloadURL  https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js
// ==/UserScript==

(function () {
  if (document.contentType !== 'text/plain') return;

  const rawName = decodeURIComponent(location.pathname.split('/').pop() || 'download.txt');
  const btn = document.createElement('button');
  btn.textContent = `⬇ Save ${rawName}`;
  btn.style.cssText =
    'position:fixed;top:12px;right:12px;z-index:2147483647;padding:7px 14px;' +
    'font:600 12px "IosevkaWeb",ui-monospace,monospace;color:#e8eaed;background:#1e1f22;' +
    'border:1px solid #8ab4f8;border-radius:8px;cursor:pointer;opacity:0.92;';

  btn.onclick = () => {
    const source = document.querySelector('pre')?.textContent ?? document.body.textContent ?? '';
    const blob = new Blob([source], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: rawName });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  document.body.appendChild(btn);
})();
