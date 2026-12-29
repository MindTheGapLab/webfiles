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

## Active Project: `scripts/ai-chat-enter-guard.user.js` (v0.2.7)

### What, Why, Where, How

- **Objective:** Standardized desktop-first chat Enter guard (`Enter` / `Shift+Enter` = newline, `Ctrl+Enter` = send, stray modified Enter chords blocked) with IME grace handling (`80ms`), popup/mention-menu awareness, streaming/busy feedback, and a clickable Shadow DOM status pill.
- **Target Sequence (Desktop-First):** `Gemini` (solid) -> `Google Search AI Mode` (verifying `BELOW_OVERLAY`) -> `Agy` -> `NotebookLM` -> `AI Studio`. Mobile iOS is deprioritized in favor of native iOS apps (`Enter` = send on phone vs. guarded on desktop physical keyboards).
- **Architecture (5 Pillars in one file):**
  1. `META`, `KEY`, `TIMING`, `LAYOUT`, `MOUNT_MODE`, `HOST_STYLE`, `COPY`, `STATUS_BAR_CSS`, `DEBUG_HUD_CSS`
  2. `InputClassifier`, `Storage`, `DomUtils` (including `inspectNode`, `inspectAncestors`, and `probeComposers`)
  3. `getOrCreateStatusBar` (shared `#wf-status-bar-host` Shadow DOM container; click toggles guard, right-click or ~600ms long-press toggles debug HUD)
  4. Site adapters: `GeminiAdapter` and `SearchAiModeAdapter`
  5. Guard, 6s missing-composer watchdog, and opt-in top-viewport `DebugHUD` (`#wf-enter-guard-debug-host`, toggled via pill right-click/long-press only — no URL hash triggers; persists in `localStorage` under `wf:enter-guard:debug`; includes `Sync`, `3s` delayed frozen capture, `Copy` JSON, `Off`, and debug-only `ResizeObserver` + focus/mount/keydown traces)
- **Mount Strategy & Lessons Learned:**
  - **Gemini:** `personal-curation-document-editor-input` (`FLOW`) -> `hallucination-disclaimer` (`OVERLAY`, hiding `.capabilities-disclaimer` via `visibility: hidden` so slot height stays intact) -> `input-container` / `.input-glow-anchor` / `input-area-v2` (`FLOW`).
  - **Google Search AI Mode:** `BELOW_OVERLAY` (`position: absolute; left: 0; right: 0; top: 100%; margin-top: 1px; height: 32px`) anchored on `plate` (`div.AgWCw` inside `div[data-xid="aim-mars-input-plate"]`). `plate` carries `position: relative`, `overflow: visible`, and `margin-bottom: 34px` inside a `142px` bottom-docked container (`gapBtm: 34`), so hanging out-of-flow below `plate` lands cleanly inside the existing `34px` margin with zero added flow height and no transcript bleed-through. Do **not** append an in-flow bar into `plate.parentElement`.
  - **Avoid `isVisible()` / rect checks in `getStatusBarMount()`:** In `v0.2.4`, gating mount targets on `getBoundingClientRect()` caused Angular custom elements (`hallucination-disclaimer`, `input-container`) to fail mount resolution and hide the pill completely. Always use `DomUtils.isLayoutBox()` for mount selection and rely on the Debug HUD diagnostics to inspect collapsed containers.
  - **Do not add `@inject-into auto`:** Tested in `v0.2.3` for Orion Violentmonkey on Google Search; it was a no-op (global default is already `auto`) and was reverted in `v0.2.4`.
  - **No URL hash triggers:** `#wf-debug=1` / `#wf-debug=0` was removed in `v0.2.6`; keep debug toggling strictly on the pill (right-click or long-press) and HUD **Off** button.

### Current Status & Open Follow-Ups (Handoff)

- **Working:** Keyboard guard (`Enter` = newline, `Ctrl+Enter` = send) and Gemini desktop mounting are solid across macOS Crest (Violentmonkey) and Safari (wBlock). Search AI Mode `v0.2.7` moves the pill into the `34px` bottom margin below the input plate via `BELOW_OVERLAY`.
- **Open #1 — Verify Search AI Mode `v0.2.7` across Crest & Safari:** Confirm the pill sits cleanly beneath the rounded composer on both the centered new-thread view and bottom-docked active threads (single-line and multi-line) with no clipping or bleed-through; once verified, move on to the `Agy` adapter.
- **Open #2 — Logged-out Gemini splash pill (low priority, deferred):** Signed-out Gemini interstitial screens can still show the pill if `composerSeen` was previously latched; defer until desktop adapters are settled.
- **Open #3 — Mobile iOS edge cases (deprioritized):** Orion iOS Violentmonkey instability and Safari hydrated-thread pill collapse are deferred while focusing on desktop browsers (`Gemini -> Search AI Mode -> Agy -> NotebookLM -> AI Studio`).
