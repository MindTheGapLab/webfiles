# AGENTS.md — `MindTheGapLab/webfiles`

Repository guidelines for AI coding agents and maintainers working on userstyles, userscripts, and static filter lists in `MindTheGapLab/webfiles`.

## Repository Layout

- `styles/` — Stylus / wBlock `.user.css` stylesheets (`@-moz-document` blocks)
- `scripts/` — Violentmonkey / Userscripts / wBlock `.user.js` scripts
- `filters/` — Static content-blocker filter lists (uBlock Origin / wBlock syntax)
- `README.md` — Artifact index with versions and raw install URLs

## Versioning & Commit Conventions

- **SemVer in Metadata & History:** Bump `@version` inside the `==UserStyle==` or `==UserScript==` header on every functional change and commit each version bump sequentially (`0.1.0` -> `0.1.1` -> `0.2.0`).
- **Conventional Commits:** Prefix commit messages with `feat(styles):`, `fix(styles):`, `feat(scripts):`, `fix(scripts):`, `chore(filters):`, or `docs(webfiles):`.
- **Sync `README.md`:** Whenever adding a file or bumping `@version`, update the artifact table in `README.md` in the same or immediately following commit.
- **Changelog Policy:** No separate `CHANGELOG.md` during `0.x` iteration; rely on sequential git commits and the active status section below until `1.0.0`.

## Safari / WebKit & Composer Safety Rules

1. **No Global Wildcard Resets (`*`):** Never apply `backdrop-filter: none`, `transition: none`, or `box-shadow: none` to `*`. Global resets break sticky bottom composers, modals, and Send buttons on mobile Safari (`google.com` and `gemini.google.com`).
2. **Scope `content-visibility: auto` Strictly:** Apply `content-visibility: auto` only to static rendered blocks (`pre`, `table`). Never apply it to `form`, `textarea`, `[contenteditable]`, `model-response`, or `user-query` containers.
3. **Font Delivery for iOS WebKit:** Local Fontcase fonts can be blocked by Safari fingerprinting sandboxing. Declare remote `@font-face` WOFF2 rules (`400` and `700`, `normal` and `oblique`) for `IosevkaWeb` via jsDelivr Fontsource and set `font-variant-ligatures: none !important` on code blocks (`pre`, `code`) without touching inputs.
4. **DOM Observers in Userscripts:** Keep `MutationObserver` callbacks debounced and read-only toward `form`, `textarea`, and `[contenteditable]` nodes.
5. **Required Metadata Headers:** Every `.user.css` and `.user.js` file must declare `@author`, `@homepageURL`, `@updateURL`, and `@downloadURL`.
6. **Trusted Types Safety on Google Properties:** Never use `innerHTML` or string-evaluated injection on `google.com` / `gemini.google.com`. Build all UI with `document.createElement`, `textContent`, and `append`.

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

### Current Status & Open Follow-Ups (Handoff)

- **Working (`v0.3.1`):** Full desktop lineup covered under one unified `Cmd+Enter` (macOS) / `Ctrl+Enter` (non-macOS) send chord across Gemini, Google Search AI Mode, Gemini Notebook (userscript), plus Antigravity and AI Studio (native settings). `v0.3.1` resets `state.composerSeen` on non-chat route transitions and standardizes "Enter Key Guard" naming.
- **Deferred — Mobile iOS edge cases:** Orion iOS Violentmonkey instability and Safari hydrated-thread pill collapse remain deprioritized while using native iOS apps on phone.

## Companion Project: UAI AI Chat Declutter — `scripts/uai-ai-chat-declutter.user.js` (v0.1.2)

- **Objective:** General AI chat HUD/chrome declutterer. Currently hides Google Search AI Mode's `320px` right-hand sources rail (`[data-container-id="rhs-col"]`) by default without deleting DOM nodes, expands the center response/header lanes and active composer dock to full width (`924px`), and exposes a one-click `rhs:off` / `rhs:on` toggle pill in the shared `#wf-status-bar-host` Shadow DOM bar whenever an RHS rail exists.
- **Implementation Notes:**
  - Uses pure attribute selectors (`html[data-wf-hide-rhs="1"]` + `data-wf-has-rhs="1"` + `data-wf-rhs-wrap` / `data-wf-rhs-wide` / `data-wf-rhs-dock` stamped in a read-then-write pass) instead of `:has()` chains so streaming mutations stay fast on long chats.
  - **Secondary `708px` cap & 5-track dock grid:** Even after lifting `calc(100% - 320px)`, `pWvJNd` / `ilZyRc` stayed at `708px` (`flex: 0 0 auto` + inner `mZJni` `max-width: 708px`), while the fixed bottom composer dock (`y4VEUd`) uses a 5-track grid (`84px 604px 60px 260px 20px`) with `t0ITR` capped at `728px` (`mr: -20px`). Filters out empty `w: 0` spacer siblings before stamping `data-wf-rhs-wide`, applies `width: 100%; max-width: 100%; flex: 1 1 0%; min-width: 0` plus `> div { max-width: 100% }` (gated on `[data-wf-has-rhs="1"]` as of `v0.1.2`), and widens the fixed 5-track composer dock (`grid-column: 2 / -2; width: 100%; margin-right: 0`) only while `[data-container-id="rhs-col"]` is present so new-thread views remain untouched.
  - `v0.1.2` short-circuits `tagComposerDock()` when the active plate is already inside `[data-wf-rhs-dock="1"]`, eliminating redundant `getComputedStyle()` ancestor walks during streaming.
  - Shares `window.__wfStatusBar` cleanly with `uai-ai-chat-enter-guard.user.js` regardless of script load order, with full standalone fallback if installed alone.
  - Persists state in `localStorage` under `wf:search-ai:hide-rhs` (default `true` = hidden).

## Companion Project: UAI AI Chat Navigator (Minimap) — `scripts/uai-ai-chat-navigator.user.js` (v0.1.3)

- **Objective:** Replicate Google AI Studio's proportional right-edge minimap scrollbar (`ms-items-scrollbar` style) for Gemini and Google Search AI Mode with zero mutations to Angular or Wiz DOM trees.
- **Implementation Notes:**
  - **Adapters:**
    - `GeminiAdapter`: scrolls `infinite-scroller[data-test-id="chat-history-container"]`, discovers turns via `user-query` (and sibling `model-response` for `h2`/`h3` section headings), aligns the rail to the scroller's right edge so Canvas / side panels stay unobstructed, matches `enter-guard`'s `.input-glow-anchor` status-bar mount fallback, and enables the separate `all:off` / `all:loading...` / `all:on` history-hydration toggle pill.
    - `SearchAiModeAdapter`: scrolls `window`, discovers turns via `div[data-scope-id="turn"]`, strips the `"AI Mode reply for "` prefix from the turn heading for previews, skips `/^You sent:/i` alongside `/^AI Mode reply/i` in `extractSearchAiSections()`, excludes `[data-container-id="rhs-col"]`, and offsets the rail (`top: 132px`, `z-index: 2000`) clear of the sticky Search header.
  - **Scroll Hot-Path Discipline:** Turn offsets are measured in a single batched read pass on debounced mutations, `ResizeObserver`, and `data-wf-hide-rhs` attribute changes; the passive `scroll` listener only updates the viewport handle, active capsule, and rail footer `N/M` counter from cached offsets inside `requestAnimationFrame` (and dismisses any open hover popover on scroll).
  - **History Hydration (`v0.1.3`):** Persisted `all:on` (`wf:chat-nav:load-all`, default `false`) now auto-hydrates on load and SPA thread switches (once per `pathname + search`), cancels any in-flight hydration if the route changes, and restores reading position by distance-from-bottom (`scrollHeight - scrollTop`) rather than raw `scrollTop` so prepended turns don't displace the viewport.
  - **UX & Shared Status Bar:** Includes top/bottom jump chevrons, a compact `N/M` rail footer counter (`28px` rail width, popover `right: 34px`), click-and-drag handle scrubbing, click-to-jump track, and a left-popping hover popover listing `#N/M` + turn preview plus up to 12 clickable `h2`/`h3` section links. Registers a conditional `nav:on` / `nav:off` pill plus the Gemini-only `all:off` / `all:loading...` / `all:on` toggle pill in `window.__wfStatusBar` whenever `>= 2` turns exist.
