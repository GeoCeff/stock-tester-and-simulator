# Design

Stock Lab's UI is a broker-standard trading workstation (quality bar: IBKR Client Portal,
TradingView, Webull desktop). Owner brief, 2026-12-17: "look like a professional trading
dashboard from a broker." Familiar layout and controls, calm density, numbers first.

## Scene
A solo operator: a short morning check-in, and long sessions during the US session, which is
night locally. Dark theme, low-glare neutrals.

## Tokens (`execution_dashboard/styles.css` `:root`)
| Role | Token | Value |
|---|---|---|
| Page / panel / raised / hover | `--bg` `--panel` `--raised` `--hover` | `#0b0e13` `#11151c` `#171c25` `#1d2330` |
| Borders | `--line` `--line-strong` | `#232a35` `#2f3846` |
| Text / secondary / muted / faint | `--text` `--text-2` `--muted` `--faint` | `#e6ebf2` `#b4bfcd` `#8a95a5` `#7d8899` |
| Accent (selection, focus, primary action) | `--accent` `--accent-strong` | `#3b82f6` `#2563eb` |
| Up / down / warning | `--up` `--down` `--warn` | `#22c55e` `#f05252` `#f5a524` |
| Chart series | `--chart-sma20` `--chart-sma50` `--chart-entry` | `#f5a524` `#a78bfa` `#3b82f6` |

Type: the system UI stack (Segoe UI Variable on Windows), `tabular-nums` everywhere, scale
11/12/13/15/18/22px. Mono (Cascadia/Consolas) only for order plans and editable symbol lists.
Radii: 8px panels, 5px controls. Elevation comes from borders, not shadows.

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
