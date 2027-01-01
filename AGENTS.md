# AGENTS.md — `MindTheGapLab/webfiles`

Repository guidelines for AI coding agents and maintainers working on userstyles, userscripts, and static filter lists in `MindTheGapLab/webfiles`.

## Repository Layout

- `styles/` — Stylus / wBlock `.user.css` stylesheets (`@-moz-document` blocks)
- `scripts/` — Violentmonkey / Userscripts / wBlock `.user.js` scripts
- `filters/` — Static content-blocker filter lists (uBlock Origin / wBlock syntax)
- `README.md` — Artifact index with versions, status, and raw install URLs

## Versioning & Commit Conventions

- **SemVer in Metadata & History:** Bump `@version` inside the `==UserStyle==` or `==UserScript==` header on every functional change and commit each version bump sequentially (`0.1.0` -> `0.1.1` -> `0.2.0`).
- **Conventional Commits:** Prefix commit messages with `feat(styles):`, `fix(styles):`, `feat(scripts):`, `fix(scripts):`, `chore(filters):`, or `docs(webfiles):`.
- **Sync `README.md`:** Whenever adding a file, renaming, or bumping `@version`, update the artifact table in `README.md` in the same or immediately following commit.
- **Changelog Policy:** No separate `CHANGELOG.md` during `0.x` iteration; rely on sequential git commits and the active status / lineage sections below until `1.0.0`.
- **Naming Prefix:** Active scripts and styles use the `uai-` filename prefix and `UAI ` `@name` prefix (`UAI AI Chat Enter Key Guard`, `UAI AI Chat Declutter`, `UAI AI Chat Navigator (Minimap)`, `UAI AI Chat Usage Limits`). Internal `wf:*` storage keys, `data-wf-*` attributes, and `#wf-*` DOM host IDs stay stable for backwards compatibility with existing installs and cross-script hooks.

## Safari / WebKit & Composer Safety Rules

1. **No Global Wildcard Resets (`*`):** Never apply `backdrop-filter: none`, `transition: none`, or `box-shadow: none` to `*`. Global resets break sticky bottom composers, modals, and Send buttons on mobile Safari (`google.com` and `gemini.google.com`).
2. **Scope `content-visibility: auto` Strictly:** Apply `content-visibility: auto` only to static rendered blocks (`pre`, `table`). Never apply it to `form`, `textarea`, `[contenteditable]`, `model-response`, or `user-query` containers.
3. **Font Delivery for iOS WebKit:** Local Fontcase fonts can be blocked by Safari fingerprinting sandboxing. Declare remote `@font-face` WOFF2 rules (`400` and `700`, `normal` and `oblique`) for `IosevkaWeb` via jsDelivr Fontsource and set `font-variant-ligatures: none !important` on code blocks (`pre`, `code`) without touching inputs.
4. **DOM Observers in Userscripts:** Keep `MutationObserver` callbacks debounced and read-only toward `form`, `textarea`, and `[contenteditable]` nodes.
5. **Required Metadata Headers:** Every `.user.css` and `.user.js` file must declare `@author`, `@homepageURL`, `@updateURL`, and `@downloadURL`.
6. **Trusted Types Safety on Google Properties:** Never use `innerHTML` or string-evaluated injection on `google.com` / `gemini.google.com`. Build all UI with `document.createElement`, `textContent`, and `append`.

## Shared Runtime Contract (`#wf-status-bar-host`, `window.__wfStatusBar`, `window.__wfLog`)

All core `uai-ai-chat-*` scripts share one Shadow DOM pill bar and one structured telemetry bus without external dependencies:

| Script | Global Key | Pill ID(s) | `localStorage` Key(s) & Default | Root / DOM Attrs or Hosts |
| :--- | :--- | :--- | :--- | :--- |
| `uai-ai-chat-enter-guard.user.js` (`0.3.2`) | `__wfEnterGuard` | `enter-guard` | `wf:enter-guard:enabled` (`true`), `wf:enter-guard:debug` (`false`) | `#wf-status-bar-host`, `#wf-enter-guard-debug-host`, `[data-wf-ws-disclaimer]` |
| `uai-ai-chat-declutter.user.js` (`0.1.7`) | `__wfSearchAiRhsToggle` | `rhs-toggle` (`Declutter` on Gemini & Search AI Mode) | `wf:gemini:declutter` (`true`), `wf:search-ai:hide-rhs` (`true`) | `html[data-wf-declutter]`, `html[data-wf-hide-rhs]`, `html[data-wf-has-rhs]`, `data-wf-rhs-*`, `data-wf-code-*`, `data-wf-table-*` |
| `uai-ai-chat-navigator.user.js` (`0.1.7`) | `__wfChatNavigator` | `chat-nav`, `chat-nav-all` | `wf:chat-nav:enabled` (`true`) | `#wf-chat-nav-host`, `html[data-wf-nav-rail]` |
| `uai-ai-chat-usage.user.js` (`0.1.4`) | `__wfChatUsage` | `chat-usage` (Gemini only) | `wf:chat-usage:cache:<acct>` (5m TTL JSON) | uses shared `#wf-status-bar-host` |

- **Shared Telemetry Bus (`window.__wfLog`, v1):** Embedded identically across all four scripts (`wf:log:level` in `localStorage`, default `info`, ranks `silent`/`warn`/`info`/`debug`). Scoped emitters (`[wf:enter-guard]`, `[wf:declutter]`, `[wf:navigator]`, `[wf:usage]`) log boot snapshots, route transitions, toggles, warnings, hydration events, and `/usage` fetch causes/latencies into a shared 200-entry ring buffer (`__wfLog.tail()`, `__wfLog.dump()`, `__wfLog.copy()`, `__wfLog.setLevel('debug')`).
- **Load-order parity & narrow-drawer CSS:** All four scripts embed identical `STATUS_BAR_CSS` (`container-type: inline-size; flex-wrap: nowrap; white-space: nowrap; flex-shrink: 0`) plus self-healing `#wf-pill-nowrap-patch` and `#wf-pill-mobile-patch` (`@media (max-width: 600px), (pointer: coarse)` and `@container (max-width: 460px)` for compact horizontal panning in narrow side panels like Gmail's ~360px Gemini drawer).
- **Shared Gemini Stop-Button Selector:** `gem-icon-button.send-button.stop, button[aria-label="Stop response"], mat-icon[fonticon="stop"]` (verified against live Gemini DOM; reused across `enter-guard`, `declutter`, `navigator`, and `usage`).
- **Standalone fallback:** Every script embeds `getOrCreateWfLog()` and `getOrCreateStatusBar()` so any single file can be installed alone.

## Active Project: UAI AI Chat Enter Key Guard — `scripts/uai-ai-chat-enter-guard.user.js` (v0.3.2)

### What, Why, Where, How

- **Objective:** Standardized desktop-first chat enter key guard (`Enter` / `Shift+Enter` = newline, `Cmd+Enter` on macOS / `Ctrl+Enter` elsewhere = send, stray modified Enter chords blocked) with IME grace handling (`80ms`), popup/mention-menu awareness, streaming/busy feedback, and a clickable Shadow DOM status pill.
- **Target Coverage:**
  - `Gemini` (`gemini.google.com`) — verified via `GeminiAdapter`
  - `Google Search AI Mode` (`google.com/search`, `/aimode`) — verified via `SearchAiModeAdapter`
  - `Gemini Notebook` (`notebook.google.com/notebook/*`) — verified via `NotebookAdapter`
  - `Workspace Gemini` (`drive.google.com` & `mail.google.com`) — `WorkspaceGeminiAdapter` targeting the shared Wiz footer (`footer.IND6xd` / `div[jsname="ZeIRi"][contenteditable="true"]` + `button[jsname="LgbsSe"]`, `OVERLAY` mount on `.W37tNe` / `a[href*="gw_gemini_responses"]` parent). Strictly gated on active composer presence so normal Drive/Gmail views stay untouched; `isPopupOpen()` keys off `aria-expanded="true"` on `div[jsname="ZeIRi"]`.
  - `Antigravity` (`antigravity.google.com`) & `AI Studio` (`aistudio.google.com`) — native `Cmd+Enter` settings.
- **Send/Container Race Resilience (`v0.3.2`):**
  - Refreshes disconnected editor references in `onKeyDown` (`!editor.isConnected` -> `adapter.getPrimaryEditor()`).
  - `GeminiAdapter.getComposerContainer()` falls back to `document.querySelector('input-container') || document.querySelector('input-area-v2')` if Angular temporarily detaches or swaps an ancestor wrapper, and `findActiveStopButton()` searches `container || document` with the verified Stop-button selector so pressing `Cmd+Enter` during streaming flashes `streaming...` rather than tripping `WARN: composer container not found`.
  - Treats transient `SEND_STATUS.HIDDEN` as `send busy...` instead of latching red `WARN`, and auto-clears `WARN_CODE.NO_SEND` inside `sync()` as soon as the live composer has a `READY`/`DISABLED` send button or active stop button.

## Companion Project: UAI AI Chat Declutter — `scripts/uai-ai-chat-declutter.user.js` (v0.1.7)

- **Core Doctrine ("So Spoke The Declutter"):** **What is collapsible starts collapsed by default.** Implemented non-destructively (native framework controls or `data-wf-*` attribute + CSS rules, zero foreign DOM children injected into Angular or Wiz trees) while respecting manual user re-opens.
- **Unified `Declutter` Pill:** Rendered in `#wf-status-bar-host` on both Gemini (`wf:gemini:declutter`, `html[data-wf-declutter="1"]`) and Search AI Mode (`wf:search-ai:hide-rhs`, `html[data-wf-hide-rhs="1"]`).
- **Zero-DOM-Injection Code-Block Folding (Gemini + Search AI Mode):**
  - **Gemini:** Targets `<code-block>` (skipping the last `model-response` while Gemini is streaming; user overrides tracked in `WeakSet`). Stamps `data-wf-code-folded="1"|"0"` on `<code-block>` and `data-wf-code-meta="<N> lines"` on `.code-block-decoration > span:first-child`. Hides `pre` via CSS; delegated click on `.code-block-decoration` (ignoring `.buttons, button, gem-icon-button, a`) toggles fold while keeping Download/Copy buttons working.
  - **Search AI Mode:** Targets `.aiModeUiCodeBlock__Container[data-complete="true"]`. Stamps `data-wf-code-body="1"` on `.PGvq2d` (fallback `pre.parentElement`), `data-wf-code-hdr="1"` on `.a2TNg` (fallback `body.previousElementSibling`), `data-wf-code-lbl="1"` + `data-wf-code-meta="<N> lines"` on `.GlO4G` (fallback `hdr.firstElementChild || hdr`), and `data-wf-code-folded="1"|"0"` on host. Keeps `.iMHp6c` Copy button accessible while folded and leaves `<!--TgQPHd|...-->` Wiz markers untouched.
- **Zero-DOM-Injection Table Chevrons (Gemini + Search AI Mode):**
  - Stamps `data-wf-table-folded="0"` (expanded by default), `data-wf-table-mode="thead"|"first-row"`, `data-wf-table-hdr="1"` on `thead` (or first `tr`), and `data-wf-table-meta="<R>×<C>"` on the first header cell so a top-left `▾`/`▸` chevron and dimensions badge stay clear of the right-edge Navigator rail. Clicking the header row (ignoring links, buttons, and text selections) toggles table rows cleanly.
- **Gemini Zero-State & Canvas Rules + Search AI Mode RHS Hide:** Retains `#wf-gemini-zero-state-declutter` (gated on `html[data-wf-declutter="1"]`), `inline-canvas-preview` native close rule, and Search AI Mode's `rhs-col` hide + `924px` lane/dock expansion.

## Companion Project: UAI AI Chat Navigator (Minimap) — `scripts/uai-ai-chat-navigator.user.js` (v0.1.7)

- **Translucent Table Pass-Through (`v0.1.7`):** `.rail` uses `pointer-events: none` with a slim `14px` `.track` and `pointer-events: auto` restricted to interactive controls (`.cap-btn`, `.track`, `.handle`, `.item`, `.popover`) so wide tables passing behind the right-edge rail remain readable and unobstructed.
- **Search AI Mode Gutter & Composer Clearance (`v0.1.7`, Task A):** `SearchAiModeAdapter.getRailRect()` always clears `findSearchAiPlate()`'s top edge (`+10px`) on both desktop and mobile so `N/M` and the bottom chevron never overlap mic/send icons. Measures `[data-container-id="main-col"]` / `div[data-scope-id="turn"]` right edge against `railLeft`; when content would collide with the rail, sets `html[data-wf-nav-rail="1"]` reserving `48px` right padding (`#wf-nav-search-gutter-style`).
- **Gemini Hydration & Ergonomics:** Retains stream-locked `Load full chat` (`aria-disabled="true"` during streaming), inert settled `Full chat` (Shift+click / right-click / long-press force-recheck), compact `24px` mobile rail, and `window.__wfLog` hydration/toggle events.

## Companion Project: UAI AI Chat Usage Limits — `scripts/uai-ai-chat-usage.user.js` (v0.1.4)

- **Implicit Compact Split Pill (`v0.1.4`):** Drops static `5h` / `7d` prefixes and `in ` inside the pill (`6% · 3h31m | 18% · 5d7h`, `due` on rollover) to prevent clipping adjacent pills in `#wf-status-bar-host`, while preserving explicit `5h:` / `7d:` labels and formatted timestamps in the hover balloon.
- **Observability & Caching:** Logs `boot`, `fetch-start` (with trigger `reason`: `boot`, `stream-end`, `reset-due`, `visibility`, `manual-click`, `api`), `fetch-ok` (latency + percentages), `fetch-empty`, `fetch-error`, `cache-hit`, and `storage-sync` via `window.__wfLog`. Keeps neutral outer split-pill shell, independent per-pool traffic-light fills, 5-minute multi-tab `localStorage` cache, and 30s reset-due auto-refetch cooldown.

## Other Artifacts & Repo Hygiene

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Active standalone helper; injects a `⬇ Save <filename>` button on `text/plain` inline responses in Safari.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Superseded by `uai-ai-chat-navigator.user.js` and `uai-ai-chat-declutter.user.js`; mutates framework DOM with `el.before(bar)`. Queued for retirement/removal.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Contains malformed `domain("://google.com")` and truncated `"https://jsdelivr.net"` `@font-face` URLs. Repair or remove before recommending install.

## Pending Queue

- Streaming heartbeat & silent-hang detector in `enter-guard` (Task D).
- Passive read-only `fetch`/`XHR` Search AI Mode quota probe (`window.__wfAimProbe`, Task G).
- Workspace Gemini active stop-button DOM capture (once observed while streaming in Drive AI / Gmail side panel).
- Optional Search AI Mode `Export` pill integration with `MindTheGapLab/google-ai-canvas-exporter` (`mtgl.3` hooks: `dataset.gceReady` + `suppressFab: true` on `gce:open`).
- Ethical/FOSS license educate in `MindTheGapLab/uai` + root `LICENSE` & `@license` headers on `webfiles` (Task H).
- Repo hygiene: delete legacy `scripts/uai-search-ai-studio-ux.user.js` locally (`git rm`) and fix/remove `styles/uai-search-ai-lite.user.css`.

## Recent Commit Lineage (`main`)

- `1041b58` — Enter Key Guard `0.3.0` (verified Gemini, Search AI Mode, Gemini Notebook)
- `f68c9ed` — RHS Toggle `0.1.1` (full `924px` lane + 5-track dock)
- `09b7db8` — Navigator `0.1.0` (initial proportional Shadow DOM rail)
- `08bb030` — Navigator `0.1.1` (Search AI Mode `top: 132px` / `z-index: 2000`, `You sent:` filter, `N/M` counters, `getMountInfo()` parity)
- `3136631` — Navigator `0.1.2` (clean `nav` pill + separate Gemini `all` history-hydration pill)
- `24b2b79` — Atomic local `git mv` prefix rename (`uai-*` files, `UAI ` `@name`s; comments intact)
- `06fec2a` — Atomic local `git mv` rename (`uai-search-ai-rhs-toggle` -> `uai-ai-chat-declutter`)
- `197094c` — Titles/URLs aligned (`0.3.1` / `0.1.2` / `0.1.3`) + hydration route/distance-from-bottom fixes, `tagComposerDock()` short-circuit, `composerSeen` route reset
- `16f5b41` — Navigator `0.1.4` (one-shot history trigger, wider opaque `#141417` popover, scrollbar-aware inset, `Navigator` pill rename, dynamic turn-click & top/bottom snap fixes)
- `24a9808` — Declutter `0.1.3` (Gemini collapse-by-default doctrine for inline Canvas previews) + docs sync
- `e4a7c28` — Navigator `0.1.5` (taller rail, wider targets, pill nowrap), Declutter `0.1.4`, Usage `0.1.0` + docs sync
- `b77a32a` — Usage `0.1.1` (split 5h|7d pill), Navigator `0.1.6` (stream-locked hydration, compact mobile rail), Declutter `0.1.5` + docs sync
- `63e0db1` — Usage `0.1.2` (per-pool tiering + reset countdowns), Declutter `0.1.6` (AI Mode `Declutter` pill label) + docs sync
- `717b98b` — Usage `0.1.3` (neutral split-pill shell, reset-due refetch + `due` label) + docs sync
- `7d5b3da` — Enter Key Guard `0.3.2` (Workspace Gemini adapter, send/container warn fix, CSS sync, `__wfLog`) + Usage `0.1.4` (compact implicit split pill, `__wfLog`)
- `72af962` — Navigator `0.1.7` (Search AI Mode gutter/plate clearance, translucent table pass-through, `__wfLog`) + Declutter `0.1.7` (unified `Declutter` pill, zero-DOM code & table folding, `__wfLog`)

## Agent Workflow & Token Hygiene

- **Lean session boot:** Start new coding threads with this `AGENTS.md` plus a short unshipped delta — avoid broad `git log` dumps or attaching unstripped chat transcripts with images/tool payloads.
- **Cold-storage retrieval:** Historical decisions and selector discoveries live in archived chats rather than active context; pull only targeted snippets when explaining *why* a workaround exists.
- **Renames & bulk edits:** GitHub MCP `push_files` cannot delete files, `delete_file` splits deletions into separate commits (breaking `git log --follow` rename tracking), and re-emitting large scripts via `push_files` risks silently dropping comments. Perform file renames (`git mv`) and mechanical `sed` replacements in a local clone, reserving MCP for targeted updates and docs.
