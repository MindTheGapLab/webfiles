# webfiles

Userstyles, userscripts, and static filter lists for mobile Safari (wBlock) and desktop browsers (Violentmonkey / Stylus).

## Artifacts

| File | Version | Type | Status | Raw Install URL |
| :--- | :--- | :--- | :--- | :--- |
| [`scripts/uai-ai-chat-enter-guard.user.js`](./scripts/uai-ai-chat-enter-guard.user.js) | `0.3.1` | UserScript | Verified | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js` |
| [`scripts/uai-ai-chat-declutter.user.js`](./scripts/uai-ai-chat-declutter.user.js) | `0.1.6` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js` |
| [`scripts/uai-ai-chat-navigator.user.js`](./scripts/uai-ai-chat-navigator.user.js) | `0.1.6` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js` |
| [`scripts/uai-ai-chat-usage.user.js`](./scripts/uai-ai-chat-usage.user.js) | `0.1.3` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-usage.user.js` |
| [`scripts/uai-raw-file-saver.user.js`](./scripts/uai-raw-file-saver.user.js) | `0.1.1` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js` |
| [`scripts/uai-search-ai-studio-ux.user.js`](./scripts/uai-search-ai-studio-ux.user.js) | `0.1.2` | UserScript | Legacy (superseded) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-search-ai-studio-ux.user.js` |
| [`styles/uai-search-ai-lite.user.css`](./styles/uai-search-ai-lite.user.css) | `0.1.3` | UserStyle | Broken (needs fix) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/styles/uai-search-ai-lite.user.css` |
| `filters/.gitkeep` | — | Filter Dir | Placeholder | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/filters/.gitkeep` |

## Install & Updates

- Install directly from any raw URL above using **Violentmonkey** (desktop Chromium/Firefox), **wBlock** (Safari / macOS / iOS), or **Stylus** (for `.user.css`).
- Every script uses `@grant none` and Trusted-Types-safe DOM construction (`createElement` / `textContent` only) so it runs cleanly on Google properties.
- **Upgrade note (`uai-*` rename):** Commits `24b2b79` and `06fec2a` renamed all artifacts under the `uai-` prefix (`uai-ai-chat-declutter.user.js` replaced `uai-search-ai-rhs-toggle.user.js`). Older installs pointing at unprefixed `@updateURL` paths will stop receiving updates and need a one-time reinstall from the table above.
- **Shared status bar:** The `uai-ai-chat-*` scripts coordinate side-by-side pills inside a single Shadow DOM bar (`#wf-status-bar-host` via `window.__wfStatusBar`), regardless of load order. On narrow/touch viewports (`<= 600px` or coarse pointer), companion scripts patch the bar to compact horizontal pan (`overflow-x: auto; touch-action: pan-x`). Each script also works standalone if installed alone.

## UAI AI Chat Enter Key Guard (`scripts/uai-ai-chat-enter-guard.user.js`)

- **What & Why:** Enter key guard that prevents accidental message submission across desktop browsers by standardizing chat shortcuts: `Enter` and `Shift+Enter` insert newlines, `Cmd+Enter` (macOS) / `Ctrl+Enter` (non-macOS) sends, and stray modified Enter chords (`Option+Enter`, opposite `Ctrl`/`Cmd+Enter`, etc.) are blocked fail-closed. Aligned with native `Cmd+Enter` settings in Antigravity and AI Studio. Includes an interactive Shadow DOM status pill (`enter:newline` / `enter:native`) to pause or resume per origin.
- **Where:**
  - **Gemini (`gemini.google.com`):** Strictly scoped to allowlisted composer routes (`/`, `/app/*`, `/notebook/*`, `/students/*`, `/scheduled/*`, `/personalization-settings/*`, with optional `/u/<n>` account prefix).
  - **Google Search AI Mode (`google.com/search`, `google.com/aimode`):** Activates when `udm=50`, `atvm=1`, `/aimode*`, or the AI Mode input plate (`button[data-xid="input-plate-send-button"]`) is present.
  - **Gemini Notebook (`notebook.google.com/notebook/*`):** Guards the center chat omnibar (`textarea.query-box-input`) while leaving the Sources sidebar search box untouched, mounting the status pill over `omnibar .disclaimer`.
- **How:** Single-file, zero-dependency userscript structured in 5 pillars (constants/styles, input classifier & DOM utilities, shared Shadow DOM status bar, site adapters, and guard/watchdog controller). Uses Trusted-Types-safe DOM construction (`createElement` / `textContent` only).
- **Opt-in Debug HUD (CSP-safe):** Inert by default. Right-click or long-press (~600ms) the status pill to toggle a collapsible top-viewport Shadow DOM inspector showing environment/viewport metrics, route/composer/send-button state, a 6-level ancestor & sibling scrim chain, DOM input/button probes, and a rolling event log (keystrokes, focus, mount changes, anchor resizes), with **Sync**, **3s** delayed frozen capture, one-tap **Copy** (JSON), and **Off**.

## UAI AI Chat Declutter (`scripts/uai-ai-chat-declutter.user.js`)

- **Core Doctrine:** *What is collapsible starts collapsed by default.* Everything added to this script follows that rule non-destructively while respecting manual user re-opens.
- **Gemini (`gemini.google.com`):**
  - Injects document-start zero-state declutter CSS hiding the hero greeting (`div.top-section-container.visible-primary-message.lm-centered`) and accidental-tap suggested actions (`div.modular-zero-state-container:nth-of-type(2)` guarded with `:not(:has(input-area-v2, rich-textarea, [contenteditable="true"]))`).
  - Auto-collapses expanded inline Canvas previews (`immersive-entry-chip > inline-preview`) down to their compact `gem-processing-card` (`Open` button) by invoking Angular's native Close button once per host (tracked via `WeakSet` + trusted-click capture so manually opened cards stay open, skipping actively streaming `[aria-busy="true"]` editors, and preserving composer focus).
- **Google Search AI Mode (`google.com/search`, `/aimode`):** Hides the `320px` right-hand sources rail (`[data-container-id="rhs-col"]`) by default using `display: none` (preserving the DOM intact for Wiz controllers and exporters) and lifts both the `calc(100% - 320px)` and inner `708px` width caps across the reading lane and active composer dock so responses, tables, and the composer reclaim the full column width (`924px`). Uses pure attribute selectors (zero `:has()` overhead), persists state in `localStorage` (`wf:search-ai:hide-rhs`, default hidden), and registers a conditional `Declutter` toggle pill (green dot = active, gray dot = off) alongside `enter:newline` in `#wf-status-bar-host` whenever an RHS rail is present.

## UAI AI Chat Navigator (Minimap) (`scripts/uai-ai-chat-navigator.user.js`)

- **What & Why:** Brings Google AI Studio's proportional right-edge minimap scrollbar to **Gemini** (`gemini.google.com`) and **Google Search AI Mode** (`google.com/search`, `/aimode`) without mutating host Angular or Wiz DOM trees.
- **How:** Renders a read-only, Trusted-Types-safe fixed Shadow DOM rail (`#wf-chat-nav-host`, `36px` wide on desktop / `24px` compact at `right: 2px` on `<= 600px` mobile viewports with dynamic bottom clearance above the composer, `z-index: 2000`) inset clear of always-on desktop scrollbars (`Math.max(18, scrollbarWidth + 14)`). Includes top/bottom jump chevrons, a live `N/M` turn counter badge at the bottom of the rail, a draggable viewport scroll handle, wider `36×22px` hit targets with `8×12px` proportional turn capsules (`user-query` inside `infinite-scroller[data-test-id="chat-history-container"]` on Gemini; `div[data-scope-id="turn"]` on Search AI Mode), and an opaque `#141417` hover card (`360px`, up to 5 lines / `240` chars) showing `#N/M`, each turn's prompt preview, and clickable `h2`/`h3` section headings.
- **Status Pills & One-Shot History Hydration (Gemini):** When 2+ turns are present, registers a `Navigator` toggle pill (status dot indicates on/off) plus a Gemini-only one-shot history trigger (`Load full chat` -> `Loading…` -> `Full chat`, resetting per route). Because hydration is manual rather than auto-triggered on page load, Gemini settles naturally at the bottom without startup scroll races; clicking `Load full chat` steps to the top once to pull older turns and restores your prior reading position (or bottom if you were at the bottom). Once settled (`Full chat`), regular left-click is inert (`cursor: default`) while Shift+click or right-click/long-press force-rechecks; while Gemini is actively streaming, the trigger is disabled (`aria-disabled="true"`) so hydration never fights an active stream.

## UAI AI Chat Usage Limits (`scripts/uai-ai-chat-usage.user.js`)

- **What & Why:** Adds a compact split `5h | 7d` quota pill with relative reset countdowns to `#wf-status-bar-host` on Gemini chat routes so you can watch both the 5-hour and weekly usage windows without leaving the conversation.
- **How:** Performs a lightweight same-origin `fetch('/usage')` (account-prefix aware for `/u/<n>/usage`), extracts `GXU_FIVE_HOURLY` and `GXU_WEEKLY` pools directly from the embedded initial payload (zero Relay persisted-query hash fragility), and shares a 5-minute `localStorage` cache across tabs (`storage` event sync). Each half renders an independent translucent progress fill, text tint, and `2px` bottom traffic-light bar (`<60%` green, `60–79%` amber, `80–94%` orange, `>=95%` red) over a neutral outer pill shell so one exhausted pool never tints the other. Refreshes automatically when a cached pool's `resetsAtMs` passes (30s cooldown, labeling overdue windows `due`), after streamed replies finish (90s cooldown), or on pill click; Shift+click or right-click/long-press opens `/usage` in a new tab.

## Other Artifacts

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Adds a floating `⬇ Save <filename>` download button whenever Safari renders raw `text/plain` files (`.js`, `.css`, `.json`, `.txt`, `.md`) inline.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Early prototype for auto-collapsing finished turns and adding codeblock fold bars. Superseded by `uai-ai-chat-navigator.user.js` and `uai-ai-chat-declutter.user.js`; kept temporarily pending cleanup.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Intended to deliver remote `IosevkaWeb` WOFF2 fonts, codeblock wrapping, and scoped `content-visibility: auto`. Currently broken due to a malformed `domain("://google.com")` rule and truncated `"https://jsdelivr.net"` font URLs; do not install until fixed.

## Contributing & Architecture

See [`AGENTS.md`](./AGENTS.md) for SemVer/commit conventions, Safari/WebKit composer safety rules, shared `#wf-status-bar-host` contracts, and active backlog details.
