# Design

Stock Lab's UI follows IBKR Desktop (the newer desktop app), chosen by the owner on 2026-12-18:
charcoal canvas, rounded cards on an 8px grid, a left icon rail, a top bar with symbol search and
account values, roomy 13px type, red navigation accent, blue BUY / red SELL. Stock Lab keeps its
own name and mark; no broker name, logo, artwork or code is reused.

## Scene
A solo operator: a short morning check-in, and long sessions during the US session, which is
night locally. One dark theme, no toggle. Numbers first, three cards, nothing shown twice.

## Colors
Tokens live in `execution_dashboard/styles.css` `:root`. `app.js` reads `--chart-*`, `--up`,
`--down`, `--text` and `--panel` for the canvas chart.

| Role | Token | Value |
|---|---|---|
| Page / inset / card | `--bg` `--inset` `--panel` | `#0d0f12` `#111418` `#171a1f` |
| Raised / hover | `--raised` `--hover` | `#1e2228` `#252a31` |
| Borders | `--line` `--line-strong` | `#23272e` `#2e333b` |
| Text / secondary / muted / faint | `--text` `--text-2` `--muted` `--faint` | `#eceef1` `#c9ced6` `#9aa3af` `#7f8896` |
| Navigation accent (active rail item, active tab, mark) | `--brand` | `#e8333c` |
| Selection / fill / selected row | `--accent` `--accent-fill` `--accent-soft` | `#4c8dff` `#2f6fe0` `#1b2a44` |
| Order sides | `--buy` `--sell` | `#2f6fe0` `#d93a42` |
| Up / down / warning + DEMO | `--up` `--down` `--warn` | `#2fc27a` `#ff5f66` `#f2a93b` |

## Typography
`--font` = Segoe UI / system UI; no web fonts. Body and tables 13px, labels 12px, floor 11px;
card titles 15px semibold; chart quote 18px; ticket symbol/price 20px.

Number format (`formatPrice` / `signedPrice` in app.js): grouped, two decimals, no `$`
(`100,000.00`, `+1.34`, `−0.64%`).

## Components
Cards: 8px radius, 1px `--line` border, `--panel` fill, 44px header with a 15px title, no fill.
Controls 32px, 6px radius. No shadows or gradients.
- Left rail (72px): icon + label per workspace; the active item gets `--raised` fill and a 3px
  red bar on its left edge.
- Top bar (56px): mark, pill search (`/` focuses, Enter selects the first match), account values
  (Net Liquidity, Buying Power, Daily P&L; Max Loss / Day and Stop Risk ≥1500px), Mode, Auto Scout,
  Focus View, Pause.
- `.segmented`: inset track, raised active pill.
- Order ticket: BUY/SELL pill toggle (the plan's side is lit), 2×3 read-only fields (Quantity,
  Order Type, Lmt Price, Time in Force, Profit Taker, Stop Loss), cost lines, verdict, folded
  details, news-gate line, then the 42px order button labelled with the order
  (`Paper BUY 20 JNJ LMT 209.78`), blue for BUY and red for SELL.
- Tables: 32px rows, sticky headers, numeric columns right-aligned; selected row = `--accent-soft`
  fill + 3px leading accent.
- Badges: 4px radius tinted `pass` / `reduce` / `reject`; `.source-badge` is a pill, amber for DEMO.

## Customization
Native `popover` menus (light dismiss, Esc closes), all saved in `state.ui` and validated on load
(`sanitizeUi`):
- **Columns** (watchlist header): 13 columns (Last, Chg %, 5D/20D/60D %, vs SPY, Volatility,
  Avg $ Vol, Trend, Sector, Score, My Rank, Setup); every header has a plain-language tooltip.
- **Rank by** (MultiSort-style): 9 factors, each with a direction (↑ Higher / ↓ Lower is better)
  and importance Off / ! / !! / !!!. My Rank = importance-weighted average of each stock's
  percentile within the watchlist, 0–100 (`myRanks`).
- **Indicators** (chart header): SMA 20, SMA 50, Volume, Entry/stop/target.
- **Settings** (gear, top bar): text size S/M/L, row density, keyboard shortcuts, reset.
- **Window chrome**: every trade window has a blue link dot (it follows the selected symbol) and
  a maximize/restore button; Esc restores. The Pause button is never hidden.
- **Layouts** (top bar): Trading (default), Charting (narrow watchlist, wide chart), Screening
  (wide watchlist with research columns sorted by My Rank). A layout sets widths, columns and the
  bottom panel, and is remembered.

Full replication brief: [docs/ui-redesign/IBKR_DESKTOP_REPLICATION_PROMPT.md](docs/ui-redesign/IBKR_DESKTOP_REPLICATION_PROMPT.md).

## Layout
Desktop (≥1101px): rail | (top bar → DEMO banner → three cards → bottom card → status bar).
Cards: Watchlist 400px (sortable Symbol, Last, Chg %, 20D %, Score, Setup; style filter in its
header; universe editor and CSV import folded at its foot) · Chart (fluid; quote in its header) ·
Order Ticket 340px with Risk Limits and Account & Fees folded below. 1700+: 440/370; ≤1400:
350/310. Bottom card: Journal, Orders, Trade thesis, Performance (200px; 240 ≥1700; 150 on short
screens; collapsible).

Research / Backtests / Portfolio / Activity open the analysis hub full height on the matching tab
(`body[data-view="hub"]`), with all 20 tabs in five groups.

≤1100px: one column; the rail becomes a horizontal tab bar under the top bar; chart, ticket,
watchlist, bottom card. 200% zoom lands here.

## Rules
- Colour carries meaning only: green/red for direction, amber for warnings, stale and DEMO, blue
  for selection and the buy side. Direction always carries a sign (+/−); colour is never the only cue.
- Status vocabulary: `pass` / `reduce`(`warn`) / `reject` across badges, gates, steps and verdicts.
  PASS never implies authorization; the verdict bar says "manual review required".
- Missing values render as `—` with a reason (tooltip or label), never as zero.
- Provenance is shown next to the data (chart quote, ticket price, status bar), not only
  in a footer. Prices are daily closes; nothing is presented as a live quote.
- Stock Lab connects to no broker. The ticket shows the generated plan read-only (side, quantity,
  LMT + bracket, TIF); Approve Paper records a simulated order, Copy Plan / Export CSV hand the plan
  to the operator. No control looks editable unless the backend accepts it.
- Motion: only the 150ms fold-chevron turn; `prefers-reduced-motion` disables it.
