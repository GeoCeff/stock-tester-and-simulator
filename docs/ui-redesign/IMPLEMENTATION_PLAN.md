# Implementation plan | bounded phases

Each phase produces a small reviewable diff, relevant tests, screenshots where visual, and a progress update. One phase per session is the default for usage efficiency. Do not commit automatically unless requested. Do not reset changes. Dependencies below are sequencing, not time estimates.

## Phase 0 — audit, baseline, reference mapping (no product changes)

- Inspect repo docs, package/lock files, Python config, launch commands, templates, stylesheet(s), scripts, state store, chart library, API routes, tests, broker configuration and safe fixture mechanism. Confirm current branch and existing changes. Do not read or log secret values.
- Run locally in an isolated non-transmitting environment; establish that broker requests are mocked/blocked, not merely that UI says PAPER. If impossible, static audit and document blocker, do not exercise execution controls.
- Capture 1440×900 and 1360×768 baseline, plus all five top workspaces and key ticket/DEMO states where possible. Record viewport, zoom, fixture, mode and date; redact private values. Run actual existing Python/Node commands, record exit codes/test counts and pre-existing failures.
- Inventory all DOM IDs, data attributes, input names, navigation targets, event delegation roots, handlers, keyboard shortcuts, fetch calls, storage keys, data fields, chart lifecycle, tests. Map each existing feature to its future location. Use a table with source file/line, ID, handler/state, target, test case. Count 21 analysis tabs, verify each route.
- Inspect official images and concept mockups; document observed reference patterns and what not to copy. Choose smallest technical approach: CSS first, markup reordering where required, targeted JS only. Identify unsupported metrics/actions and avoid inventing. Establish baseline test fixture.
- Write repo `DESIGN.md` and `UI_REDESIGN_PROGRESS.md`; Phase 0 gate: inventory and baseline evidence exist, safety boundary established or blocker recorded. No speculative code rewrite.

## Phase 1 — style foundation and app shell

- Add scoped tokens and consistent primitives for panel, tab, table, button, input, tooltip/status, focus, typography and scroll behavior. Replace conflicting styles incrementally. Maintain IDs and existing classes used by JS.
- Implement full-height responsive shell and panel primitives. Avoid global selector spillover to other routes. Use existing icon assets or text, no dependency bloat.
- Preserve existing DOM bindings; ensure dropdowns/menus are not clipped. Inspect 1440, 1360, 860px. Validate navigation and all existing buttons still wired (safe modes only). Gate: no new console errors, baseline features intact, token guide and screenshot updated.

## Phase 2 — top chrome and linked trade desk

- Implement toolbar, account totals, quote tape, selected symbol and market context; display source/timestamps only when available. Keep Pause/mode visible.
- Left watchlist/ideas; center chart and rankings. Align financial columns, add change % where supported or safely derive from real previous close with same session/data definition; preserve sorting. Audit selection as a single source of truth across all linked views; preserve existing fetch/refresh. Prevent stale responses from displaying wrong symbol if existing code supports request identity; flag unresolved backend race rather than expanding scope.
- Resize charts, add labels, verify real historical vs demo. No chart library swap unless justified. Gate: symbol selection via tape/list/rankings/keyboard, filter/Apply, chart range, overlays, crosshair, Load IBKR Bars in mocked environment; screenshots with full and empty watchlists.

## Phase 3 — ticket, verdict, risk and broker settings

- Map all existing actions and enabled/disabled conditions before moving controls. Preserve forms, event bindings, payloads and confirmation path. Implement layout and data formatting without changing strategy or risk semantics. Add optional preview-only controls only when supported and safe.
- Implement compact verdict/checklist, market gate, risk summary, settings and clear environment separation. Keep all risk and fee inputs accessible. Show actual fee estimates. Preserve current defaults and confirmation requirements. Do not change server code.
- Run safety-focused matrix first with mocked transmission; compare expected request payloads/blocked behavior to baseline; assert no external broker requests. Gate: existing execution/risk tests pass or baseline failures documented; no new live transmission path; screenshots of pass/reduce/reject, paused, paper/live-confirm locked and missing/stale quote states as applicable. If safety issue discovered stop phase and report rather than weakening gates.

## Phase 4 — research dock and all secondary workspaces

- Group 21 panels into five groups with current tab IDs, content and routes intact. Apply shared primitives, preserve all filters/chart functions and data. Implement Trade dock plus top-level Research, Backtests, Portfolio and Activity according to existing architecture. No new data requests just to fill visual space.
- Each panel: check loaded, empty, loading/error (where supported), long text, tables, controls, navigation back. Capture all 21 screenshots or a clearly indexed contact sheet plus key full-size screenshots. Gate: 21/21 verified, all workspaces accessible, no fake metrics, no broken actions.

## Phase 5 — responsive, accessibility, optional workspace polish

- Validate 1920×1080, 1440×900, 1360×768, 860×900 and 200% zoom; adjust local scroll, header wrap, right panel and dock. Focus View keeps essential risk/mode/Pause and path back. Verify keyboard and focus behavior, contrast and color-independent states. Check long ticker/large financial values, negative numbers, missing data.
- P2 only if stable: resize dividers, collapse panels, reset layout, safe local non-sensitive preferences with schema version and bounds. No stored orders, account data, permissions or live mode changes. If not feasible leave documented deferred. Gate: screenshots and interaction QA, no page-wide overflow, no hidden safety actions.

## Phase 6 — full QA, visual comparison and delivery

- Run actual Python and Node suites again, browser smoke/regression tests, and all acceptance cases. Compare baseline/current outputs and screenshots using identical fixture and viewport. Inspect screenshots for clipping, unreadable typography, table alignment, chart scaling and density. Compare to official references; use rubric and revise. Run static check on ID uniqueness and expected selector presence. Confirm no backend or unrelated modifications (`git diff --stat`, diff inspection).
- Deliver actual code, `DESIGN.md`, progress log, screenshot manifest, test report. Separate passed/failed/skipped/not run, explain why and baseline vs regression. Explicitly list unavailable metrics, deferred enhancements, any constraints not met. Do not claim readiness if safety tests fail. No real trading during QA.

## Handoff template (copy to repo UI_REDESIGN_PROGRESS.md)

```md
# UI redesign progress
- Branch / revision:
- Existing user changes (do not overwrite):
- Phase status: 0 [ ] 1 [ ] 2 [ ] 3 [ ] 4 [ ] 5 [ ] 6 [ ]
- Safe test mode / isolation proof:
- Reference images inspected (IDs):
- Files changed and reasons:
- Existing selectors/handlers preserved:
- Data or functionality unavailable:
- Decisions / spec deviations:
- Exact test commands, exit codes, counts:
- Baseline failures / new failures / skipped:
- Screenshots and fixtures:
- Next smallest task:
- Blockers / risks:
```
