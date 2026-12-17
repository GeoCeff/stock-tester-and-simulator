# UI redesign progress

Spec kit: [docs/ui-redesign/](docs/ui-redesign/) (copied from the owner's `StockLab_UI_Redesign` download).

- **Branch / revision:** `main` at `09df806`, changes uncommitted.
- **Existing user changes (do not overwrite):** none; the tree was clean before this work.
- **Phase status:** 0 [x] 1 [x] 2 [x] 3 [x] 4 [x] 5 [x] (P2 partial) 6 [x] — all done in one session on 2026-12-18.

## Safe test mode / isolation proof
- All browser QA runs the page from `file://` (DEMO data) in headless Chrome driven over the DevTools
  protocol: [artifacts/ui-redesign/qa_harness.mjs](artifacts/ui-redesign/qa_harness.mjs).
- `Network.setBlockedURLs` blocks `127.0.0.1:8787`, `localhost:8787`, `:5000`, `*interactivebrokers*`,
  `*ibkr*`. The owner's live server was listening on 8787 during QA; nothing reached it.
- Every request is logged to `artifacts/ui-redesign/after/qa-results.json`. Only blocked
  `127.0.0.1:8787/api/*` calls were attempted (health, state, model-pack, research-agent,
  research-snapshot, market-bars, audit). No broker, gateway or third-party request.
- Sync IBKR, Live Quotes, Load IBKR Bars and Transmit Live were never clicked. Approve Paper was
  clicked once in PAPER mode (local paper journal only).

## Reference images inspected
- C01–C03 concept PNGs (`docs/ui-redesign/references/concepts/`).
- R01–R07 official screenshots were **not** downloaded: `fetch_references.py` was not run, to keep
  third-party images out of the repo. The mapping below works from the spec's written descriptions
  of each reference.

| Ref | Observed convention | Stock Lab mapping |
|---|---|---|
| R01 TWS Mosaic | snapped dense panes, compact headers, bottom activity | 3-column desk + bottom dock, 30px panel headers, 26px rows |
| R02 TWS order entry | symbol, bid/mid/ask, qty, type, TIF | ticket rows Side/Qty/Type/Limit/TIF (read-only plan) + Bid/Mid/Ask display cells |
| R03 TWS activity | dense order rows, tabs | dock Monitor group (Journal/Orders/IBKR), Activity workspace |
| R04/R05 tastytrade | active-symbol band, account header | symbol bar (symbol, last, ±$/±%, bid/ask/spread, volume, RVOL, range) + account strip |
| R06/R07 Client Portal | portfolio rail, right ticket | Portfolio workspace = Control/Performance; ticket in right rail |

Not copied: TWS bevels and microscopic labels, tastytrade brand red, rapid one-click transmit,
any logo or artwork.

## Files changed and reasons
- `execution_dashboard/index.html`: new shell order (toolbar, account totals, tape, symbol bar, desk,
  dock, status bar). Existing nodes moved, none removed or duplicated.
- `execution_dashboard/styles.css`: rewritten on spec tokens; full-height grid shell; responsive rules.
- `execution_dashboard/app.js` (UI code only):
  - workspace switching (`body[data-view]`), dock collapse, ResizeObserver chart redraw (it replaces
    two duplicate `window.resize` listeners);
  - filter now narrows watchlist **and** rankings; rows focusable with Enter/Space; arrow keys
    ignored in the hub view, inside `details` and the dock content, and in contenteditable;
  - new renderers: `renderSymbolBar`, `renderStatusBar`, `renderClock` (IANA `America/New_York` /
    `Asia/Manila`, labelled wall clock), `signedMoney`, `relativeVolume`;
  - ticket markup restructured; watchlist 1D column; rankings `#` and `Score` columns; trade ideas
    as `<button>` rows; chart level labels, 22% volume pane, source badge;
  - `table()` right-aligns all-numeric columns.
- `DESIGN.md`: updated to the new tokens and layout.
- `docs/ui-redesign/`: the kit. `artifacts/ui-redesign/`: before/after screenshots, QA harness, results.
- **Untouched:** `server.js`, strategy, ranking/score maths, `ibkrReadiness`, order payloads, mode and
  pause handlers, all enable/disable conditions for execution buttons.

## Existing selectors/handlers preserved
All 80 pre-existing `id`s are still present (diffed against `HEAD`). 18 new ids: `account-source`,
`account-buying-power`, `account-day-pl`, `account-loss-limit`, `account-profit-target`,
`full-auto-state`, `symbol-quote`, `symbol-fields`, `chart-source`, `ticket-symbol`,
`ticket-action-note`, `dock-toggle`, `status-source`, `status-broker`, `status-mode`,
`status-scout`, `status-paused`, `status-clock`. Every `getElementById` target in app.js exists.
Classes JS selects (`.tab`, `.tab-group`, `.tab-group-label`, `.section-link`, `.style-filter`,
`.sortable th button`, `[data-range]`, `.tape-item`, `.setup-card`) are unchanged.

Moved nodes: `#symbol-search` → watchlist toolbar; `.style-filter` → Trade ideas header;
`#fetch-history` (Load IBKR Bars) → chart header; `#market-regime`, `#data-freshness` → symbol bar;
`#research-panel` → market-context line under the symbol bar; `#decision-panel` → right rail.

## Data or functionality unavailable (shown as `—` or omitted)
- Settled cash, excess liquidity, realized/unrealized P/L: no field in `ACCOUNT` → not shown.
- Day P/L %: no start-of-day equity → dollar value only.
- Bid/Ask/Spread/IBKR last: only with a synced IBKR quote; otherwise `—` with a tooltip.
- Chg $ / Chg %: daily close vs previous daily close (labelled), never vs a live quote.
- RVOL: last daily bar volume ÷ prior 20-bar mean (defined in the tooltip); `—` under 21 bars.
- Editable quantity / order type / TIF / quick price: the backend takes only the generated plan, so
  these are read-only; Bid/Mid/Ask do not fill a price.
- Portfolio equity chart and positions table from the concept: no equity history exists; the
  Portfolio workspace shows the existing Performance panel.

## Decisions / spec deviations
- Top-level Research/Backtests/Portfolio/Activity = the analysis hub full-height on its tab (the
  app has no separate pages; this keeps all 21 panels in one place).
- Watchlist shows Symbol / Last / 1D % / Score; 20D % moved to rankings only (still visible there).
- Rankings: "Vol" relabelled "Volat 20D" (it is annualized volatility, not volume). The "Best
  setup" header is no longer a sort button; its key (`score`) moved to the new Score column.
- Desk verdict sits under the ticket; the ticket header badge plus its action note keep the
  verdict visible without scrolling.
- Live confirmation text stays in Account & broker settings (unchanged location).
- No-setup state now also disables Transmit Live (it was left enabled before; server checks
  already rejected it). UI tightening only.
- P2 done: dock collapse (resets on reload, not persisted). P2 deferred: resizable dividers,
  column visibility, persisted layout.

## Exact test commands, exit codes, counts
| Check | Command | Baseline | After |
|---|---|---|---|
| T01 Python | `.venv\Scripts\python.exe -m pytest -q` | 71 passed, exit 0 | 71 passed, exit 0 |
| T02 Node | `node execution_dashboard/self_check.js` | passed, exit 0 | passed, exit 0 |
| T02 syntax | `node --check execution_dashboard/app.js` / `server.js` | exit 0 | exit 0 |
| Browser QA | `node artifacts/ui-redesign/qa_harness.mjs` | — | 77 passed, 0 failed |

The system `python` has no pytest; use the project `.venv`.

Browser QA covers V01–V05 (no page-wide overflow at 1920/1440/1360/860 and 200% zoom, Pause
visible), F01 (5 workspaces), F02 (21/21 tabs individually, with a screenshot each), F03–F07,
F09, F12, F14, S01–S05, S07, S09, S13, T03 (no console errors or exceptions), T04 (no duplicate ids).

## Baseline failures / new failures / skipped
- None failing. Not run: S06 daily-limit trigger, S08 pending/rejected live states, S10 plan change
  during live review, F10 rapid refresh race, F13 clipboard/download output. These need a live or
  mocked server session; the code paths behind them were not edited.

## Screenshots
- Before: `artifacts/ui-redesign/before/trade-{1920,1440,1360,860}.png`.
- After: `artifacts/ui-redesign/after/` — trade at four widths + 200% zoom; research, backtests,
  portfolio, activity; ticket alert-only / paper / locked / paused / reject; chart crosshair;
  focus view; dock collapsed; empty filter; settings; `analysis/<tab>.png` × 21.
- All are DEMO (simulated) data from file mode; no account data.

## Self-score (rubric §J, 0–5)
Architecture/density 4 · hierarchy/typography 4 · ticket workflow/states 4 · tables/chart 4 ·
cross-workspace consistency 4 · responsive/accessibility 4. Weakest spots: the right rail scrolls at
900px height so the ticket verdict bar sits below the fold (the header badge and action note
cover it), and the watchlist shows about 5 rows at 1440×900 while the DEMO banner is visible.

## Next smallest task
- Run the harness against a real-bars session (server mode with a temp data dir) to capture
  non-DEMO screenshots and cover S06/S08/S10.

## Blockers / risks
- None blocking. Official reference images were not fetched (by choice, see above).

## Round 2 (2026-12-18): declutter + IBKR removal
Owner feedback on the live desk: "crazy information overload, make it more professional, really
like tastytrade and ibkr; remove all things regarding connecting to IBKR". Scope chosen: remove
everything (UI, server routes, live/full-auto order path, launch scripts, tests, docs).

- Removed: `/api/ibkr/*` (12 proxy routes + live-order), live/full-auto gates, Sync IBKR, Live
  Quotes, Load IBKR Bars, IBKR tab, diagnostics, Queue Live / Transmit Live, Live confirm and Full
  auto modes, `start_live_dashboard.ps1`, `start_full_auto_dashboard.ps1`. server.js 1206 → ~650
  lines. Recoverable from git history (HEAD 09df806).
- Decluttered: account strip 11 → 5 totals; quote tape gone (watchlist covers it); desk-verdict
  card + workflow strip gone (ticket verdict bar covers it); market context is one line on the
  symbol bar's right; chart header lost score/confidence pills and subtitle; trade ideas one row
  each; rankings lost Trend/Liquidity; ticket lost Bid/Mid/Ask and the execution-readiness fold;
  risk panel 17 → 8 rows; settings renamed "Account & fees"; dock 190 → 160px; 20 tabs.
- Behaviour kept: Alert only / Paper, Approve Paper, Copy Plan, Export CSV, Pause, Auto Scout
  (paper), all readiness gates except the live-only ones. Positions / open-orders CSV imports kept
  as broker-neutral guards. Paper orders now close against the latest daily bar on load and CSV
  import (they used to close only while IBKR quotes polled).
- Fee plan values are `PER_SHARE` / `ZERO`; saved `IBKR_PRO_FIXED` / `IBKR_LITE` migrate on load.
- QA: harness updated (20 tabs, S04 asserts only Alert only + Paper exist and no broker/live
  controls render; S03/S09 dropped) → 72/72. pytest 71 passed, self_check passed (adds an assert
  that broker/live controls stay removed). Screenshots: `artifacts/ui-redesign/declutter/`.

## Round 3 (2026-12-18): IBKR TWS look, three windows
Owner: "make it really look like IBKR, from design, formats, font, colors; still a lot and cluttered".
- Look: black canvas, grey 26px title bars, Arial 12px, 24px ruled rows, 2px radius, no motion,
  blue BUY / red SELL, numbers grouped without `$` (`formatPrice`, `signedPrice`), `USD` stated once.
- Structure: three windows. Watchlist absorbs Rankings and Trade Ideas (same 20 symbols three
  times before): one sortable table with a Setup column and the style filter in its title bar.
  The selected-symbol bar is gone: the quote sits in the chart title bar; regime moved to the status
  bar; the news gate is a line in Order Entry. Account tiles became a 28px account line. Risk
  Limits and Account & Fees start folded. The trade-view dock shows 4 tabs (Journal, Orders, Trade
  thesis, Performance); all 20 remain in the hub workspaces.
- Order Entry reads like a broker ticket: side toggle, Quantity / Order Type / Lmt Price / TIF /
  Profit Taker / Stop Loss, and an order-labelled button (`Paper BUY 20 JNJ LMT 209.78`).
- Fixed: the style-filter buttons never showed which style was active.
- QA 72/72 (harness updated for the merged watchlist and new formats), pytest 71, self_check
  passed. Screenshots: `artifacts/ui-redesign/ibkr-style/`.

## Round 4 (2026-12-18): IBKR Desktop look
Owner asked for it to look exactly like IBKR and picked IBKR Desktop (the newer app) over TWS.
- Charcoal canvas, 8px-radius cards with 8px gaps, Segoe UI 13px, 32px rows and controls.
- New left icon rail (Trade, Research, Backtests, Portfolio, Activity) with a red active marker;
  the top bar now holds the mark, a pill symbol search (Enter selects the first match) and the
  account values; the separate account line is gone. CSV import moved into the watchlist's
  folded universe editor.
- Order ticket: pill BUY/SELL toggle, rounded 34px fields, 42px side-coloured order button.
- Fixed: `overflow: hidden` on cards broke the sticky order button; cards use `overflow: clip`.
- QA 72/72, self_check passed. Screenshots: `artifacts/ui-redesign/ibkr-desktop/`.

## Round 5 (2026-12-18): customization from IBKR Desktop features
Research: IBKR's own campus pages refuse automated fetches (403); used ibkrguides release notes
v0.07 (MultiSort screener: up to 10 factors, direction arrows, ! / !! / !!! importance) and a
third-party IBKR Desktop tutorial (customizable watchlist columns, indicator panel, hotkeys and
display settings).
- Watchlist Columns menu (13 columns, tooltips on every header), Rank by (MultiSort-style My Rank),
  chart Indicators menu, Settings (text size, density, shortcuts). Saved and validated on load.
- Style filter moved to a "Setups for" toolbar row under the watchlist title.
- QA 80/80 (8 new customization checks), pytest 71, self_check passed.

## Round 6 (2026-12-18): IBKR Desktop replication brief, windows and layouts
- Wrote `docs/ui-redesign/IBKR_DESKTOP_REPLICATION_PROMPT.md` (confirmed vs recalled facts, tokens,
  shell, window chrome, layouts, each window, acceptance) and implemented its gaps:
  link dots + maximize/restore (Esc) on Watchlist, Chart and Order Ticket; Layout menu with
  Trading / Charting / Screening templates; "Attached orders" group in the ticket; chart header
  wraps when narrow. Per-window collapse skipped (leaves an empty column).
- QA 87/87 (7 new window/layout checks incl. persistence across reload), pytest 71, self_check.
