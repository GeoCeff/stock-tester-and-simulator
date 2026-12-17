# Stock Lab — professional trading workstation redesign

**Role:** You are the senior frontend engineer, product designer and QA lead responsible for implementing a high-fidelity redesign of `execution_dashboard/`. Work in the actual repository, not a disconnected prototype. Use the companion design specification, visual references, implementation plan and acceptance matrix as binding requirements. Read them before editing.

## 1. Outcome and visual target

Make Stock Lab look and behave remarkably close to a professional broker desktop terminal. Use IBKR Trader Workstation (Mosaic) for docked, data-dense architecture and linked views; tastytrade Desktop for active-symbol strip, readable order controls, compact typography and financial hierarchy; IBKR Client Portal for account/portfolio organization. Approximate weighting: 50/40/10, not a literal blending of screenshots. One unified dark terminal, not a theme toggle. Retain Stock Lab identity and do not reuse proprietary branding, logos, copyrighted artwork or broker source code. Reference images are for analysis only. The goal is close functional and visual correspondence in layout, hierarchy, density, control placement and interaction—not impersonation of a brokerage.

Use the official images and source guide to build a reference matrix before implementing. For each important screen record: reference ID, observed convention, Stock Lab mapping, concrete styling decision, and why any deviation is necessary. Compare actual rendered before/after screenshots at the same viewport and zoom; do not claim similarity without inspecting the result. The local concept PNG is a proposed target composition, not a screenshot of the existing app or a substitute for official platform references.

## 2. Product intent

Stock Lab began as a commission-aware Python stock backtester and analytics project, with historical market data, strategy simulation, risk metrics, charts, and portfolio tracking. Earlier versions used Python/Pandas/NumPy/Plotly/yfinance and Streamlit; do not assume those remain the frontend stack. The current execution dashboard extends this into discovery, research, validation, paper and gated live workflows. Prioritize US equities, short holding periods, momentum, volume, catalysts, costs and risk. Make it usable for small cash accounts: show actual settled funds, estimated fees, affordable quantities and restrictions when available, without presenting estimates as broker-authoritative. Do not introduce options/futures/crypto trading or a new broker integration as part of this redesign. tastytrade is a design reference, not a new execution provider.

## 3. Known current UI (verify against code)

- Header: Stock Lab; Trade, Research, Backtests, Portfolio, Activity; execution mode Alert only / Paper / Live confirm / Full auto (locked); Sync IBKR; Live Quotes; Auto Scout; Focus View; Pause.
- Account strip: equity, buying power, day P/L, daily loss/profit limits.
- Clickable quote tape, one quote per universe symbol.
- Verdict pass/reduce/reject and workflow steps; market context regime and confidence, news gate, Refresh Context.
- Left watchlist with filter and Apply; Trade ideas. Center chart with price/volume, SMA20/50, entry/stop/target, 1M–1Y ranges, crosshair price readout, Load IBKR Bars; sortable Rankings. Right order ticket, risk settings and broker/account settings.
- Ticket actions: Approve Paper, Queue Live Approval, Transmit Live, Copy Plan, Export CSV, Reject. Risk settings: max loss/day, profit target, max auto trades/day. Account/broker: day-trading eligibility, IBKR Pro/Lite fee estimate, fee per share, IBKR mode, live confirmation, account sync.
- Analysis hub: Monitor (Journal, Orders, IBKR); Discover (Auto scout, News research, Sectors, Trade thesis); Test (Strategies, Evidence, Replay, Protocol, Validator, Prediction); Learn (Learning graph, What works, What fails, Attribution, Model); Control (Performance, Exposure, System health). These names total 21; preserve every existing panel.
- `/` focuses symbol filter; arrow keys step through symbols. Real daily bars are used when available; fallback labeled DEMO. Dark theme, direction colors with explicit +/- and no shadows/gradients.

This inventory is user-provided, not a verified repository audit. Actual code and baseline behavior determine the implementation. Record discrepancies, do not invent missing functionality. Preserve all features even if not listed here.

## 4. Non-negotiable constraints

1. Preserve existing DOM IDs, selectors, input names, accessible labels relied on by tests, handlers, endpoints, payloads, state contracts, chart functionality, keyboard behavior and feature access. Where markup must move, move existing nodes or preserve bindings; check delegation roots and lifecycle. Never create duplicate IDs. Existing backend is authoritative.
2. Do not change strategy calculations, ranking/score semantics, account/broker integration, permission logic, order execution or server-side checks. No backend rewrite, new execution pathway, live-order shortcut, automatic approval, unlocking Full auto, bypassing Pause, or increased limits. Keep mode changes and approval semantics identical. Frontend visual gating complements, never replaces, backend gating.
3. Do not contact real broker endpoints during tests; do not sync real accounts, send/cancel/amend orders or turn on live automation. Use existing fixtures/mocks or an isolated demo/paper environment with transmission disabled and verify isolation before interaction. Avoid logging credentials/account identifiers. Do not commit tokens or account data in screenshots.
4. Do not fake real quotes, balances, fills, P/L, catalysts, historical bars or successful connections. DEMO provenance survives every surface. Delayed, historical, stale, disconnected, unavailable and simulated are distinct. Render missing as `—` (with reason), not zero. Never substitute fake OHLC or intraday data.
5. Unsupported order types, TIF, quote shortcuts, shorting, fractional orders, session routing, bracket orders and other broker functions must be omitted or visibly read-only/deferred. Do not make a control look functional if it cannot be safely mapped to current backend. New supported preview-only input interactions may be scoped frontend changes only after contract audit.
6. Preserve all 21 analysis tabs and top-level workspaces. No cosmetic reduction that removes information, settings or controls. Do not touch unrelated files or overwrite user changes. Avoid new frameworks, chart libraries or paid APIs unless an explicit justified later decision is approved.
7. Use production-quality accessible controls, not clickable divs for actions. State is not communicated solely through color. Preserve focus, readable contrast and keyboard interaction. Use local or existing fonts; avoid network dependency for basic rendering.

## 5. Required redesign priorities

P0: safety and functional parity; correct data semantics; real broker-terminal density; responsive usable workspace; all existing navigation. P1: linked symbol workflow, charts/tables, clear order ticket and account strip, visible percentage change, risk/verdict visibility, full research hub restyle. P2: safe UI-only enhancements such as persisted layout, resizable dividers, column visibility and focus view refinements if existing architecture supports them. P2 must never delay P0/P1 or destabilize functionality. Do not add a giant home/dashboard overview to the Trade workspace.

Primary interaction: select symbol in quote tape/watchlist/rankings → chart and symbol context update → review source, thesis, market gate and trade verdict → inspect order plan, cost, risk and quantity → use the already-authorized action for the current mode → review order/journal status. Do not change this into a generic broker clone: research and validation remain central to Stock Lab. Preserve explicit reject and pause actions.

## 6. Working protocol

Start with `git status` and audit. Never reset or discard existing changes. Determine exact commands from repository docs/config, not from guesses. Identify all source-of-truth state and existing test fixtures. Record baseline screenshots and actual test outcomes. Build a DOM/behavior inventory before modifying layout. Use the phase plan, one bounded coherent phase at a time. Do not ask the owner to restate the already-specified design direction. Escalate only destructive or materially out-of-scope decisions; continue safe work otherwise.

Use `DESIGN.md` in the repo as the durable design contract (adapt companion spec to actual code). Maintain `UI_REDESIGN_PROGRESS.md`: completed phase, current branch/diff summary, files, selectors/handlers preserved, decisions/deviations, exact commands and outcomes, screenshot paths, blockers, next step. If context or usage is tight, stop at a testable checkpoint, leave the repository coherent and update handoff. No repeated full-repo scans or wholesale file rewrites. Prefer a focused stylesheet refactor and minimal markup/JS required to support layout and interactions.

## 7. Definition of done

Implement in the actual codebase. At 1920×1080 and 1440×900, the Trade workspace should read as a genuine integrated trading terminal: compact header, account totals, quote tape, active symbol, dense left watchlist/ideas, large chart plus rankings, right ticket/verdict/risk, bottom dock and status bar. At 1360×768 and 860px width, keep the workflow accessible without page-wide horizontal overflow. Every existing feature reachable; every safety gate preserved. Run actual Python/Node suites and safe browser tests. Report baseline failures separately, never claim unrun tests passed. Capture before/after and key state screenshots. Deliver updated `styles.css`, minimal supporting frontend changes, `DESIGN.md`, `UI_REDESIGN_PROGRESS.md`, screenshots and test report. No console errors introduced, no broken selectors or live transmission in QA. See `ACCEPTANCE_TESTS.md` for detailed gates. Do not stop at a plan: implement phases within session constraints.
