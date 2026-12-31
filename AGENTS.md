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
- **Naming Prefix:** Active scripts and styles use the `uai-` filename prefix and `UAI ` `@name` prefix (`UAI AI Chat Enter Key Guard`, `UAI AI Chat Declutter`, `UAI AI Chat Navigator (Minimap)`). Internal `wf:*` storage keys, `data-wf-*` attributes, and `#wf-*` DOM host IDs stay stable for backwards compatibility with existing installs and cross-script hooks.

## Safari / WebKit & Composer Safety Rules

1. **No Global Wildcard Resets (`*`):** Never apply `backdrop-filter: none`, `transition: none`, or `box-shadow: none` to `*`. Global resets break sticky bottom composers, modals, and Send buttons on mobile Safari (`google.com` and `gemini.google.com`).
2. **Scope `content-visibility: auto` Strictly:** Apply `content-visibility: auto` only to static rendered blocks (`pre`, `table`). Never apply it to `form`, `textarea`, `[contenteditable]`, `model-response`, or `user-query` containers.
3. **Font Delivery for iOS WebKit:** Local Fontcase fonts can be blocked by Safari fingerprinting sandboxing. Declare remote `@font-face` WOFF2 rules (`400` and `700`, `normal` and `oblique`) for `IosevkaWeb` via jsDelivr Fontsource and set `font-variant-ligatures: none !important` on code blocks (`pre`, `code`) without touching inputs.
4. **DOM Observers in Userscripts:** Keep `MutationObserver` callbacks debounced and read-only toward `form`, `textarea`, and `[contenteditable]` nodes.
5. **Required Metadata Headers:** Every `.user.css` and `.user.js` file must declare `@author`, `@homepageURL`, `@updateURL`, and `@downloadURL`.
6. **Trusted Types Safety on Google Properties:** Never use `innerHTML` or string-evaluated injection on `google.com` / `gemini.google.com`. Build all UI with `document.createElement`, `textContent`, and `append`.

## Shared Runtime Contract (`#wf-status-bar-host` & `window.__wfStatusBar`)

All three core `uai-ai-chat-*` scripts share one Shadow DOM pill bar without external dependencies:

| Script | Global Key | Pill ID(s) | `localStorage` Key(s) & Default | Root / DOM Attrs or Hosts |
| :--- | :--- | :--- | :--- | :--- |
| `uai-ai-chat-enter-guard.user.js` | `__wfEnterGuard` | `enter-guard` | `wf:enter-guard:enabled` (`true`), `wf:enter-guard:debug` (`false`) | `#wf-status-bar-host`, `#wf-enter-guard-debug-host` |
| `uai-ai-chat-declutter.user.js` | `__wfSearchAiRhsToggle` | `rhs-toggle` | `wf:search-ai:hide-rhs` (`true`) | `html[data-wf-hide-rhs]`, `html[data-wf-has-rhs]`, `data-wf-rhs-wrap` / `wide` / `dock` |
| `uai-ai-chat-navigator.user.js` | `__wfChatNavigator` | `chat-nav`, `chat-nav-all` | `wf:chat-nav:enabled` (`true`), `wf:chat-nav:load-all` (`false`) | `#wf-chat-nav-host` |

- **Load-order caveat:** `window.__wfStatusBar.setMountResolver()` keeps the first registered resolver. All three scripts now share `getMountInfo()` parity and `.input-glow-anchor` (Gemini) / `BELOW_OVERLAY` plate (Search AI Mode) mount targets so initialization order doesn't break Debug HUD inspection or anchor placement.
- **Standalone fallback:** Every script embeds the same `getOrCreateStatusBar()` helper so any single file can be installed alone.

## Active Project: UAI AI Chat Enter Key Guard — `scripts/uai-ai-chat-enter-guard.user.js` (v0.3.1)

### What, Why, Where, How

- **Objective:** Standardized desktop-first chat enter key guard (`Enter` / `Shift+Enter` = newline, `Cmd+Enter` on macOS / `Ctrl+Enter` elsewhere = send, stray modified Enter chords blocked) with IME grace handling (`80ms`), popup/mention-menu awareness, streaming/busy feedback, and a clickable Shadow DOM status pill.
- **Target Coverage (Desktop-First Milestone — Complete):**
  - `Gemini` (`gemini.google.com`) — verified via `GeminiAdapter`
  - `Google Search AI Mode` (`google.com/search`, `/aimode`) — verified via `SearchAiModeAdapter`
  - `Gemini Notebook` (`notebook.google.com/notebook/*`) — verified via `NotebookAdapter`
  - `Antigravity` (`antigravity.google.com`) — native `Cmd+Enter` setting (`General -> Input Box -> Send message`)
  - `AI Studio` (`aistudio.google.com`) — native `Cmd+Enter` setting (`General -> Input -> Submit prompt with`)
  - Mobile iOS is deprioritized in favor of native iOS apps (`Enter` = send on phone vs. guarded on desktop physical keyboards).
- **Architecture (5 Pillars in one file):**
  1. `META`, `IS_MAC`, `KEY`, `TIMING`, `LAYOUT`, `MOUNT_MODE`, `HOST_STYLE`, `COPY`, `STATUS_BAR_CSS`, `DEBUG_HUD_CSS`
  2. `InputClassifier`, `Storage`, `DomUtils` (including `inspectNode`, `inspectAncestors`, `summarizeButtons`, and `probeComposers`)
  3. `getOrCreateStatusBar` (shared `#wf-status-bar-host` Shadow DOM container; click toggles guard, right-click or ~600ms long-press toggles debug HUD)
  4. Site adapters: `GeminiAdapter`, `SearchAiModeAdapter`, and `NotebookAdapter` (plus built-in `probeOnly: true` bootstrap path for future sites)
  5. Guard, 6s missing-composer watchdog, and opt-in top-viewport `DebugHUD` (`#wf-enter-guard-debug-host`, toggled via pill right-click/long-press only — no URL hash triggers; persists in `localStorage` under `wf:enter-guard:debug`; includes `Sync`, `3s` delayed frozen capture, `Copy` JSON, `Off`, and debug-only `ResizeObserver` + focus/mount/keydown traces)
- **Mount Strategy & Lessons Learned:**
  - **Gemini:** `personal-curation-document-editor-input` (`FLOW`) -> `hallucination-disclaimer` (`OVERLAY`, hiding `.capabilities-disclaimer` via `visibility: hidden` so slot height stays intact) -> `input-container` / `.input-glow-anchor` / `input-area-v2` (`FLOW`).
  - **Google Search AI Mode:** `BELOW_OVERLAY` (`position: absolute; left: 0; right: 0; top: 100%; margin-top: 1px; height: 32px`) anchored on `plate` (`div.AgWCw` inside `div[data-xid="aim-mars-input-plate"]`). `plate` carries `position: relative`, `overflow: visible`, and `margin-bottom: 34px` inside a `142px` bottom-docked container (`gapBtm: 34`), so hanging out-of-flow below `plate` lands cleanly inside the existing `34px` margin with zero added flow height and no transcript bleed-through. Do **not** append an in-flow bar into `plate.parentElement`.
  - **Gemini Notebook:** `OVERLAY` mounted on `omnibar .disclaimer` (`div.disclaimer.mat-body-small`, natively `41px` tall with `padding-bottom: 12px`, `gapBtm: 0`), locked to `box-sizing: border-box; height: 34px; padding: 0; margin: 0; font-size: 0; line-height: 0` so the composer sits `7px` lower than stock and matches Search AI Mode's `34px` bottom band. Editor is strictly scoped to `omnibar textarea.query-box-input` so the Sources sidebar search box (`textarea#mat-input-0` in `.mat-mdc-form-field-infix`) stays completely untouched. Send button targets `.bottom-right-container` (`type="submit"` or `arrow_upward`/`send` `mat-icon`), with defensive `stop`/`stop_circle` streaming checks.
  - **Send-Chord Sync:** Switched from `Ctrl+Enter` to `Cmd+Enter` on macOS in `v0.2.8` to match native settings in Antigravity and AI Studio. Non-macOS keeps `Ctrl+Enter`.
  - **Avoid `isVisible()` / rect checks in `getStatusBarMount()`:** In `v0.2.4`, gating mount targets on `getBoundingClientRect()` caused Angular custom elements (`hallucination-disclaimer`, `input-container`) to fail mount resolution and hide the pill completely. Always use `DomUtils.isLayoutBox()` for mount selection and rely on the Debug HUD diagnostics to inspect collapsed containers.
  - **Do not add `@inject-into auto`:** Tested in `v0.2.3` for Orion Violentmonkey on Google Search; it was a no-op (global default is already `auto`) and was reverted in `v0.2.4`.
  - **No URL hash triggers:** `#wf-debug=1` / `#wf-debug=0` was removed in `v0.2.6`; keep debug toggling strictly on the pill (right-click or long-press) and HUD **Off** button.
  - **Status (`v0.3.1`):** Verified across Crest (Violentmonkey) and Safari (wBlock). Resets `state.composerSeen = false` when leaving a chat route to prevent stale latched pills on non-chat/interstitial screens. Mobile iOS edge cases remain deprioritized.

## Companion Project: UAI AI Chat Declutter — `scripts/uai-ai-chat-declutter.user.js` (v0.1.2)

- **Objective:** General AI chat HUD/chrome declutterer. Currently hides Google Search AI Mode's `320px` right-hand sources rail (`[data-container-id="rhs-col"]`) by default without deleting DOM nodes, expands the center response/header lanes and active composer dock to full width (`924px`), and exposes a one-click `rhs:off` / `rhs:on` toggle pill in `#wf-status-bar-host` whenever an RHS rail exists.
- **Implementation Notes:**
  - Uses pure attribute selectors (`html[data-wf-hide-rhs="1"]` + `data-wf-has-rhs="1"` + `data-wf-rhs-wrap` / `data-wf-rhs-wide` / `data-wf-rhs-dock` stamped in a read-then-write pass) instead of `:has()` chains so streaming mutations stay fast on long chats.
  - **Secondary `708px` cap & 5-track dock grid:** Even after lifting `calc(100% - 320px)`, `pWvJNd` / `ilZyRc` stayed at `708px` (`flex: 0 0 auto` + inner `mZJni` `max-width: 708px`), while the fixed bottom composer dock (`y4VEUd`) uses a 5-track grid (`84px 604px 60px 260px 20px`) with `t0ITR` capped at `728px` (`mr: -20px`). Filters out empty `w: 0` spacer siblings before stamping `data-wf-rhs-wide`, applies `width: 100%; max-width: 100%; flex: 1 1 0%; min-width: 0` plus `> div { max-width: 100% }` (gated on `[data-wf-has-rhs="1"]` as of `v0.1.2`), and widens the fixed 5-track composer dock (`grid-column: 2 / -2; width: 100%; margin-right: 0`) only while `[data-container-id="rhs-col"]` is present so new-thread views remain untouched.
  - `v0.1.2` short-circuits `tagComposerDock()` when `plate.closest('[data-wf-rhs-dock="1"]')` already matches, avoiding redundant `getComputedStyle()` ancestor walks during streaming.
  - Persists state in `localStorage` under `wf:search-ai:hide-rhs` (default `true` = hidden).

## Companion Project: UAI AI Chat Navigator (Minimap) — `scripts/uai-ai-chat-navigator.user.js` (v0.1.3)

- **Objective:** Replicate Google AI Studio's proportional right-edge minimap scrollbar (`ms-items-scrollbar` style) for Gemini and Google Search AI Mode with zero mutations to Angular or Wiz DOM trees.
- **Implementation Notes:**
  - **Adapters:**
    - `GeminiAdapter`: scrolls `infinite-scroller[data-test-id="chat-history-container"]`, discovers turns via `user-query` (and sibling `model-response` for `h2`/`h3` section headings), aligns the rail to the scroller's right edge so Canvas / side panels stay unobstructed, matches `enter-guard`'s `.input-glow-anchor` status-bar mount fallback, and enables the separate `all:off` / `all:loading...` / `all:on` history-hydration toggle pill.
    - `SearchAiModeAdapter`: scrolls `window`, discovers turns via `div[data-scope-id="turn"]`, strips the `"AI Mode reply for "` prefix from the turn heading for previews, skips `/^You sent:/i` alongside `/^AI Mode reply/i` in `extractSearchAiSections()`, excludes `[data-container-id="rhs-col"]`, and offsets the rail (`top: 132px`, `z-index: 2000`) clear of the sticky Search header.
  - **Scroll Hot-Path Discipline:** Turn offsets are measured in a single batched read pass on debounced mutations, `ResizeObserver`, and `data-wf-hide-rhs` attribute changes; the passive `scroll` listener only updates the viewport handle, active capsule, and rail footer `N/M` counter from cached offsets inside `requestAnimationFrame` (and dismisses any open hover popover on scroll).
  - **History Hydration (`v0.1.3`):** Persisted `all:on` (`wf:chat-nav:load-all`, default `false`) auto-hydrates on load and SPA thread switches (once per `pathname + search`), cancels any in-flight hydration if the route changes, and restores reading position by distance-from-bottom (`scrollHeight - scrollTop`) rather than raw `scrollTop` so prepended turns don't displace the viewport.
  - **UX & Shared Status Bar:** Top/bottom jump chevrons, compact `N/M` rail footer counter (`28px` rail width, popover `right: 34px`), click-and-drag handle scrubbing, click-to-jump track, and left-popping hover popover listing `#N/M` + turn preview plus up to 12 clickable `h2`/`h3` section links. Registers conditional `nav:on` / `nav:off` plus Gemini-only `all:off` / `all:loading...` / `all:on` pills whenever `>= 2` turns exist.

## Other Artifacts & Repo Hygiene

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Active standalone helper; injects a `⬇ Save <filename>` button on `text/plain` inline responses in Safari.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Superseded by `uai-ai-chat-navigator.user.js`; previously mismatched `README.md` (`0.1.1`). Queued for retirement/removal.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Previously mismatched `README.md` (`0.1.2`). Contains malformed `domain("://google.com")` and truncated `"https://jsdelivr.net"` `@font-face` URLs. Repair or remove before recommending install.

## Pending Queue & Unshipped Delta (Post-`197094c`, 2026-12-31)

### 1. `uai-ai-chat-navigator.user.js` **v0.1.4** (Next Up)

- **Hover balloon sizing & readability:**
  - `LAYOUT.MAX_PREVIEW_CHARS`: `92` -> `240`
  - `.popover`: `width: 276px` -> `360px`, `max-height: 280px` -> `380px`, `background: rgba(20, 20, 23, 0.96)` -> `#141417` (opaque to prevent page-text bleed-through / Dark Reader translucency)
  - `.pop-title`: `-webkit-line-clamp: 2` -> `5`
  - `.pop-sections`: `max-height: 196px` -> `240px`
- **Pill labels:**
  - `nav:on` / `nav:off` -> `Navigator` (status dot communicates on/off state)
  - History pill UX decision pending: `Full chat` / `Recent` (persisted toggle, `Loading…` while stepping) vs. one-shot "Load full chat" action. Note why `all:off` confused users on a 26-turn thread: the pill reports the `wf:chat-nav:load-all` preference flag, not whether the DOM already contains the full chat.
- **Click & active-turn bug fixes (observed at turn 26):**
  1. Resolve `state.turns[i]?.el` dynamically inside dot and popover click handlers instead of closing over `turn.el` — `sync()` skips rebuilding dots when count/preview match, so Angular in-place swaps leave stale detached nodes and `scrollToElement()` silently returns on `!el.isConnected`.
  2. In `updateScrollUI()`, snap `active` to `state.turns.length - 1` when `m.scrollTop >= maxScroll - 4` (and `0` near top) so short final turns starting inside the bottom ~68% of the viewport don't stay stuck on `N-1/N` under `ACTIVE_VIEWPORT_RATIO: 0.32`.

### 2. Later Queue

- Optional neutral external code review (Carbon agent) covering `uai-ai-chat-enter-guard.user.js`, `uai-ai-chat-declutter.user.js`, and `uai-ai-chat-navigator.user.js`.
- Repo hygiene: retire `scripts/uai-search-ai-studio-ux.user.js` and fix/remove `styles/uai-search-ai-lite.user.css`.
- Optional (only if long-chat lag returns): standalone attribute-driven turn folding (`data-wf-folded="1"` + CSS `display: none` on completed replies `1..N-2`, prompts visible, `fold:on`/`fold:off` pill, auto-unfold on navigator click).

## Recent Commit Lineage (`main`)

- `1041b58` — Enter Key Guard `0.3.0` (verified Gemini, Search AI Mode, Gemini Notebook)
- `f68c9ed` — RHS Toggle `0.1.1` (full `924px` lane + 5-track dock)
- `09b7db8` — Navigator `0.1.0` (initial proportional Shadow DOM rail)
- `08bb030` — Navigator `0.1.1` (Search AI Mode `top: 132px` / `z-index: 2000`, `You sent:` filter, `N/M` counters, `getMountInfo()` parity)
- `3136631` — Navigator `0.1.2` (clean `nav` pill + separate Gemini `all` history-hydration pill)
- `24b2b79` — Atomic local `git mv` prefix rename (`uai-*` files, `UAI ` `@name`s; comments intact)
- `06fec2a` — Atomic local `git mv` rename (`uai-search-ai-rhs-toggle` -> `uai-ai-chat-declutter`)
- `197094c` — Titles/URLs aligned (`0.3.1` / `0.1.2` / `0.1.3`) + hydration route/distance-from-bottom fixes, `tagComposerDock()` short-circuit, `composerSeen` route reset

## Agent Workflow & Token Hygiene

- **Lean session boot:** Start new coding threads with this `AGENTS.md` plus a short unshipped delta — avoid broad `git log` dumps or attaching unstripped chat transcripts with images/tool payloads.
- **Cold-storage retrieval:** Historical decisions and selector discoveries live in archived chats rather than active context; pull only targeted snippets when explaining *why* a workaround exists.
- **Renames & bulk edits:** GitHub MCP `push_files` cannot delete files, `delete_file` splits deletions into separate commits (breaking `git log --follow` rename tracking), and re-emitting large scripts via `push_files` risks silently dropping comments. Perform file renames (`git mv`) and mechanical `sed` replacements in a local clone, reserving MCP for targeted updates and docs.
