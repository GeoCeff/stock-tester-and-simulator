# Stock Lab 2.0 Revamp Plan

Date: 2026-12-17. Owner brief: "huge improvements in every area, especially UI; the end
product should look like a professional broker trading dashboard; plan everything, execute,
then commit and push."

Quality bar: broker desktop/web platforms (IBKR Client Portal, TradingView, Webull desktop):
dense but calm, tabular numbers, a familiar layout (account bar, watchlist, chart, ticket,
blotter), and standard controls throughout.

## 0. Audit (what was found)

Baseline: 85 pytest passes and the Node self-check passes. The app runs at `http://127.0.0.1:8787`.

| Area | Finding | Severity |
|---|---|---|
| Data | With IBKR offline (the normal state), the desk runs on `generateSampleData()`, random-walk prices. Rankings, "Score 100", RSI/SMA context, and the chart are all fabricated, while real validated data already exists. | Critical |
| Data | The fabricated technical context is POSTed to `/api/research-refresh`, persisted to `market_research_snapshot.json`, and sent to news/AI review. | Critical |
| Chart | SMA20/50 are averaged over the 90 visible bars only, so the first 49 SMA50 points are partial averages and the curve is wrong. The chart has no date axis, no right price scale, no crosshair, no range control, and no entry/stop/target levels. | High |
| Code | `market_dashboard/dashboard.py` (3,826 lines of Streamlit), `ui/`, and 10 modules only it uses are dead, yet they pull `streamlit` and `plotly` into every install and CI run. | High |
| CSS | `styles.css` is 2,270 lines of four stacked restyles. The same selectors are redefined up to four times, so most rules are dead overrides. | High |
| UI | A 21-tab analysis strip scrolls offscreen. Many small nested scroll boxes. Hierarchy is weak: three summary strips (decision, command, workflow) repeat each other. A 200px sidebar holds only five links. | High |
| UI | The journal prints raw JSON and shows time without date. | Medium |
| Docs | `HANDOFF_SUMMARY.md` and two Streamlit-era plans are stale. The README is a wall of dense gate prose. | Low |

## Non-goals

- **No weakening of live-order, full-auto, broker-risk, or research-protocol gates.**
  `server.js` order validation, `research_agent.py`, and the research protocol are untouched.
- No framework or build step. Vanilla HTML/CSS/JS stays, because the self-check imports `app.js` directly.
- No strategy or indicator logic changes beyond fixing the chart's SMA display.

## 1. Data truth

1. `run_research_agent.py` writes `execution_dashboard/data/market_bars.json` (the last 320
   validated OHLCV bars per symbol, display only, never evidence) after each run that advances data.
2. `server.js` adds `GET /api/market-bars`, which validates symbol names, dates, and finite positive
   prices before serving.
3. `app.js` loads real bars first. Simulated data appears only as a fallback, labelled DEMO in the
   account bar, the system banner, the data step, and the journal.
4. Demo mode never POSTs fabricated context to `/api/research-refresh`.
5. Tests: a pytest for `write_market_bars`, and a self-check for `validMarketBars`.

## 2. UI: broker-grade shell (full restyle)

Layout (desktop 1440 wide, top to bottom):

1. **Header bar**: brand, primary nav (Trade, Research, Backtests, Portfolio, Activity) as
   standard top tabs, then mode select, a broker connection dot, and actions (Sync IBKR, Quotes,
   Auto Scout, Focus, a Pause kill switch styled as the one red control).
2. **Account strip**: Equity, Open risk, Market regime, Data (source + date, amber when DEMO),
   Broker.
3. **Quote tape**: every universe symbol with last price and 1D change (signed, coloured, arrow),
   scrolling horizontally. Click a symbol to select it.
4. **Status row**: one compact verdict card (decision) beside the market-context card. The
   workflow steps become a slim 5-step progress line. The duplicate command strip is folded into it.
5. **Main grid** (`280px | 1fr | 340px`):
   - Left: watchlist (search, style filter chips, compact table) and Best trade ideas.
   - Centre: chart panel (symbol header with price, change, and badges; range buttons;
     the canvas), then the rankings table with sortable headers.
   - Right: order ticket (status badge, plan, action buttons with the primary action filled
     and Transmit Live in danger red), risk limits, and account/broker settings in a
     collapsible `<details>`.
6. **Blotter**: group segmented control (Monitor, Discover, Test, Learn, Control) with the
   active group's tabs, and a full-width table area.

Visual system (Restrained, broker-standard):

- Dark scene: the owner runs long sessions during the US session, which is night locally.
- Neutral slate grounds in three steps (page `#0b0e13`, panel `#11151c`, raised `#171c25`),
  1px borders `#232a35`, text `#e6ebf2`, muted text `#8a95a5`.
- One accent, brand blue `#3b82f6`, for selection, focus, and primary actions.
- Market semantics only where meaningful: up `#22c55e`, down `#ef4444`, warn `#f59e0b`.
  Gains and losses also carry a sign and an arrow, never colour alone.
- System UI font stack, `font-variant-numeric: tabular-nums` on all numbers, and a fixed type
  scale of 11/12/13/15/18/22px.
- Radii of 6px for panels and 4px for controls. No glow, glass, or gradients. Focus-visible ring.
- Motion: 150ms colour and background transitions only, with `prefers-reduced-motion` respected.
- Responsive: ≤1280px the right column moves under the centre; ≤900px everything stacks and
  the nav scrolls.

`styles.css` is rewritten from scratch (2,270 to ~900 lines) on CSS custom properties. Every ID,
`data-*` attribute, and JS-generated class (`positive`/`negative`, `is-selected`, `mini-badge`
pass/reduce/reject, `status-badge`, `health-card`, `setup-card`, and others) keeps a style.

## 3. Features

1. **Chart v2**: SMAs from full history; right price axis with gridlines; date axis; volume
   pane; last-price tag; selected setup entry/stop/target lines (blue, red, green, dashed);
   range buttons 1M/3M/6M/1Y; a crosshair with an OHLC + volume readout on hover. Colours come
   from CSS tokens.
2. **Quote tape** with click-to-select.
3. **Sortable rankings**: click a header to sort ascending or descending, with `aria-sort`.
4. **Keyboard**: `/` focuses the symbol filter; `↑`/`↓` move the selected symbol when focus is
   not in a field.
5. **Readable journal**: date + time and `key: value` summaries.
6. **Grouped blotter navigation** (done in phase 1).

## 4. Code cleanup

1. Delete the Streamlit app and its UI-only modules and tests. Drop `streamlit` and `plotly`.
2. Delete stale docs: `HANDOFF_SUMMARY.md`, `APP_IMPROVEMENT_PLAN.md`, and
   `QUANT_LAB_AND_BROKER_UI_PLAN.md`.
3. Bump the version to 2.0.0.

## 5. Docs

1. README: a short pitch, a screenshot-free quick start, the daily workflow, the data
   sources, checks, and structure. Move the detailed safety-gate prose verbatim to
   `docs/SAFETY_GATES.md`.
2. Add a CHANGELOG 2.0.0 entry.
3. Update the Obsidian vault `Project.md` with status, decisions, and next steps.

## 6. Verification and ship

- `pytest`, `node self_check.js`, `node --check` on `app.js` and `server.js`.
- Browser pass at 1440x900 and 1280x800 plus a narrow width: real data shown; tape, chart
  hover, range buttons, sorting, and hub groups work; no console errors; no horizontal page overflow.
- The impeccable design detector over the changed UI files; fix mechanical findings.
- Commit in logical steps and push `main`.
