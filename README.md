# webfiles

Userstyles, userscripts, and static filter lists for mobile Safari (wBlock) and desktop browsers (Violentmonkey / Stylus).

## Artifacts

| File | Version | Type | Status | Raw Install URL |
| :--- | :--- | :--- | :--- | :--- |
| [`scripts/uai-ai-chat-enter-guard.user.js`](./scripts/uai-ai-chat-enter-guard.user.js) | `0.3.1` | UserScript | Verified | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js` |
| [`scripts/uai-ai-chat-declutter.user.js`](./scripts/uai-ai-chat-declutter.user.js) | `0.1.2` | UserScript | Verified | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js` |
| [`scripts/uai-ai-chat-navigator.user.js`](./scripts/uai-ai-chat-navigator.user.js) | `0.1.3` | UserScript | Active (`0.1.4` queued) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js` |
| [`scripts/uai-raw-file-saver.user.js`](./scripts/uai-raw-file-saver.user.js) | `0.1.1` | UserScript | Active | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js` |
| [`scripts/uai-search-ai-studio-ux.user.js`](./scripts/uai-search-ai-studio-ux.user.js) | `0.1.2` | UserScript | Legacy (superseded) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-search-ai-studio-ux.user.js` |
| [`styles/uai-search-ai-lite.user.css`](./styles/uai-search-ai-lite.user.css) | `0.1.3` | UserStyle | Broken (needs fix) | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/styles/uai-search-ai-lite.user.css` |
| `filters/.gitkeep` | — | Filter Dir | Placeholder | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/filters/.gitkeep` |

## Install & Updates

- Install directly from any raw URL above using **Violentmonkey** (desktop Chromium/Firefox), **wBlock** (Safari / macOS / iOS), or **Stylus** (for `.user.css`).
- Every script uses `@grant none` and Trusted-Types-safe DOM construction (`createElement` / `textContent` only) so it runs cleanly on Google properties.
- **Upgrade note (`uai-*` rename):** Commits `24b2b79` and `06fec2a` renamed all artifacts under the `uai-` prefix (`uai-ai-chat-declutter.user.js` replaced `uai-search-ai-rhs-toggle.user.js`). Older installs pointing at unprefixed `@updateURL` paths will stop receiving updates and need a one-time reinstall from the table above.
- **Shared status bar:** The three core `uai-ai-chat-*` scripts coordinate side-by-side pills inside a single Shadow DOM bar (`#wf-status-bar-host` via `window.__wfStatusBar`), regardless of load order. Each script also works standalone if installed alone.

## UAI AI Chat Enter Key Guard (`scripts/uai-ai-chat-enter-guard.user.js`)

- **What & Why:** Enter key guard that prevents accidental message submission across desktop browsers by standardizing chat shortcuts: `Enter` and `Shift+Enter` insert newlines, `Cmd+Enter` (macOS) / `Ctrl+Enter` (non-macOS) sends, and stray modified Enter chords (`Option+Enter`, opposite `Ctrl`/`Cmd+Enter`, etc.) are blocked fail-closed. Aligned with native `Cmd+Enter` settings in Antigravity and AI Studio. Includes an interactive Shadow DOM status pill (`enter:newline` / `enter:native`) to pause or resume per origin.
- **Where:**
  - **Gemini (`gemini.google.com`):** Strictly scoped to allowlisted composer routes (`/`, `/app/*`, `/notebook/*`, `/students/*`, `/scheduled/*`, `/personalization-settings/*`, with optional `/u/<n>` account prefix).
  - **Google Search AI Mode (`google.com/search`, `google.com/aimode`):** Activates when `udm=50`, `atvm=1`, `/aimode*`, or the AI Mode input plate (`button[data-xid="input-plate-send-button"]`) is present.
  - **Gemini Notebook (`notebook.google.com/notebook/*`):** Guards the center chat omnibar (`textarea.query-box-input`) while leaving the Sources sidebar search box untouched, mounting the status pill over `omnibar .disclaimer`.
- **How:** Single-file, zero-dependency userscript structured in 5 pillars (constants/styles, input classifier & DOM utilities, shared Shadow DOM status bar, site adapters, and guard/watchdog controller). Uses Trusted-Types-safe DOM construction (`createElement` / `textContent` only).
- **Opt-in Debug HUD (CSP-safe):** Inert by default. Right-click or long-press (~600ms) the status pill to toggle a collapsible top-viewport Shadow DOM inspector showing environment/viewport metrics, route/composer/send-button state, a 6-level ancestor & sibling scrim chain, DOM input/button probes, and a rolling event log (keystrokes, focus, mount changes, anchor resizes), with **Sync**, **3s** delayed frozen capture, one-tap **Copy** (JSON), and **Off**.

## UAI AI Chat Declutter (`scripts/uai-ai-chat-declutter.user.js`)

- **What & Why:** Declutters AI chat interfaces by removing visual noise and reclaiming reading width. Currently targets Google Search AI Mode: hides the `320px` right-hand sources rail (`[data-container-id="rhs-col"]`) by default using `display: none` (preserving the DOM intact for Wiz controllers and exporters) and lifts both the `calc(100% - 320px)` and inner `708px` width caps across the reading lane and active composer dock so responses, tables, and the composer reclaim the full column width (`924px`).
- **How:** Runs at `document-start` with pure attribute selectors (zero `:has()` overhead during streaming, `[data-wf-rhs-wide]` gated on `[data-wf-has-rhs="1"]`), persists state in `localStorage` (`wf:search-ai:hide-rhs`, default hidden), and registers a conditional `rhs:off` / `rhs:on` toggle pill alongside `enter:newline` in `#wf-status-bar-host` whenever an RHS rail is present.

## UAI AI Chat Navigator (Minimap) (`scripts/uai-ai-chat-navigator.user.js`)

- **What & Why:** Brings Google AI Studio's proportional right-edge minimap scrollbar to **Gemini** (`gemini.google.com`) and **Google Search AI Mode** (`google.com/search`, `/aimode`) without mutating host Angular or Wiz DOM trees.
- **How:** Renders a read-only, Trusted-Types-safe fixed Shadow DOM rail (`#wf-chat-nav-host`, `28px` wide, `z-index: 2000`) with top/bottom jump chevrons, a live `N/M` turn counter badge at the bottom of the rail, a draggable viewport scroll handle, proportional turn capsules (`user-query` inside `infinite-scroller[data-test-id="chat-history-container"]` on Gemini; `div[data-scope-id="turn"]` on Search AI Mode), and a left-popping hover card showing `#N/M`, each turn's prompt preview, and clickable `h2`/`h3` section headings.
- **History Hydration (Gemini):** When 2+ turns are present, registers a conditional `nav:on` / `nav:off` pill plus a Gemini-only history-hydration preference pill (`all:off` / `all:loading...` / `all:on`, stored in `wf:chat-nav:load-all`, default `false`). When enabled, it auto-steps upward on load/thread switches to trigger lazy hydration once per route and restores reading position by distance-from-bottom. Flipping it off restores lazy loading on future chats without evicting already-rendered turns.
- **Known issues queued for `0.1.4`:** Expanding the hover preview balloon (wider/taller, opaque background, more lines), renaming the `nav` and `all` pills, fixing detached-node clicks when Angular swaps a `user-query` element in place, and snapping the active capsule to the final turn near `maxScroll`.

## Other Artifacts

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Adds a floating `⬇ Save <filename>` download button whenever Safari renders raw `text/plain` files (`.js`, `.css`, `.json`, `.txt`, `.md`) inline.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Early prototype for auto-collapsing finished turns and adding codeblock fold bars. Superseded by `uai-ai-chat-navigator.user.js`; kept temporarily pending cleanup.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Intended to deliver remote `IosevkaWeb` WOFF2 fonts, codeblock wrapping, and scoped `content-visibility: auto`. Currently broken due to a malformed `domain("://google.com")` rule and truncated `"https://jsdelivr.net"` font URLs; do not install until fixed.

## Contributing & Architecture

See [`AGENTS.md`](./AGENTS.md) for SemVer/commit conventions, Safari/WebKit composer safety rules, shared `#wf-status-bar-host` contracts, and active backlog details.
