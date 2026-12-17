# Prompt: make Stock Lab look and work like IBKR Desktop

You are restyling `execution_dashboard/` (vanilla HTML/CSS/JS, no build step) so that it looks and
behaves like **IBKR Desktop**, Interactive Brokers' newer desktop trading app (not TWS, not Client
Portal, not mobile). Copy its *design language, layout model and interaction patterns*. Do **not**
copy its name, logo, icons, artwork or code: the app stays "Stock Lab" with its own mark.

Stock Lab is research + paper trading only. It never connects to a broker or sends a real order.
Nothing you build may suggest otherwise (no "Transmit", no live account numbers).

## 0. Source confidence

Treat these as two different kinds of truth:

- **Confirmed** (IBKR release notes v0.07, IBKR MultiSort page, a 2026 IBKR Desktop tutorial):
  windows that are added, dragged, stacked and linked by colour; built-in layout templates
  (e.g. "basic trading") plus saved custom layouts; a left navigation rail with icons (Screeners,
  Quote, ...); watchlists with customizable columns; MultiSort screener with up to 10 factors,
  an up/down "better when" arrow per factor and `!` / `!!` / `!!!` importance; TradingView-style
  charts with a timeframe bar, an Indicators panel with show/hide and edit per indicator;
  Settings with hotkeys (Platform Controls, Order Entry) and Display options; an orders/trades
  table usually docked at the bottom.
- **Recalled, approximate** (no screenshot was readable, so verify against a real screenshot if
  the owner supplies one): exact hex colours, font family, pixel sizes, the order of rail items,
  the exact order-ticket field order. Use the values in section 2 as a best match, keep them in
  CSS tokens so they can be retuned in one place.

## 1. Mental model

IBKR Desktop is a **window manager for trading tools**:

1. A **left icon rail** switches between workspaces/tools.
2. A **top bar** holds global things: symbol search, account values, layout controls, settings.
3. The workspace is a **grid of windows** (Watchlist, Chart, Order Entry, Portfolio, Orders,
   News). Every window has the same chrome: a **title bar** with a **link-colour dot** (windows
   sharing a colour follow the same symbol), the window title, and window controls
   (maximize/restore, collapse, an overflow menu). Stock Lab implements maximize/restore; the
   bottom panel already collapses. Per-window collapse is skipped: in a column layout it leaves an
   empty column.
4. **Layouts** are named arrangements of those windows. There are built-in templates and the
   user's own saved layouts. Switching layout never loses data.
5. Everything is **customizable and remembered**: columns, indicators, layout, text size, density.

## 2. Visual language

Tokens (keep in `:root`, retune here only):

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0d0f12` | page behind windows |
| `--panel` | `#171a1f` | window body |
| `--raised` | `#1e2228` | menus, inputs on hover, selected chips |
| `--inset` | `#111418` | input wells, segmented tracks |
| `--line` / `--line-strong` | `#23272e` / `#2e333b` | separators / window borders |
| `--text` / `--text-2` / `--muted` / `--faint` | `#eceef1` / `#c9ced6` / `#9aa3af` / `#7f8896` | text scale |
| `--brand` | `#e8333c` | active rail item, active tab underline, app mark. Navigation only |
| `--buy` / `--sell` | `#2563d6` / `#c4313a` | BUY and SELL controls only |
| `--up` / `--down` | `#2fc27a` / `#ff5f66` | price direction only |
| `--warn` | `#f2a93b` | warnings, DEMO, stale data |
| link colours | blue `#4c8dff`, orange `#f2a93b`, green `#2fc27a`, purple `#a07cff` | window link dots |

- Type: system UI (Segoe UI on Windows), 13px body and tables, 12px labels, 11px floor, 15px
  window titles, semibold not bold for titles, tabular numbers everywhere.
- Shape: windows 8px radius, controls 6px, chips 4px, pills fully round. 8px gaps between windows.
- Flat: no gradients, no glow; one soft shadow only on floating menus.
- Numbers: grouped, 2 decimals, no `$` in tables (`100,000.00`), signed changes (`+1.34`,
  `−0.64%`), green/red by sign, and the sign is always present (colour is never the only cue).
- Motion: none except a short menu/chevron transition; respect `prefers-reduced-motion`.

## 3. Shell

- **Rail (72px)**: icon + short label, stacked: Trade, Research, Backtests, Portfolio, Activity.
  Active item: raised fill + 3px brand bar on its left edge. On ≤1100px the rail becomes a
  horizontal tab strip under the top bar.
- **Top bar (56px)**, left → right: mark + name · pill search ("Search symbol", `/` focuses, Enter
  opens first match) · account values (label above value: Net Liquidity, Buying Power, Daily P&L,
  Max Loss / Day, Stop Risk) · **Layout menu** · Mode (Alert only / Paper) · Auto Scout · Focus ·
  Pause · Settings gear.
- **Status bar (28px)**: data source, regime, mode, scout, paused state, strategy, clock.

## 4. Window chrome (every card)

`[● link dot] Title  (context, e.g. symbol)        [tools…] [⤢ maximize]`

- Link dot: 8px circle in the window's link colour; title attribute explains "Linked: follows the
  selected symbol". All trade-screen windows share one colour (blue) because they all follow the
  selection.
- **Maximize** fills the workspace with that window; the same button restores. Esc also restores.
- Window state is part of the saved layout.

## 5. Layouts

- Layout menu (top bar) lists built-in templates:
  - **Trading** (default): Watchlist | Chart | Order Entry, orders panel below.
  - **Charting**: narrow watchlist, wide chart, Order Entry; bottom panel collapsed.
  - **Screening**: wide watchlist with research columns (5D, 20D, 60D, vs SPY, Volatility,
    Avg $ Vol, My Rank, Setup), chart and ticket narrower.
- The current layout name shows on the button. Choosing one applies widths, visible columns
  and panel states instantly and is remembered.

## 6. Watchlist window

- Title bar tools: **Rank by** (MultiSort), **Columns**.
- Toolbar row: "Setups for" + All / Day / 1D / 5D / 20D.
- Table: Symbol first (bold), numeric columns right-aligned, 32px rows, sticky header, sortable
  headers with an arrow, a tooltip on every header explaining the metric in plain words.
- Selected row: dark-blue fill + 3px blue leading edge. Hover: raised fill.
- Footer fold: universe editor, event blocklist, CSV import.

## 7. Chart window

- Title bar carries the quote: **SYMBOL  last  ±change ±%  Vol · H · L · sector  [source pill]**.
- Tools: **Indicators** menu (SMA 20, SMA 50, Volume, Entry/Stop/Target), range bar 1M 3M 6M 1Y.
- OHLC readout top-left, price axis right with coloured last-price and level tags, volume pane
  below, dashed entry/stop/target lines.

## 8. Order Entry window

Top to bottom:
1. Symbol + plan label (left), last price + source (right).
2. **BUY | SELL** pill switch; the planned side is lit blue/red.
3. Fields (2 columns, read-only because the plan is generated): Quantity, Order Type (LMT),
   Lmt Price, Time in Force, **Attached orders**: Profit Taker, Stop Loss.
4. Cost: Est. value, Est. commission, Max loss at stop, Reward / risk.
5. Verdict bar (PASS / REDUCE / BLOCKED + reason).
6. Folds: Economics, Gate results, Order plan.
7. News gate line.
8. Big side-coloured button that names the order: `Paper BUY 20 JNJ LMT 209.78`; links: Copy
   Plan, Export CSV, Reject; one-line explanation when disabled.

## 9. Bottom window

Tabs Journal, Orders, Trade thesis, Performance (brand-red underline on the active tab),
Collapse on the right. Research/Backtests/Portfolio/Activity open the full analysis hub.

## 10. Customization and Settings

Gear menu: Text size (S/M/L), Row density (Comfortable/Compact), keyboard shortcuts list, Reset.
All preferences persist (`state.ui`, validated on load). Menus are native `popover`s.

## 11. Acceptance

- No horizontal page scroll at 1920, 1440, 1360, 860 and 200% zoom.
- Every new control is keyboard reachable, labelled, and has ≥4.5:1 text contrast.
- Maximize and layouts persist across reload and never hide the Pause button.
- No text, control or request suggests a live broker connection.
- `node artifacts/ui-redesign/qa_harness.mjs <out> all`, `node execution_dashboard/self_check.js`
  and `pytest` all pass; review screenshots at each width before reporting.
