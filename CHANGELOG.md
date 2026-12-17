# Changelog

All notable public-facing changes are documented here.

## [Unreleased]

### Removed

- All Interactive Brokers integration: the `/api/ibkr/*` proxy, Sync IBKR, live quotes, IBKR
  history bars, gateway diagnostics, the IBKR tab, and account/contract lookup.
- Live trading: Live confirm and Full auto modes, Queue Live / Transmit Live, the
  `/api/ibkr/live-order` route and its server gates, and `start_live_dashboard.ps1` /
  `start_full_auto_dashboard.ps1`. Stock Lab now records paper orders only.

### Changed

- Decluttered trade desk: five account totals, no quote tape, no desk-verdict card or workflow
  strip (the ticket's verdict bar replaces them), a one-line market-context strip, one-row trade
  ideas, eight risk rows, and no Trend/Liquidity rankings columns.
- Fee plans are broker-neutral (`Per share` / `Commission-free`); saved IBKR plans migrate.
- Paper orders now close against the latest daily bar on load and on CSV import, instead of only
  while live quotes were polling.

## [2.0.0] - 2026-12-17

### Fixed

- The trade desk no longer runs on simulated prices when IBKR is offline. It loads real,
  validated daily OHLCV from the research agent (`market_bars.json` via `/api/market-bars`).
  Simulated data is a clearly labelled DEMO fallback and is never sent to research or news review.
- Chart SMA 20/50 are computed on full history. Before, they averaged only the visible window,
  which bent SMA 50 for its first 49 bars.
- Runner tests can no longer overwrite the dashboard's real bar cache.

### Changed

- Complete broker-style redesign: a header with nav tabs, an account strip, a quote tape, a
  verdict card with workflow steps, a three-column desk, and a grouped analysis hub.
  `styles.css` was rewritten from 2,270 lines of stacked overrides to one ~790-line token system.
- The journal shows dates and readable audit summaries instead of raw JSON.
- The README was rewritten. The full gate specification moved to `docs/SAFETY_GATES.md`.

### Added

- Chart v2: price and date axes, a volume pane, entry/stop/target levels, a last-price tag,
  1M/3M/6M/1Y ranges, and a crosshair OHLC readout.
- Quote tape, sortable rankings, and keyboard shortcuts (`/` filter, `↑`/`↓` symbols).
- `PRODUCT.md`, `DESIGN.md`, and `docs/REVAMP_PLAN.md`.

### Removed

- The retired Streamlit app (`market_dashboard/dashboard.py`, `ui/`, and 10 UI-only modules
  and their tests), the `streamlit` and `plotly` dependencies, and stale handoff and plan docs.

## [1.2.0] - 2026-05-28

### Added

- Expert-mode Quant Lab workflow for safe custom strategy signal testing.
- Built-in Quant Lab strategy templates for RSI, SMA crossover, MACD, Bollinger Bands, breakout, buy-and-hold, and momentum-style tests.
- AST-based strategy validation and restricted execution with timeout protection.
- Plain-English strategy result explanations.
- Broker-style dashboard shell with quote header, watchlist, compact metric strips, and denser dark/light themes.
- Chart indicator presets with `Common`, `All`, and `Off` controls.
- Focused Quant Lab unit tests.

### Changed

- Updated the public README for version `1.2.0` and the new repo layout.
- Moved planning docs and legacy scripts into `docs/` to keep the root clean.
- Limited pytest discovery to the maintained `tests/` folder.

## [1.1.2] - 2026-05-26

- Stabilized the Streamlit dashboard experience before the Quant Lab release.
- Kept legacy release notes under `docs/archive/CHANGELOG.md`.
