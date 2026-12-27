# webfiles

Userstyles, userscripts, and static filter lists for mobile Safari (wBlock) and desktop browsers (Violentmonkey / Stylus).

## Artifacts

| File | Version | Type | Raw Install URL |
| :--- | :--- | :--- | :--- |
| [`styles/search-ai-lite.user.css`](./styles/search-ai-lite.user.css) | `0.1.2` | UserStyle | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/styles/search-ai-lite.user.css` |
| [`scripts/ai-chat-enter-guard.user.js`](./scripts/ai-chat-enter-guard.user.js) | `0.2.5` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/ai-chat-enter-guard.user.js` |
| [`scripts/search-ai-studio-ux.user.js`](./scripts/search-ai-studio-ux.user.js) | `0.1.1` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/search-ai-studio-ux.user.js` |
| [`scripts/raw-file-saver.user.js`](./scripts/raw-file-saver.user.js) | `0.1.1` | UserScript | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/scripts/raw-file-saver.user.js` |
| `filters/.gitkeep` | — | Filter Dir | `https://raw.githubusercontent.com/MindTheGapLab/webfiles/main/filters/.gitkeep` |

## AI Chat Enter Guard (`scripts/ai-chat-enter-guard.user.js`)

- **What & Why:** Prevents accidental message submission across desktop and mobile browsers by standardizing chat shortcuts: `Enter` and `Shift+Enter` insert newlines, `Ctrl+Enter` sends, and stray modified Enter chords (`Cmd+Enter`, `Option+Enter`, etc.) are blocked fail-closed. Includes an interactive Shadow DOM status pill (`enter:newline` / `enter:native`) to pause or resume per origin.
- **Where:**
  - **Gemini (`gemini.google.com`):** Strictly scoped to allowlisted composer routes (`/`, `/app/*`, `/notebook/*`, `/students/*`, `/scheduled/*`, `/personalization-settings/*`, with optional `/u/<n>` account prefix).
  - **Google Search AI Mode (`google.com/search`, `google.com/aimode`):** Activates when `udm=50`, `atvm=1`, `/aimode*`, or the AI Mode input plate (`button[data-xid="input-plate-send-button"]`) is present.
- **How:** Single-file, zero-dependency userscript structured in 5 pillars (constants/styles, input classifier & DOM utilities, shared Shadow DOM status bar, site adapters, and guard/watchdog controller). Uses Trusted-Types-safe DOM construction (`createElement` / `textContent` only).
- **Opt-in Debug HUD (iOS / CSP-safe):** Inert by default. Append `#wf-debug=1` to any matched URL—or long-press the status pill for ~600ms—to open a collapsible top-viewport Shadow DOM banner showing live route flags, mount candidate rects/styles, and a rolling event log, with one-tap **Copy** (JSON) and **Off** (`#wf-debug=0`).
