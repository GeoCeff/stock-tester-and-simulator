# Stock Lab

A local, broker-style workstation for researching, validating, and (only when every gate passes)
executing US stock trades through Interactive Brokers.

> Education and research only. Not financial advice. Live trading stays disabled unless you
> deliberately start a live mode **and** every server-side safety gate passes.

## What it does

- **Market desk**: real daily OHLCV for a fixed 20-stock universe plus SPY, with a quote tape,
  watchlist, sortable rankings, and a candlestick chart. The chart shows SMA 20/50, volume,
  entry/stop/target levels, range presets, and a crosshair readout.
- **Verdict first**: one card says whether the desk would trade today and why not. Workflow
  steps, market regime, news context, and evidence progress sit beside it.
- **Evidence-bound research**: a frozen research lane (`SWING_20D / low_vol_trend`) goes through
  walk-forward folds, a protected holdout, and prospective paper/shadow ledgers. An order
  becomes possible only after 30 closed paper trades meet every threshold.
- **Guarded execution**: paper, live-confirm, and (locked) full-auto modes. The server rebuilds
  and re-validates every bracket against the published plan and live IBKR risk evidence.

## Quick start

Requirements: Python 3.14, Node.js 24, Windows PowerShell.

```powershell
git clone https://github.com/GeoCeff/stock-tester-and-simulator.git
cd stock-tester-and-simulator
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\run_research_agent.py   # fetch + validate real data, run research
.\start_all.ps1                                         # opens http://127.0.0.1:8787
```

Stop it with `.\stop_all.ps1`.

## Daily workflow

1. At 06:00 local time the scheduled research agent runs (`.\research_agent_task.ps1`
   registers it). It fetches completed-session data, validates and fingerprints it, advances the
   evidence ledgers, refreshes news, and writes `execution_dashboard/data/market_bars.json` for
   the desk.
2. Open Stock Lab. The account strip shows the data date and source. If no real data exists,
   every price is labelled **DEMO** and nothing simulated is sent to research or news review.
3. Read the verdict card. "No setup is ready" is a normal, explained answer.
4. During the US session, sync IBKR (Client Portal Gateway at `https://localhost:5000`) for
   live quotes, account values, and order routing.

Keyboard: `/` focuses the symbol filter, and `↑`/`↓` step through symbols.

## Data sources

| Source | Used for | Notes |
|---|---|---|
| Yahoo Finance via `yfinance` (Stooq fallback) | Research and the desk's daily bars | Real data only; incomplete sessions are excluded |
| IBKR Client Portal | Live quotes, history bars, account, orders | Optional; required for any live order |
| Yahoo Finance RSS | Symbol news gate | Unavailable news reduces a setup; it never approves one |

## Safety gates

Every research, paper-evidence, news, and broker gate is specified in
[docs/SAFETY_GATES.md](docs/SAFETY_GATES.md). Live, full-auto and AI modes are covered in
[execution_dashboard/README.md](execution_dashboard/README.md). Security model: [SECURITY.md](SECURITY.md).

## Checks

```powershell
.\.venv\Scripts\python.exe -m pytest
node execution_dashboard\self_check.js
```

CI runs both on every push (`.github/workflows/test.yml`).

## Project structure

- `market_dashboard/modules/`: data loading, indicators, strategies, research agent, model-pack export
- `run_research_agent.py`: the bounded walk-forward research run and daily repeat mode
- `execution_dashboard/`: the Stock Lab UI (`index.html`, `styles.css`, `app.js`), the local API and IBKR bridge (`server.js`), and the self-check
- `tests/`: the Python test suite
- `docs/`: safety gate specification and research log
- `PRODUCT.md`, `DESIGN.md`: product truth and the UI design system

## License

MIT. See [LICENSE](LICENSE).
