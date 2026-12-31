# webfiles

Userstyles, userscripts, and static filter lists for mobile Safari (wBlock) and desktop browsers (Violentmonkey / Stylus).

## Artifacts

| File | Version | Type | Raw Install URL |
| :--- | :--- | :--- | :--- |
| [`styles/uai-search-ai-lite.user.css`](./styles/uai-search-ai-lite.user.css) | `0.1.2` | UserStyle | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/styles/uai-search-ai-lite.user.css` |
| [`scripts/uai-ai-chat-enter-guard.user.js`](./scripts/uai-ai-chat-enter-guard.user.js) | `0.3.1` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-enter-guard.user.js` |
| [`scripts/uai-ai-chat-declutter.user.js`](./scripts/uai-ai-chat-declutter.user.js) | `0.1.2` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-declutter.user.js` |
| [`scripts/uai-ai-chat-navigator.user.js`](./scripts/uai-ai-chat-navigator.user.js) | `0.1.3` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-ai-chat-navigator.user.js` |
| [`scripts/uai-search-ai-studio-ux.user.js`](./scripts/uai-search-ai-studio-ux.user.js) | `0.1.1` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-search-ai-studio-ux.user.js` |
| [`scripts/uai-raw-file-saver.user.js`](./scripts/uai-raw-file-saver.user.js) | `0.1.1` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/uai-raw-file-saver.user.js` |
| `filters/.gitkeep` | — | Filter Dir | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/filters/.gitkeep` |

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
- **How:** Runs at `document-start` with pure attribute selectors (zero `:has()` overhead during streaming), persists state in `localStorage` (`wf:search-ai:hide-rhs`, default hidden), and registers a conditional `rhs:off` / `rhs:on` toggle pill alongside `enter:newline` in the shared `#wf-status-bar-host` Shadow DOM bar whenever an RHS rail is present.

## UAI AI Chat Navigator (Minimap) (`scripts/uai-ai-chat-navigator.user.js`)

- **What & Why:** Brings Google AI Studio's proportional right-edge minimap scrollbar to **Gemini** (`gemini.google.com`) and **Google Search AI Mode** (`google.com/search`, `/aimode`) without mutating host Angular or Wiz DOM trees.
- **How:** Renders a read-only, Trusted-Types-safe fixed Shadow DOM rail (`#wf-chat-nav-host`) with top/bottom jump chevrons, a live `N/M` turn counter badge, a draggable viewport scroll handle, proportional turn capsules (`user-query` inside `infinite-scroller[data-test-id="chat-history-container"]` on Gemini; `div[data-scope-id="turn"]` on Search AI Mode), and a left-popping hover card showing `#N/M`, each turn's prompt preview, and clickable `h2`/`h3` section headings. Registers a conditional `nav:on` / `nav:off` toggle pill plus a Gemini history-hydration toggle pill (`all:off` / `all:loading...` / `all:on`, default `false`) in the shared `#wf-status-bar-host` bar when 2+ turns are present.
