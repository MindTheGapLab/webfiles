# Changelog

All notable feature additions, feature tuning, and bug fixes in `MindTheGapLab/webfiles` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and each artifact adheres strictly to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (`MAJOR.MINOR.PATCH` — e.g., `0.0.9` increments to `0.0.10`, never `0.1.0`; minor bumps track features, patch bumps track fixes and tuning; no manual build numbers).

Because this repository ships multiple independent userscripts, entries are grouped chronologically by date and tagged with the artifact short name, version, and commit SHA.

## [Unreleased]

### Planned

- **enter-guard:** Auto-open ephemeral collapsed `wf-debug` alert bar whenever any `wf:*` script emits a `warn` or error on `window.__wfLog` (bundling `__wfLog.tail(30)` into the snapshot).
- **enter-guard:** Streaming heartbeat and silent-hang detector for Gemini background-tab stalls.
- **usage:** Gemini Notebook usage-limit pill once its quota payload/DOM is inspected.
- **usage / probe:** Passive read-only Search AI Mode quota probe (`window.__wfAimProbe`).
- **repo:** Ethical/FOSS `LICENSE` + `@license` headers; retire legacy `uai-search-ai-studio-ux.user.js` and fix or remove broken `uai-search-ai-lite.user.css`.

## [2027-01-01]

### Added

- **navigator `0.2.0`** (`373366d`): Deterministic CSS flex `order` (`#wf-pill-order-patch`) inside `#wf-status-bar-host` (`chat-usage: 10`, `enter-guard: 20`, `rhs-toggle: 30`, `chat-nav: 40`, `chat-nav-all: 50`, others: `90`) so pill order is independent of script boot or async fetch timing.
- **declutter `0.1.9`** (`ccf3ed0`): Desktop wide reading lane on Gemini (`min(1080px, 80%, calc(100% - 120px))`, gated on `Declutter` ON) paired with a +10% wider chatbox (`min(1188px, 88%, calc(100% - 88px))`); right-border turn padding on Search AI Mode aligned to the temporary-chat pencil button when RHS is hidden or absent.
- **declutter `0.1.7`** (`72af962`): Unified `Declutter` pill across Gemini and Search AI Mode; zero-DOM-injection default-folded code blocks with line-count badges on both surfaces; top-left expand/collapse chevrons with `(R×C)` dimension badges on all tables; shared `window.__wfLog` telemetry.
- **enter-guard `0.3.2`** (`7d5b3da`): `WorkspaceGeminiAdapter` for Drive AI chat and Gmail's Gemini side panel (shared Wiz footer, gated strictly on active composer presence); shared `window.__wfLog` v1 200-entry ring buffer across all four core scripts.

### Changed

- **navigator `0.2.0`** (`373366d`): Moved `#N/M` turn index in the hover popover to the right side (`margin-left: auto`) next to the rail dot for faster eye tracking.
- **navigator `0.1.9`** (`ccf3ed0`): Aligned the desktop rail directly under Gemini's top-right 3-dots (`more_vert`) button and centered under Search AI Mode's top-right Google Account avatar (starting `10px` below the avatar instead of `132px`); added `data-wf-declutter` and `data-wf-aim-limit` to the root attribute observer.
- **navigator `0.1.7`** (`72af962`): Set outer `.rail` to `pointer-events: none` with a slim `14px` `.track` so wide tables read through unobstructed behind the minimap; added Search AI Mode composer-plate bottom clearance and dynamic `48px` right gutter (`html[data-wf-nav-rail="1"]`); added `window.__wfLog`.
- **usage `0.1.4`** (`7d5b3da`): Trimmed static `5h`/`7d` and `in ` text inside the pill (`6% · 3h31m | 18% · 5d7h`, full labels kept in hover balloon) and added structured `/usage` fetch trigger/latency logging to `window.__wfLog`.

### Fixed

- **navigator `0.1.8`** (`bab9ca4`): Filtered Search AI Mode turns and content-lane gutter scans to visible elements only (preventing hidden SPA threads from breaking gutter detection); kept the `Navigator` pill mounted on 1-turn threads (rendering the rail when scrollable); dropped redundant `[data-wf-rhs-wide="1"]` double-padding; observed `data-wf-has-rhs`.
- **enter-guard `0.3.3` / usage `0.1.5` / declutter `0.1.8` / navigator `0.1.8`** (`208728e`, `bab9ca4`): Dropped `@container (max-width: 460px)` clipping on Gemini's narrow `hallucination-disclaimer`, forced full-width disclaimer slot (`width: 100%; max-width: 100%`), and switched shadow CSS patches to self-healing `upsertShadowStyle`.
- **enter-guard `0.3.2`** (`7d5b3da`): Fixed `WARN: composer container not found` latch during streaming by refreshing disconnected editors, falling back to live container/document stop-button lookup, treating transient `SEND_STATUS.HIDDEN` as `send busy...`, and auto-clearing `NO_SEND` once the composer settles.

## [2026-12-31]

### Added

- **usage `0.1.0` → `0.1.1` → `0.1.2`** (`e4a7c28`, `b77a32a`, `63e0db1`): New `uai-ai-chat-usage.user.js` scraping `/usage` (`GXU_FIVE_HOURLY`, `GXU_WEEKLY`) with 5-minute cross-tab `localStorage` caching, split `5h | 7d` pill with independent per-pool traffic-light fills, and reset countdowns.
- **declutter `0.1.3` → `0.1.5`** (`24a9808`, `b77a32a`): Added Gemini inline Canvas preview auto-collapse (`immersive-entry-chip > inline-preview`) via native Close button and document-start Gemini zero-state declutter CSS hiding the hero greeting and suggested actions.
- **navigator `0.1.4` → `0.1.6`** (`16f5b41`, `b77a32a`): One-shot `Load full chat` history hydration with stream-lock (`aria-disabled="true"` while generating) and inert settled `Full chat` pill (Shift+click / right-click / long-press to re-check); compact `24px` mobile rail clearing the composer; shared `#wf-pill-mobile-patch` horizontal-pan bar for mobile/coarse pointers.

### Changed

- **repo** (`24b2b79`, `06fec2a`, `197094c`): Standardized active filenames and `@name` headers under the `uai-` / `UAI ` prefix and renamed `uai-search-ai-rhs-toggle.user.js` to `uai-ai-chat-declutter.user.js`.
- **declutter `0.1.6`** (`63e0db1`): Renamed Search AI Mode pill label from `rhs:off`/`rhs:on` to `Declutter`.
- **navigator `0.1.4` → `0.1.5`** (`16f5b41`, `e4a7c28`): Renamed pill to `Navigator`, widened opaque `#141417` hover popover, added scrollbar-aware inset, taller rail, wider hit targets, and `white-space: nowrap` pill patch.

### Fixed

- **usage `0.1.3`** (`717b98b`): Neutralized outer split-pill shell styling and added automatic reset-due refetch (`due` label, 30s cooldown).
- **navigator `0.1.3` → `0.1.4`** (`197094c`, `16f5b41`): Fixed hydration route-change aborts, distance-from-bottom scroll restoration, dynamic turn-click lookup, and top/bottom active-index snapping.
- **declutter `0.1.2` / enter-guard `0.3.1`** (`197094c`): Short-circuited `tagComposerDock()` once tagged and reset `composerSeen` on route changes.

## [2026-12-29]

### Added

- **navigator `0.1.0` → `0.1.2`** (`09b7db8`, `08bb030`, `3136631`): Initial AI Studio-style proportional right-edge Shadow DOM minimap scrollbar for Gemini and Search AI Mode with top/bottom jumps, hover turn previews, intra-turn heading navigation, `N/M` counter, and Gemini history-loader pill.
- **declutter (as rhs-toggle) `0.1.0` → `0.1.1`** (`0175000`, `f68c9ed`): Initial Search AI Mode RHS sources rail toggle with full `924px` center-lane and 5-track composer-dock width reclamation.
- **enter-guard `0.2.8` → `0.3.0`** (`8365a94`, `91bf578`, `bc06c30`, `1041b58`): Standardized send chord to `Cmd+Enter` on macOS (`Ctrl+Enter` elsewhere) and added full Gemini Notebook adapter with `34px` disclaimer overlay mount.

### Fixed

- **enter-guard `0.2.7`** (`a9af99b`): Mounted Search AI Mode status bar below the input plate (`below-overlay`) inside its existing `34px` bottom margin.

## [2026-12-27]

### Added

- **enter-guard `0.1.0` → `0.2.6`** (`c684d0d`, `b51a88f`, `151e3e9`, `f7211ef`, `5fc8266`): Initial Gemini Enter Key Guard with Shadow DOM status bar, `/scheduled` and Memory modal support, Google Search AI Mode adapter (`0.2.0`), and opt-in CSP-safe Debug HUD (`0.2.5`–`0.2.6`).

### Fixed

- **enter-guard `0.1.1` → `0.2.4`** (`342fd5b`, `b10c245`, `4e7fb32`, `602faf0`, `dfd121f`): DOM-anchored status bar for iOS WebKit, allowlisted Gemini routes, `.input-glow-anchor` mount on `/scheduled`, and visible-box mount guards.

### Removed

- **canvas-exporter** (`e546605`): Removed temporary `Google_AI_Canvas_Exporter.user.js` after migrating it to the dedicated `MindTheGapLab/google-ai-canvas-exporter` fork.

## [2026-12-03]

### Added

- **raw-file-saver `0.1.0` → `0.1.1`** (`1305f1c`, `72ae5a6`): Initial Safari `text/plain` inline download helper with raw auto-update metadata.
- **repo** (`a641c0e`, `5a2f24c`, `9060463`, `32f29a3`): Initial `AGENTS.md`, `README.md` artifact index, raw auto-update URLs, and `filters/` placeholder.
- **search-ai-lite `0.1.1`** (`fc297dc`): Initial userstyle baseline with remote `IosevkaWeb` WOFF2 rules (later regressed in `0.1.3`; currently marked broken).
