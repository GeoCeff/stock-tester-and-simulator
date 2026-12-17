# Design

Stock Lab's UI is a broker-standard trading workstation (quality bar: IBKR Client Portal,
TradingView, Webull desktop). Owner brief, 2026-12-17: "look like a professional trading
dashboard from a broker." Familiar layout and controls, calm density, numbers first.

## Scene
A solo operator: a short morning check-in, and long sessions during the US session, which is
night locally. Dark theme, low-glare neutrals.

## Colors
Tokens live in `execution_dashboard/styles.css` `:root`; `-soft` variants (`--accent-soft`,
`--up-soft`, `--down-soft`, `--warn-soft`) are the same hue at 12–14% alpha for fills.

| Role | Token | Value |
|---|---|---|
| Page / panel / raised / hover | `--bg` `--panel` `--raised` `--hover` | `#0b0e13` `#11151c` `#171c25` `#1d2330` |
| Borders | `--line` `--line-strong` | `#232a35` `#2f3846` |
| Text / secondary / muted / faint | `--text` `--text-2` `--muted` `--faint` | `#e6ebf2` `#b4bfcd` `#8a95a5` `#7d8899` |
| Accent (selection, focus, primary action) | `--accent` `--accent-strong` | `#3b82f6` `#2563eb` |
| Up / down / warning | `--up` `--down` `--warn` | `#22c55e` `#f05252` `#f5a524` |
| Chart series | `--chart-sma20` `--chart-sma50` `--chart-entry` | `#f5a524` `#a78bfa` `#3b82f6` |

## Typography
The system UI stack (`--font`, Segoe UI Variable on Windows), `tabular-nums` everywhere, scale
`--fs-xs`…`--fs-2xl` = 11/12/13/15/18/22px. Mono (`--mono`, Cascadia/Consolas) only for order
plans and editable symbol lists.

## Components
Radii: 8px panels (`--r-panel`), 5px controls (`--r-ctl`). Elevation comes from borders, not shadows.
- Buttons: 30px tall, `--raised` fill. Variants `.primary-button` (accent), `.danger-button`
  (red tint), `.ghost-button` (transparent); `.segmented` for range/mode toggles.
- Inputs: `--bg` fill, accent border plus a 3px `--accent-soft` ring on focus.
- `.status-badge` / `.mini-badge`: uppercase 10px, tinted `pass` / `reduce` / `reject`.
- `.panel` + `.panel-header`: the unit of the desk; tables sit in `.table-wrap`.
- `.pill` for neutral metadata; `.gate-row` for safety-gate checks.

## Layout
Sticky header (brand, nav tabs, mode, actions, Pause in danger red) → account strip → quote
tape → verdict card (with workflow steps) + market context → three-column desk
(watchlist & ideas | chart & rankings | order ticket, risk, broker settings) → analysis hub
(grouped tabs) → footer. At ≤1360px the right rail drops under the desk; at ≤860px everything
stacks with the chart first.

## Rules
- Colour carries meaning only: green/red for direction, amber for warnings and DEMO, blue for
  selection and primary action. Direction also carries a sign (+/−); colour is never the only cue.
- Status vocabulary: `pass` / `reduce`(`warn`) / `reject` across badges, gates, and steps.
- No eyebrow labels, no one-sided accent bars, no glow, glass, or gradients.
- Every number a trader reads is right-aligned in tables.
- Motion: 150ms colour transitions only; `prefers-reduced-motion` disables them.
