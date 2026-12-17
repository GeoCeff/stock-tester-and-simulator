# Design specification | Stock Lab workstation

## A. Desktop composition and exact geometry

Use full viewport application shell (`min-height: 100dvh` fallback 100vh); on desktop prefer a grid with `minmax(0,1fr)` workspace and fixed/compact top/bottom regions. Apply `min-width:0; min-height:0` to nested grid/flex children. Scroll panels internally, not the entire app. Avoid hiding overflow where it clips menus or focus. Allow document scrolling when zoom/height requires it. Native browser zoom must work.

![1440 desktop target](references/concepts/01-trade-1440.png)

| Region | 1440×900 target | Behavior |
|---|---:|---|
| Application toolbar | 40px | Logo text, tabs, operational controls, Pause always visible |
| Account totals | 60px | 5–7 aligned metrics; smaller labels and larger values |
| Quote tape | 28px | single row horizontal local scroll, clickable symbols |
| Selected symbol | 58px | price, change %, quote details, provenance |
| Main workspace | 482px nominal | expands with viewport, 6px gaps |
| Bottom dock | 195px nominal | grouped tabs and table/detail content, adjustable if feasible |
| Status bar | 25px | connection, mode, provenance, clock |

At 1440px use 6px outer gutters and 6px panel gaps; left 260px, center flexible (~814px), right 342px. At 1920px allow left 300–340px, right 350–400px, chart uses remaining width. At 1360px left ~235px, right ~310px; prioritize watchlist core columns; preserve chart readability. At 860px use a 2-column watchlist/chart layout when feasible or a single stacked workspace with a collapsible watchlist and persistent accessible ticket. Avoid fixed-position panels over controls. Header wraps to two rows; use overflow for noncritical actions only. Keep Pause, active mode, live state and any existing emergency controls visible. No page-wide horizontal scrollbar; individual tables may scroll. At 200% zoom switch to flow layout if needed.

Main workspace: left 65% watchlist / 35% trade ideas; center ~68% chart / 32% rankings; right ticket first then verdict and risk/settings; right panel content may scroll with sticky non-obscuring footer for actions where feasible. Risk summary must remain visible (account strip and compact ticket verdict), full settings reachable in same workspace. If 900px height cannot fit all order controls and settings, prioritize chart, active ticket and primary actions; put advanced fields/settings in clearly labeled expandable sections, not invisible or unreachable. Bottom dock defaults to Orders or existing monitor panel; preserve any default selection that is meaningful. No new empty dashboard cards.

## B. Design tokens and component grammar

Use CSS custom properties scoped to the dashboard. Adopt existing naming convention if necessary.

```css
:root {
  --sl-bg: #101214;
  --sl-panel: #191c1f;
  --sl-inset: #131619;
  --sl-toolbar: #202428;
  --sl-header: #24282d;
  --sl-border: #343a40;
  --sl-text: #e8ebef;
  --sl-muted: #aab2bd;
  --sl-dim: #87929f;
  --sl-blue: #579aff;
  --sl-blue-bg: #203b58;
  --sl-positive: #56cc91;
  --sl-negative: #ff747c;
  --sl-warning: #edb866;
  --sl-focus: #83b5ff;
  --sl-font: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  --sl-radius: 3px;
  --sl-gap: 6px;
  --sl-row: 26px;
  --sl-control: 30px;
}
```

No shadows, gradients, glossy surfaces, decorative graphics, giant cards, excessive rounding or pill overload. Use flat surfaces separated by 1px borders, minimal elevation through background differences. Reference TWS's tightly packed rows and tastytrade's compact, contrasting controls; avoid copying TWS's dated bevels, microscopic labels, or tastytrade's brand-red decoration. Buy is blue/green; sell is red; reserve solid red controls for live execution/destructive/stop semantics where existing behavior requires. Red negative values never imply a sell action. Green PASS never implies authorization. Use amber for warnings, stale quotes and demo provenance (with text).

Typography: base 12–13px, panel titles 12–13px semibold, table body 12px (11px only in exceptional dense columns), headers 11px medium; account values 21–24px; symbol 23–26px; primary quote 22–25px. Use tabular-nums and lining-nums on financial values, right-align numeric columns, left-align text, preserve a consistent decimal precision per column based on instrument/data rules. Monospace only where helpful for identifiers/logs. 4/6/8/12/16px spacing scale. Panel headers 28–32px, rows 24–28px, compact inputs/buttons 28–32px, primary CTA 32–36px. At narrow or touch view use larger targets. Avoid relying on title-only tooltips; provide accessible names and visible labels.

Table: sticky header; optional sticky symbol column if horizontal scroll; selected row uses dark blue fill and 2px leading accent; hover subtle neutral; keyboard focus clear and independent of selection. One row per entity, no cards. Sorting uses raw numeric values, not formatted strings; missing last for both directions, stable tie order; preserve any established sorting semantics where different. Mark active sort with arrow and `aria-sort`. Avoid row-jitter during refresh; keep stable columns and selection. Ellipsis for noncritical long text with accessible full text. No red/green-only signals.

## C. Header, account, quotes and context

Application bar: brand 14px semibold, Trade / Research / Backtests / Portfolio / Activity tabs with blue underline and selected state; operational controls right aligned. Group Mode, Sync IBKR, Live Quotes, Auto Scout, Focus View, Pause; preserve existing states/actions. Use text labels ON/OFF, locked, disconnected, pending, not just colored dots. Do not infer that turning quotes off pauses trading or that Pause cancels orders. Show actual semantics. Mode label always explicit; full auto remains locked. Account sync progress/error inline, no optimistic success. Pause must not become a hidden icon; if it already supports resume, preserve actual confirmation semantics.

Account strip: existing equity, buying power, day P/L, daily loss limit and profit target are mandatory. Add settled cash, excess liquidity, realized/unrealized or risk remaining only if provided or derived under an audited exact definition. Never equate settled cash with buying power. USD currency label; explicit account environment and timestamps. P/L format `+$12.34 (+1.25%)`, `−$12.34 (−1.25%)`, neutral ` $0.00 (0.00%)`; if denominator absent show only dollar value. Label limits vs realized metrics distinctly. Never hardcode current regulatory eligibility or fee rates; show authoritative existing flags/reasons, estimates and fee-plan source.

Quote tape: one symbol, last, signed change % if available; preserve universe selection. Horizontally scroll locally without marquee animation. A selected symbol must look selected across tape, watchlist, scanner. Quote strip: ticker/company, last, signed change $, signed change %, bid/ask, spread, volume and session/source/time if available. Add relative volume, high/low only when grounded. Use visual separators instead of individual cards. Bid/ask may fill a preview price only if supported and fresh; no order transmission.

Market context: small persistent header/dock strip: regime label + confidence (not return or probability unless defined), news gate, last refresh and Refresh Context. Preserve explanatory text via detail popover/panel. Do not imply a bearish confidence percentage predicts a price move. Keep gate status and stale warnings near ticket. Loading preserves old data with stale/timestamp label rather than clearing or fabricating.

## D. Watchlist, ideas and rankings

Watchlist toolbar: header + existing filter and Apply (keep actual behavior), clear input only if supported; `/` focuses filter. Core columns in narrow view: Symbol, Last, Chg %, optionally Chg $; extended columns behind local scroll/column preferences: Volume, RVOL, Bid, Ask, ATR %, Score/Signal only if available. No IV Rank unless supported options data exists. Watchlist click and arrow navigation update one authoritative selected symbol. Do not let sorting or updates accidentally change selected identity. Preserve focus on filter or input; arrow navigation should not steal caret or quantity control keys.

Trade ideas: compact list/table with ticker, setup, score/verdict, catalyst/time if available. Show why signal ranks and distinguish research predictions. Empty state explains how to run scout or adjust filter; no made-up ideas.

Rankings: rank, symbol, last, Chg %, volume/RVOL, momentum, risk/reward, score, verdict and any existing columns. Keep all sortable columns; preserve actual names/semantics and units. Use small horizontal score bars only with meaningful scale and numeric label. A rank/score is not necessarily probability. Display null and invalid values safely; no percent sign added to raw score. Row selection links to active symbol without automatic trading. Keep visible sort indicator and local scroll.

## E. Chart

Keep existing chart library and data pipeline. Use actual OHLC candles if available; otherwise existing line chart. No fabricated OHLC, missing candles or intraday interpolation. Display chart instrument, granularity, date range, source and as-of time. Price axis right, time axis bottom, subdued horizontal grid, lower volume pane ~20–24% of plot height, aligned x-axis. SMA20 blue and SMA50 amber, labelled, with proper unavailable values for insufficient lookback. Entry dashed blue, stop dashed red, target dashed green, each with text and price. Avoid misleading line placement if levels are unavailable or outside domain; show off-scale label if supported. Current quote line and plan entry distinct. Preserve 1M–1Y controls and Load IBKR Bars, crosshair price/date readout. Do not add unbacked intraday intervals. Use resize observer or existing library resize API, throttle resize work, clean listeners on unmount. Avoid losing zoom/selection on quote refresh. Handle empty/loading/error and stale data; keep DEMO label adjacent to chart when simulated. Keep tooltips inside viewport.

## F. Order entry (highest-priority interaction)

![Ticket and states](references/concepts/02-ticket-states.png)

Order layout top to bottom: symbol + last/source; side selector if supported; compact quantity/stepper and type/TIF; limit/stop inputs conditional on actual order type; bid/mid/ask preview shortcuts if safely supported; entry/stop/target plan; estimated cost and fees; verdict + validation checklist; execution actions. Existing plan may be read-only: do not invent editable fields if backend accepts only a generated plan. Preserve existing order model and action semantics. Unsupported controls should not be shown as if they work. Keep labels visible; display field errors inline.

| Item | Required presentation / behavior |
|---|---|
| Symbol + side | Always visible; no one-click submit; if only a planned side exists show read-only |
| Quantity | Existing precision/minimum; no fractional sizing unless supported; no silent rounding |
| Quick quantity | Optional UI-only preview presets if exact capability exists; never imply max buying power is safe |
| Order type/TIF | Only backend-supported values; explicit price field conditions; no new semantics |
| Quick price | Bid/Mid/Ask only if usable quote; mid is arithmetic average and not guaranteed fill; stale/missing disables |
| Plan | Entry, stop, target, estimated risk/reward; label whether these are planned or actual protective orders |
| Fees | Existing fee plan, fee per share, commission estimates and minimums only as model supports; separate estimates from charged fees |
| Cost | Notional, estimated entry fees, total debit/credit as appropriate; no invented fees/FX; if missing say unavailable |
| Verdict | PASS / REDUCE / REJECT + reason(s), workflow steps, explicit block status; not execution authorization |
| Review | Preserve current explicit review/confirmation; show symbol, account/environment, side, qty, type, prices, TIF, estimated total and risk if available |

Use existing calculation engine or shared formatter; do not add divergent trading calculations. If existing data supports illustrative net estimates, label exact assumptions and fee coverage; do not represent as guaranteed. For signed P/L and risk use established units, stop/target direction and quantity semantics. Do not clamp user quantities silently. A symbol change or refreshed plan must not accidentally submit a previous symbol's order; preserve current confirmation binding and document any discovered issue rather than altering server safety. Avoid treating displayed stop/target as attached broker orders unless actually supported.

Actions: preserve Approve Paper, Queue Live Approval, Transmit Live (red), Copy Plan, Export CSV, Reject. Arrange current-mode primary action above utility row. Preserve visibility/access of other actions and existing disabled states/reasons. Live action must not blend with paper. Locked states explain why. Do not implement a keyboard submit shortcut; no auto approval. Show actual pending, rejected, success, failed states; never display filled on mere acknowledgment. Existing duplicate-click/pending protections must remain intact; if absent flag for safety review rather than creating new live execution paths. Never make risky actions available when UI data is incomplete.

## G. Risk, settings and bottom dock

Risk settings retain max loss/day, profit target, max auto trades/day with current save/validation mechanism, units and scope. Display daily usage vs limit only if data definitions match; progress bars include text and limits; use warning colors when appropriate. Keep day-trading eligibility, IBKR mode, fee plan estimate, per-share fee, live confirmation, sync available in a compact settings subpanel or existing settings area. Keep authoritative permissions separate from UI preferences. Do not loosen defaults, persist security-sensitive fields in local storage, or expose credentials. Collapse only secondary details and preserve discoverability.

Bottom dock: compact group selector and group-specific secondary tabs; all 21 accessible with keyboard and narrow-screen scrolling. Active group/panel shown via underline or accent. The dock can be resized/collapsed only if feasible; reopening restores panel. Use consistent controls across analysis views. Preserve active tabs, filters and any existing state on navigation; don't remount charts unnecessarily.

| Group | Tabs | Preferred treatment |
|---|---|---|
| Monitor | Journal, Orders, IBKR | chronology, filter, order state, broker status, source |
| Discover | Auto scout, News research, Sectors, Trade thesis | ranked findings, catalyst timestamp/source, sector table, thesis/evidence |
| Test | Strategies, Evidence, Replay, Protocol, Validator, Prediction | config/results split, charts, validation stages, labeled uncertainty |
| Learn | Learning graph, What works, What fails, Attribution, Model | comparisons, sample counts, contributions, model/version details |
| Control | Performance, Exposure, System health | financial metrics, risk concentrations, diagnostics with timestamps |

No predictions displayed as facts. Preserve existing fields not enumerated. All 21 tabs must be checked individually, not just clicked in aggregate.

## H. Other top-level workspaces

![Portfolio target](references/concepts/03-portfolio-1440.png)

Research: compact scanner/filter rail, results table, detail/thesis/news view; keep evidence, source, date, time, refresh and uncertainty. Backtests: strategy/parameters rail, central equity/drawdown charts, results/trades table, compact metrics (net/gross return, commission, win rate, drawdown, Sharpe, sample size, profit factor only when supported). Explicit time window, universe, in/out-of-sample, paper/live labels; don't mix backtest and real P/L. Portfolio: account summary rail, equity/performance chart, positions table with quantity, cost, last, market value, signed P/L and weight where supported; separate account environments and data provenance. Activity: dense chronological orders/trades/journal; state and IDs, timestamps, quantity, price, side; filter and current existing actions. No new cancel/amend operations if absent. Keep original data and functionality even if actual workspace differs from concepts.

## I. Status and interaction details

Status bar: current broker connection, quote source and timestamp, mode, auto scout, pause/system state, ET/PHT if supported. Use IANA America/New_York and Asia/Manila formatting; no fixed ET offset; distinguish exchange calendar/session from wall-clock estimate. Don't create a market-open claim from clock alone when holidays/session status unavailable. Use explicit statuses for LIVE/DELAYED/HISTORICAL/STALE/DEMO/UNAVAILABLE as appropriate; actual values depend on backend. DEMO visible next to relevant data, not just global footer. Mixed sources labeled per panel. Never equate a broker connection with live quotes.

Keyboard: `/` filter when not in editable controls; arrow keys navigate existing symbol list only in intended context. Preserve existing behavior, adjust only to avoid collision with input/select/textarea/contenteditable. Native tab order and focus visible. Dialogs (if already used) trap focus, restore it on close, Escape does not approve. Provide accessible labels to icon controls and state toggles; use real buttons; keyboard sorting; screen-reader status updates on important state changes, not each price tick. No unexpected focus jumps on quote refresh. Respect reduced motion. Keep settings/dropdowns layered above internal scroll and avoid clipping.

## J. Visual quality review rubric

Compare screenshots to references at same scale: 25% terminal architecture/density; 20% information hierarchy/typography; 20% ticket workflow and explicit states; 15% tables/chart polish; 10% consistency across workspaces; 10% responsive/accessibility. Self-score 0–5 for each with evidence and fix any score below 4 where feasible. Safety and parity are binary gates, never traded for visual score. Do not claim pixel-perfect replication. Reference screenshots may use light themes or options instruments; extract structural ideas only. All local concept values are fictitious and must not become production defaults.
