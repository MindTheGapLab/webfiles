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

## Shared Runtime Contract (`#wf-status-bar-host` & `window.__wfStatusBar`)

All core `uai-ai-chat-*` scripts share one Shadow DOM pill bar without external dependencies:

| Script | Global Key | Pill ID(s) | `localStorage` Key(s) & Default | Root / DOM Attrs or Hosts |
| :--- | :--- | :--- | :--- | :--- |
| `uai-ai-chat-enter-guard.user.js` | `__wfEnterGuard` | `enter-guard` | `wf:enter-guard:enabled` (`true`), `wf:enter-guard:debug` (`false`) | `#wf-status-bar-host`, `#wf-enter-guard-debug-host` |
| `uai-ai-chat-declutter.user.js` | `__wfSearchAiRhsToggle` | `rhs-toggle` (Search AI Mode only) | `wf:search-ai:hide-rhs` (`true`) | `html[data-wf-hide-rhs]`, `html[data-wf-has-rhs]`, `data-wf-rhs-wrap` / `wide` / `dock`, `#wf-gemini-zero-state-declutter` |
| `uai-ai-chat-navigator.user.js` | `__wfChatNavigator` | `chat-nav`, `chat-nav-all` | `wf:chat-nav:enabled` (`true`) | `#wf-chat-nav-host` |
| `uai-ai-chat-usage.user.js` | `__wfChatUsage` | `chat-usage` (Gemini only) | `wf:chat-usage:cache:<acct>` (5m TTL JSON) | uses shared `#wf-status-bar-host` |

- **Load-order caveat & self-healing CSS:** `window.__wfStatusBar.setMountResolver()` keeps the first registered resolver. All status-bar scripts share `getMountInfo()` parity and `.input-glow-anchor` (Gemini) / `BELOW_OVERLAY` plate (Search AI Mode) mount targets. Companion scripts (`navigator 0.1.6`, `declutter 0.1.6`, `usage 0.1.3`) inject one-time `#wf-pill-nowrap-patch` (`flex-wrap: nowrap; white-space: nowrap; flex-shrink: 0`) and `#wf-pill-mobile-patch` (`@media (max-width: 600px), (pointer: coarse)` compact pills + horizontal pan) styles into an existing `#wf-status-bar-host` ShadowRoot so pills stay single-line and pannable even if an older `enter-guard` owns the bar. On Gemini, `uai-ai-chat-declutter.user.js` runs silently without touching `window.__wfStatusBar`.
- **Shared Gemini Stop-Button Selector:** `gem-icon-button.send-button.stop, button[aria-label="Stop response"], mat-icon[fonticon="stop"]` (verified against live Gemini DOM; reused across `navigator`, `usage`, and future `enter-guard` heartbeat).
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
  - **Status (`v0.3.1`):** Verified across Crest (Violentmonkey) and Safari (wBlock). Resets `state.composerSeen = false` when leaving a chat route to prevent stale latched pills on non-chat/interstitial screens. Mobile iOS edge cases remain deprioritized. Note: next local bump (`0.3.2`) should mirror `white-space: nowrap; flex-shrink: 0;` + mobile horizontal-pan `@media` in `STATUS_BAR_CSS` (already self-healed at runtime by companion scripts).

## Companion Project: UAI AI Chat Declutter — `scripts/uai-ai-chat-declutter.user.js` (v0.1.6)

- **Core Doctrine ("So Spoke The Declutter"):** **What is collapsible starts collapsed by default.** New UI noise (expanded previews, thinking panels, tall code blocks, completed turns) belongs in this script rather than `navigator`, implemented non-destructively (clicking native framework collapse controls or using pure `data-wf-*` attribute + CSS rules without injecting foreign sibling DOM nodes into Angular/Wiz trees) while always honoring manual user re-opens.
- **Gemini (`v0.1.3`+, silent rule engine + `v0.1.5` zero-state CSS):**
  - Injects `#wf-gemini-zero-state-declutter` at `document-start` to hide the zero-state hero greeting (`div.top-section-container.visible-primary-message.lm-centered`) and composer-guarded suggested actions (`div.modular-zero-state-container:nth-of-type(2):not(:has(input-area-v2, rich-textarea, [contenteditable="true"]))`).
  - Scoped to allowlisted Gemini chat routes (`GEMINI_ROUTE_RE`); does not touch `#wf-status-bar-host` or Search AI Mode root attributes.
  - Uses a `GEMINI_COLLAPSE_RULES` registry, starting with `inline-canvas-preview` (`immersive-entry-chip` -> `inline-preview` -> native `gem-icon-button[fonticonname="close"] button` / `button[aria-label="Close"]`) so Angular itself swaps expanded previews down to compact `gem-processing-card` (`Open` button).
  - Tracks handled/user-clicked hosts in a `WeakSet` (`handledHosts`) plus a capture-phase trusted `click` listener so manually opened cards stay open. Skips actively streaming previews (`[aria-busy="true"]`) and observes `aria-busy` attribute flips so cards fold cleanly once streaming ends, preserving composer focus (`preventScroll: true`) if the user is typing.
- **Google Search AI Mode (`v0.1.2`+, RHS rail & full-width lane):**
  - Hides `[data-container-id="rhs-col"]` by default without deleting DOM nodes, expands the center response/header lanes and active composer dock to full width (`924px`), and exposes a one-click `Declutter` toggle pill in `#wf-status-bar-host` whenever an RHS rail exists.
  - Uses pure attribute selectors (`html[data-wf-hide-rhs="1"]` + `data-wf-has-rhs="1"` + `data-wf-rhs-wrap` / `data-wf-rhs-wide` / `data-wf-rhs-dock` stamped in a read-then-write pass) instead of `:has()` chains so streaming mutations stay fast on long chats.
  - **Secondary `708px` cap & 5-track dock grid:** Filters out empty `w: 0` spacer siblings before stamping `data-wf-rhs-wide`, applies `width: 100%; max-width: 100%; flex: 1 1 0%; min-width: 0` plus `> div { max-width: 100% }` (gated on `[data-wf-has-rhs="1"]`), and widens the fixed 5-track composer dock (`grid-column: 2 / -2; width: 100%; margin-right: 0`) only while `[data-container-id="rhs-col"]` is present so new-thread views remain untouched. `tagComposerDock()` short-circuits when `plate.closest('[data-wf-rhs-dock="1"]')` already matches.
  - Persists state in `localStorage` under `wf:search-ai:hide-rhs` (default `true` = hidden).

## Companion Project: UAI AI Chat Navigator (Minimap) — `scripts/uai-ai-chat-navigator.user.js` (v0.1.6)

- **Objective:** Replicate Google AI Studio's proportional right-edge minimap scrollbar (`ms-items-scrollbar` style) for Gemini and Google Search AI Mode with zero mutations to Angular or Wiz DOM trees.
- **Implementation Notes:**
  - **Adapters:**
    - `GeminiAdapter`: scrolls `infinite-scroller[data-test-id="chat-history-container"]`, discovers turns via `user-query` (and sibling `model-response` for `h2`/`h3` section headings), aligns the rail to the scroller's right edge with scrollbar-aware horizontal inset (`Math.max(18, (scroller.offsetWidth - scroller.clientWidth) + 14)`) and expanded vertical span (`top: 52px`, `bottom: 44px`), collapses to a `24px` compact rail at `right: 2px` on `<= 600px` viewports with dynamic bottom clearance above `input-container, input-area-v2`, matches `enter-guard`'s `.input-glow-anchor` status-bar mount fallback, and enables the one-shot history trigger pill.
    - `SearchAiModeAdapter`: scrolls `window`, discovers turns via `div[data-scope-id="turn"]`, strips the `"AI Mode reply for "` prefix from the turn heading for previews, skips `/^You sent:/i` alongside `/^AI Mode reply/i` in `extractSearchAiSections()`, excludes `[data-container-id="rhs-col"]`, and offsets the rail (`top: 132px`, `bottom: 44px`, `z-index: 2000`, scrollbar-aware right inset, `24px` compact mobile mode) clear of the sticky Search header and native scrollbar.
  - **Scroll Hot-Path & Active-Turn Discipline (`v0.1.4`+):** Turn offsets are measured in a single batched read pass on debounced mutations, `ResizeObserver`, and `data-wf-hide-rhs` attribute changes; the passive `scroll` listener only updates the viewport handle, active capsule, and rail footer `N/M` counter from cached offsets inside `requestAnimationFrame` (dismissing open hover popovers on scroll). Snaps `active` to `turns.length - 1` within `4px` of `maxScroll` (and `0` within `4px` of top) so short final turns never stick on `N-1/N`. Dot/popover click handlers resolve elements dynamically via `resolveTurnElement(index)` (falling back to a fresh DOM query if Angular swapped a `user-query` node in place).
  - **One-Shot History Hydration (`v0.1.6`):** Per-route manual trigger (`Load full chat` -> `Loading…` -> `Full chat`, resetting on route change). Captures `savedWasAtBottom` and `savedDistFromBottom` when clicked, steps upward until `1950ms` idle or `40` steps, and restores cleanly to bottom (if started near bottom) or exact distance-from-bottom. Once settled (`data-state="ok"`), regular left-click is inert (`cursor: default`); Shift+click or right-click/long-press force-rechecks. Disabled (`aria-disabled="true"`, dimmed, `cursor: not-allowed`) whenever Gemini is actively streaming (`GEMINI_STOP_SEL`).
  - **Trackpad Ergonomics & Hover Popover (`v0.1.5`+):** Expanded desktop rail width to `36px` (popover `right: 42px`), widened `.item` hit targets to `36×22px` with `8×12px` capsules (`10×15px` hover, `10×16px` active), `24px` chevrons, and `8px`/`10px` drag handle. Opaque `#141417` hover card (`360px` wide, `max-height: 380px`, `240`-char preview clamped to 5 lines, `max-height: 240px` section list with up to 12 clickable `h2`/`h3` links). Registers conditional `Navigator` (green/gray dot) plus Gemini-only `Load full chat` / `Loading…` / `Full chat` pills whenever `>= 2` turns exist.

## Companion Project: UAI AI Chat Usage Limits — `scripts/uai-ai-chat-usage.user.js` (v0.1.3)

- **Objective:** Display a compact split `5h | 7d` quota status pill with relative reset countdowns inside `#wf-status-bar-host` on Gemini chat routes without navigating away to `/usage`.
- **Transport & Parsing:**
  - Uses same-origin `fetch('/usage', { credentials: 'same-origin' })` (preserving `/u/<n>` account prefix when present).
  - Gemini embeds the `UsagePageQuery` initial JSON directly inside `/usage`'s HTML (`"poolType":"GXU_FIVE_HOURLY"` and `"poolType":"GXU_WEEKLY"` with decimal `percentageUsed` and ISO `gxu.windowRefreshesAt`), avoiding CSRF tokens, protobuf decoding, and rotating Relay persisted-query hashes.
  - Uses bounded brace-matching (`indexOf` + `JSON.parse`, zero regex backtracking) and skips secondary extra-usage fragments that lack `percentageUsed`.
- **Visuals, Caching & Triggers (`v0.1.3`):**
  - Injects `#wf-usage-pill-style` into `#wf-status-bar-host` and inserts `.wf-u-wrap` before `.txt` (preserving `.txt` as `lastElementChild`). Overrides the outer `.pill[data-wf-usage-split="1"]` background/border/color back to neutral `--wf-bg`/`--wf-border`/`--wf-fg` so `data-state="warn"`/`busy` never bleeds red or amber onto the healthy half. Each segment (`5h`, `7d`) renders its own translucent progress fill, text tint (`mid`/`high`/`crit`), `2px` bottom traffic-light bar (`<60%` green, `60–79%` amber, `80–94%` orange, `>=95%` red), and static relative reset countdown (`in 2h15m`, `in 5d10h`, or `due` once elapsed).
  - Multi-tab `localStorage` cache (`wf:chat-usage:cache:<acct>`, 5-minute TTL) synced across tabs via `window` `storage` events.
  - Fetches lazily (`1400ms` after boot if stale), automatically when `isResetDue(snap)` detects an elapsed `resetsAtMs` (30s `RESET_REFETCH_COOLDOWN_MS` prevents hammering `/usage` during backend rollover lag), after a streamed reply finishes (using verified `GEMINI_STOP_SEL`, 90s cooldown), on tab visibility return if stale or reset-due, and on pill click (3s manual debounce). Shift+click or right-click/long-press opens `/usage` in a new tab.
  - Fails closed with 10-minute backoff if `/usage` lacks quota pools.

## Other Artifacts & Repo Hygiene

- **`scripts/uai-raw-file-saver.user.js` (`0.1.1`):** Active standalone helper; injects a `⬇ Save <filename>` button on `text/plain` inline responses in Safari.
- **`scripts/uai-search-ai-studio-ux.user.js` (`0.1.2`, Legacy):** Superseded by `uai-ai-chat-navigator.user.js` and `uai-ai-chat-declutter.user.js`; mutates framework DOM with `el.before(bar)`. Queued for retirement/removal.
- **`styles/uai-search-ai-lite.user.css` (`0.1.3`, Broken):** Contains malformed `domain("://google.com")` and truncated `"https://jsdelivr.net"` `@font-face` URLs. Repair or remove before recommending install.

## Pending Queue

- Search AI Mode Navigator right-edge positioning fix (Task A: measure content lane & composer plate bottom clearance, coordinate clean right gutter via root attribute).
- Non-destructive zero-DOM-injection default-folded code blocks (Task C).
- Streaming heartbeat & silent-hang detector in `enter-guard` (Task D).
- Mirror `white-space: nowrap; flex-shrink: 0;` + mobile horizontal-pan `@media` directly into `uai-ai-chat-enter-guard.user.js` (`0.3.2`) locally on `srv1855396` (runtime-patched in the meantime by companion scripts).
- Optional Search AI Mode `Export` pill integration with `MindTheGapLab/google-ai-canvas-exporter` (`mtgl.3` hooks: `dataset.gceReady` + `suppressFab: true` on `gce:open`).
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

## Agent Workflow & Token Hygiene

- **Lean session boot:** Start new coding threads with this `AGENTS.md` plus a short unshipped delta — avoid broad `git log` dumps or attaching unstripped chat transcripts with images/tool payloads.
- **Cold-storage retrieval:** Historical decisions and selector discoveries live in archived chats rather than active context; pull only targeted snippets when explaining *why* a workaround exists.
- **Renames & bulk edits:** GitHub MCP `push_files` cannot delete files, `delete_file` splits deletions into separate commits (breaking `git log --follow` rename tracking), and re-emitting large scripts via `push_files` risks silently dropping comments. Perform file renames (`git mv`) and mechanical `sed` replacements in a local clone, reserving MCP for targeted updates and docs.
