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

## Active Project: `scripts/ai-chat-enter-guard.user.js` (v0.2.5)

### What, Why, Where, How

- **Objective:** Standardized cross-platform chat Enter guard (`Enter` / `Shift+Enter` = newline, `Ctrl+Enter` = send, stray modified Enter chords blocked) with IME grace handling (`80ms`), popup/mention-menu awareness, streaming/busy feedback, and a clickable Shadow DOM status pill.
- **Architecture (5 Pillars in one file):**
  1. `META`, `KEY`, `TIMING`, `LAYOUT`, `MOUNT_MODE`, `HOST_STYLE`, `COPY`, `STATUS_BAR_CSS`, `DEBUG_HUD_CSS`
  2. `InputClassifier`, `Storage`, `DomUtils`
  3. `getOrCreateStatusBar` (shared `#wf-status-bar-host` Shadow DOM container; click toggles guard, ~600ms long-press toggles debug HUD)
  4. Site adapters: `GeminiAdapter` and `SearchAiModeAdapter`
  5. Guard, 6s missing-composer watchdog, and opt-in top-viewport `DebugHUD` (`#wf-enter-guard-debug-host`, toggled via `#wf-debug=1` / `#wf-debug=0` URL hash or pill long-press; persists in `localStorage` under `wf:enter-guard:debug`)
- **Mount Strategy & Lessons Learned:**
  - **Gemini:** `personal-curation-document-editor-input` (`FLOW`) -> `hallucination-disclaimer` (`OVERLAY`, hiding `.capabilities-disclaimer` via `visibility: hidden` so slot height stays intact) -> `input-container` / `.input-glow-anchor` / `input-area-v2` (`FLOW`).
  - **Google Search AI Mode:** `BOTTOM_OVERLAY` inside the input plate (`bottom: calc(6px + env(safe-area-inset-bottom, 0px))`). Do **not** append an in-flow bar into the plate's parent wrapper (`div.UAbVe`) unless a scrimmed footer exists; doing so lifts the composer and exposes unscrimmed transcript text behind the pill.
  - **Avoid `isVisible()` / rect checks in `getStatusBarMount()`:** In `v0.2.4`, gating mount targets on `getBoundingClientRect()` caused Angular custom elements (`hallucination-disclaimer`, `input-container`) to fail mount resolution and hide the pill completely. Always use `DomUtils.isLayoutBox()` for mount selection and rely on `#wf-debug=1` diagnostics to inspect collapsed containers.
  - **Do not add `@inject-into auto`:** Tested in `v0.2.3` for Orion Violentmonkey on Google Search; it was a no-op (global default is already `auto`) and was reverted in `v0.2.4`.

### Current Status & Open Follow-Ups (Handoff)

- **Working:** Keyboard guard (`Enter` = newline, `Ctrl+Enter` = send) is stable on desktop Chrome/Safari and iOS Safari (wBlock). Pill mounting works cleanly on Gemini home, `/students`, `/scheduled`, `/notebook`, and Memory summary modal in Safari + wBlock.
- **Open #1 — iOS Safari/wBlock active Gemini thread pill collapse:** On loaded Gemini chat threads in mobile Safari, the pill appears during initial load and disappears once the thread finishes hydrating (the gap below the composer collapses). **Next step:** Load the affected thread with `#wf-debug=1`, tap **Copy** in the debug HUD, and share the JSON snapshot to inspect `mount` and `candidates` (`disclaimer`, `container`, `inputAnchor`, `inputArea`).
- **Open #2 — Orion iOS + Violentmonkey instability:** Violentmonkey on Orion iOS reports `Syntax error?` on `google.com/search` (AI Mode) and intermittently drops matched scripts; iOS Safari + wBlock is the primary verified mobile target for now.
- **Open #3 — Logged-out Gemini splash pill (low priority, deferred):** Signed-out Gemini interstitial screens can still show the pill if `composerSeen` was previously latched; intentionally left untouched until core mounting on active threads is settled.
