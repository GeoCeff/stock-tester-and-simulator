# Reference library

Verified official web references, accessed 2026-12-17. Screenshots are third-party copyrighted reference material, for design study only; do not embed them into Stock Lab. The official image bytes could not be downloaded in the file-generation environment. Run `python fetch_references.py` in the parent folder on an internet-connected machine or open the image links directly and save manually under the suggested names. The original concept PNGs are already local and use entirely fictitious DEMO data.

## Official screenshots (downloadable using helper)

| ID / file | Official page | Direct image | Study |
|---|---|---|---|
| R01 `01-ibkr-mosaic.png` | [Mosaic layout](https://www.ibkrguides.com/traderworkstation/mosaic-layout.htm) | [Image](https://www.ibkrguides.com/traderworkstation/resources/images/mosaic.png) | Dense snapped panes, compact headers, linked chart/quote/order panels, bottom activity. Do not imitate dated bevels or tiny fonts. |
| R02 `02-ibkr-order-entry.png` | [Mosaic order entry](https://www.ibkrguides.com/traderworkstation/mosaic-order-entry-panel.htm) | [Image](https://www.ibkrguides.com/traderworkstation/resources/images/orderentry.png) | Symbol, position, bid/mid/ask, quantity, type, limit, TIF. Do not reproduce rapid transmit. |
| R03 `03-ibkr-activity.png` | [Activity panel](https://www.ibkrguides.com/traderworkstation/activity-panel.htm) | [Image](https://www.ibkrguides.com/traderworkstation/resources/images/orders.png) | Dense order rows, state, side, quantity, fill price, tabs. No unsupported cancel action. |
| R04 `04-tastytrade-charting.png` | [Desktop platform](https://tastytrade.com/desktop-platform/) | [Image](https://images.contentstack.io/v3/assets/blt7dc2e3d4a7071563/bltf75ab4e4eca25c00/68a77ce17051685d0204acbe/05_DESKTOP-Charting_720x600_v03.png?auto=webp&disable=upscale&format=png&quality=80) | Dark chart surfaces, watchlist, compact account and symbol bands; promotional perspective, not a pixel-exact layout target. |
| R05 `05-tastytrade-desktop.png` | [Desktop platform](https://tastytrade.com/desktop-platform/) | [Image](https://images.contentstack.io/v3/assets/blt7dc2e3d4a7071563/blt17bf89b517043fec/67db129d5baf486fcf3b0a09/05_DESKTOP-PLATFORM_HERO_800x800_v01a_r1_2X.png?auto=webp&disable=upscale&format=png&quality=80) | Account summary, navigation, active symbol quote band; light-theme promotional image, use structure only. |
| R06 `06-ibkr-client-portal.jpg` | [Client Portal](https://portal.interactivebrokers.com/en/trading/client-portal.php) | [Image](https://portal.interactivebrokers.com/images/web/client-portal-desktop-q2-25.jpg?v2=) | Portfolio rail, large equity chart, performance ranges, positions. Apply Stock Lab dark palette. |
| R07 `07-ibkr-portal-ticket.png` | [Client Portal](https://portal.interactivebrokers.com/en/trading/client-portal.php) | [Image](https://portal.interactivebrokers.com/images/web/client-portal-laptop-q2-25.png) | Right ticket, readable price, side, order fields, preview. No implied unsupported functionality. |

## Additional high-priority references (open pages in browser)

- [tastytrade Desktop overview](https://support.tastytrade.com/support/s/solutions/articles/43000435198) — inspect account header, symbol strip, watchlist, navigation, trade panel and right sidebar. Save useful actual screenshots manually; help center may render images dynamically.
- [tastytrade trade review](https://support.tastytrade.com/support/s/solutions/articles/43000528791) — inspect review and cost/fee hierarchy; adapt to equity workflow, not options.
- [tastytrade web guide](https://support.tastytrade.com/support/s/solutions/articles/43000435236) — stock/ETF ticket, chart toolbar and responsive navigation.
- [tastytrade dashboard](https://support.tastytrade.com/support/s/solutions/articles/43000703140) — account history, news, scanner lists.
- [IBKR Monitor panel](https://www.ibkrguides.com/traderworkstation/monitor-panel.htm) — watchlists, portfolio, market scanners, sorting, linked symbol selection.
- [IBKR Desktop](https://www.interactivebrokers.com/en/trading/ibkr-desktop.php) — supplementary modern visual density and simplified layouts.

## Original offline concept images

- C01 [Trade workstation at 1440×900](concepts/01-trade-1440.png) — principal target composition, not exact implementation.
- C02 [Order ticket state comparison](concepts/02-ticket-states.png) — paper and blocked state visual hierarchy, controls shown only when supported.
- C03 [Portfolio at 1440×900](concepts/03-portfolio-1440.png) — account and performance arrangement.

Use actual screenshots first for similarity analysis, concepts second for Stock Lab-specific mapping. All numbers shown in concepts are illustrative, not trading recommendations. Do not copy demo values into production.
