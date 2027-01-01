# webfiles

Userstyles, userscripts, and static filter lists for mobile Safari (wBlock) and desktop browsers (Violentmonkey / Stylus).

## Artifacts

| File | Version | Type | Status | Raw Install URL |
| :--- | :--- | :--- | :--- | :--- |
| [`scripts/uai-ai-chat-enter-guard.user.js`](./scripts/uai-ai-chat-enter-guard.user.js) | `0.3.2` | UserScript | Verified | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js` |
| [`scripts/uai-ai-chat-declutter.user.js`](./scripts/uai-ai-chat-declutter.user.js) | `0.1.7` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js` |
| [`scripts/uai-ai-chat-navigator.user.js`](./scripts/uai-ai-chat-navigator.user.js) | `0.1.7` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js` |
| [`scripts/uai-ai-chat-usage.user.js`](./scripts/uai-ai-chat-usage.user.js) | `0.1.4` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-usage.user.js` |
| [`scripts/uai-raw-file-saver.user.js`](./scripts/uai-raw-file-saver.user.js) | `0.1.1` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js` |
| [`scripts/uai-search-ai-studio-ux.user.js`](./scripts/uai-search-ai-studio-ux.user.js) | `0.1.2` | UserScript | Legacy (superseded) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-search-ai-studio-ux.user.js` |
| [`styles/uai-search-ai-lite.user.css`](./styles/uai-search-ai-lite.user.css) | `0.1.3` | UserStyle | Broken (needs fix) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/styles/uai-search-ai-lite.user.css` |
| `filters/.gitkeep` | — | Filter Dir | Placeholder | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/filters/.gitkeep` |

## Install & Updates

- Install directly from any raw URL above using **Violentmonkey** (desktop Chromium/Firefox), **wBlock** (Safari / macOS / iOS), or **Stylus** (for `.user.css`).
- Every script uses `@grant none` and Trusted-Types-safe DOM construction (`createElement` / `textContent` only) so it runs cleanly on Google properties.
- **Upgrade note (`uai-*` rename):** Commits `24b2b79` and `06fec2a` renamed all artifacts under the `uai-` prefix (`uai-ai-chat-declutter.user.js` replaced `uai-search-ai-rhs-toggle.user.js`). Older installs pointing at unprefixed `@updateURL` paths will stop receiving updates and need a one-time reinstall from the table above.
- **Shared status bar & telemetry bus:** The `uai-ai-chat-*` scripts coordinate side-by-side pills inside a single Shadow DOM bar (`#wf-status-bar-host` via `window.__wfStatusBar`) and emit structured lifecycle logs to a shared 200-entry ring buffer (`window.__wfLog`, persisted verbosity under `wf:log:level` across `silent`/`warn`/`info`/`debug`, with `.tail()`, `.dump()`, `.copy()`, `.setLevel()`). On narrow viewports (`<= 600px` or coarse pointer) and narrow side panels (`@container (max-width: 460px)`), pills switch automatically to compact horizontal pan (`overflow-x: auto; touch-action: pan-x`). Each script also works standalone if installed alone.

## UAI AI Chat Enter Key Guard (`scripts/uai-ai-chat-enter-guard.user.js`)

- **What & Why:** Enter key guard that prevents accidental message submission across desktop browsers by standardizing chat shortcuts: `Enter` and `Shift+Enter` insert newlines, `Cmd+Enter` (macOS) / `Ctrl+Enter` (non-macOS) sends, and stray modified Enter chords (`Option+Enter`, opposite `Ctrl`/`Cmd+Enter`, etc.) are blocked fail-closed. Aligned with native `Cmd+Enter` settings in Antigravity and AI Studio. Includes an interactive Shadow DOM status pill (`enter:newline` / `enter:native`) to pause or resume per origin.
- **Where:**
  - **Gemini (`gemini.google.com`):** Strictly scoped to allowlisted composer routes (`/`, `/app/*`, `/notebook/*`, `/students/*`, `/scheduled/*`, `/personalization-settings/*`, with optional `/u/<n>` account prefix).
  - **Google Search AI Mode (`google.com/search`, `google.com/aimode`):** Activates when `udm=50`, `atvm=1`, `/aimode*`, or the AI Mode input plate (`button[data-xid="input-plate-send-button"]`) is present.
  - **Gemini Notebook (`notebook.google.com/notebook/*`):** Guards the center chat omnibar (`textarea.query-box-input`) while leaving the Sources sidebar search box untouched, mounting the status pill over `omnibar .disclaimer`.
  - **Workspace Gemini (`drive.google.com` & `mail.google.com`):** Activates strictly when the shared Workspace Gemini Wiz footer (`div[jsname="ZeIRi"][contenteditable="true"]` + `button[jsname="LgbsSe"]` / `gw_gemini_responses` disclaimer) is mounted (Drive AI chat & Gmail side panel), keeping normal Drive/Gmail views untouched and `@`-mention combobox popups native (`aria-expanded="true"`).
- **How:** Single-file, zero-dependency userscript structured in 5 pillars (constants/styles, input classifier & DOM utilities, shared Shadow DOM status bar, site adapters, and guard/watchdog controller). Uses Trusted-Types-safe DOM construction (`createElement` / `textContent` only), auto-clears transient `NO_SEND` / container warnings once the composer settles, and logs lifecycle/warn events to `window.__wfLog`.
- **Opt-in Debug HUD (CSP-safe):** Inert by default. Right-click or long-press (~600ms) the status pill to toggle a collapsible top-viewport Shadow DOM inspector showing environment/viewport metrics, route/composer/send-button state, a 6-level ancestor & sibling scrim chain, DOM input/button probes, and a rolling event log (keystrokes, focus, mount changes, anchor resizes), with **Sync**, **3s** delayed frozen capture, one-tap **Copy** (JSON), and **Off**.

## UAI AI Chat Declutter (`scripts/uai-ai-chat-declutter.user.js`)

- **Core Doctrine:** *What is collapsible starts collapsed by default.* Everything added to this script follows that rule non-destructively (zero foreign DOM nodes inserted into Angular or Wiz trees) while respecting manual user re-opens.
- **Unified `Declutter` Pill:** Exposed in `#wf-status-bar-host` on both **Gemini** (`wf:gemini:declutter`, default on) and **Google Search AI Mode** (`wf:search-ai:hide-rhs`, default on, shown whenever an RHS rail or completed code block is present).
- **Gemini (`gemini.google.com`):**
  - Injects document-start zero-state declutter CSS (`html[data-wf-declutter="1"]`) hiding the hero greeting (`div.top-section-container.visible-primary-message.lm-centered`) and composer-guarded suggested actions.
  - Auto-collapses expanded inline Canvas previews (`immersive-entry-chip > inline-preview`) down to compact `gem-processing-card` chips via Angular's native Close button once streaming ends (`WeakSet` + trusted-click capture respects manual opens).
  - **Zero-DOM-injection code-block folding:** Automatically folds completed `<code-block>` panels when `Declutter` is on (skipping the active streaming response and honoring manual toggles), rendering a `▸`/`▾` chevron and line count via CSS pseudo-elements on `.code-block-decoration` while keeping native Download/Copy buttons usable.
  - **Table chevrons:** Adds a non-destructive top-left `▾`/`▸` expand/collapse toggle and `(R×C)` badge to every Markdown table header (`model-response table`, default expanded, clear of the right-edge Navigator rail).
- **Google Search AI Mode (`google.com/search`, `/aimode`):**
  - Hides `[data-container-id="rhs-col"]` by default via `display: none` (preserving DOM nodes for Wiz controllers and exporters) and widens the center reading lane and active 5-track composer dock (`924px`).
  - **Zero-DOM-injection code-block & table folding:** Automatically folds `.aiModeUiCodeBlock__Container[data-complete="true"]` bodies while keeping `.iMHp6c` (`Copy code text to clipboard.`) visible and leaving `<!--TgQPHd|...-->` Wiz markers untouched; adds top-left expand/collapse chevrons to all turn tables.

## UAI AI Chat Navigator (Minimap) (`scripts/uai-ai-chat-navigator.user.js`)

- **What & Why:** Brings Google AI Studio's proportional right-edge minimap scrollbar to **Gemini** (`gemini.google.com`) and **Google Search AI Mode** (`google.com/search`, `/aimode`) without mutating host Angular or Wiz DOM trees.
- **How:** Renders a read-only, Trusted-Types-safe fixed Shadow DOM rail (`#wf-chat-nav-host`, `36px` wide on desktop / `24px` compact at `right: 2px` on `<= 600px` mobile viewports, `z-index: 2000`) with `pointer-events: none` on the outer rail so wide tables reading through behind the minimap remain unobstructed while chevrons, drag handle, and turn capsules stay clickable. On **Search AI Mode**, dynamically clears the fixed composer plate (`findSearchAiPlate()`) on both desktop and mobile and coordinates a `48px` right gutter (`html[data-wf-nav-rail="1"]`) whenever content lanes would otherwise collide with the rail.
- **Status Pills & One-Shot History Hydration (Gemini):** When 2+ turns are present, registers a `Navigator` toggle pill plus a Gemini-only one-shot history trigger (`Load full chat` -> `Loading…` -> `Full chat`, resetting per route). Once settled (`Full chat`), regular left-click is inert (`cursor: default`) while Shift+click or right-click/long-press force-rechecks; disabled (`aria-disabled="true"`) whenever Gemini is actively streaming.

## UAI AI Chat Usage Limits (`scripts/uai-ai-chat-usage.user.js`)

- **What & Why:** Adds a compact implicit split quota pill (`6% · 3h31m | 18% · 5d7h`) inside `#wf-status-bar-host` on Gemini chat routes so both the 5-hour and weekly usage windows stay visible without crowding out adjacent status pills.
- **How:** Performs a lightweight same-origin `fetch('/usage')` (account-prefix aware for `/u/<n>/usage`), extracts `GXU_FIVE_HOURLY` and `GXU_WEEKLY` pools directly from the embedded initial payload, and shares a 5-minute `localStorage` cache across tabs (`storage` event sync). Drops the static `5h`/`7d` prefixes inside the pill (keeping full `5h:` and `7d:` labels plus absolute timestamps in the hover balloon), renders independent per-pool traffic-light fills and bottom bars (`<60%` green, `60–79%` amber, `80–94%` orange, `>=95%` red) over a neutral outer shell, logs every fetch trigger (`boot`, `stream-end`, `reset-due`, `visibility`, `manual-click`) to `window.__wfLog`, and auto-refetches overdue resets (`due`, 30s cooldown).

## Other Artifacts

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Adds a floating `⬇ Save <filename>` download button whenever Safari renders raw `text/plain` files (`.js`, `.css`, `.json`, `.txt`, `.md`) inline.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Early prototype for auto-collapsing finished turns and adding codeblock fold bars. Superseded by `uai-ai-chat-navigator.user.js` and `uai-ai-chat-declutter.user.js`; kept temporarily pending cleanup.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Intended to deliver remote `IosevkaWeb` WOFF2 fonts, codeblock wrapping, and scoped `content-visibility: auto`. Currently broken due to a malformed `domain("://google.com")` rule and truncated `"https://jsdelivr.net"` font URLs; do not install until fixed.

## Contributing & Architecture

See [`AGENTS.md`](./AGENTS.md) for SemVer/commit conventions, Safari/WebKit composer safety rules, shared `#wf-status-bar-host` / `window.__wfLog` contracts, and active backlog details.
