# Execution modes

The desk normally starts with `..\start_all.ps1` (safe mode) and stops with `..\stop_all.ps1`.
All modes share port 8787, so stop the running server before switching.

| Script | Mode | Can send real orders |
| --- | --- | --- |
| `..\start_all.ps1` | Safe: paper journal, plans, research | No |
| `start_live_dashboard.ps1` | Live confirm (`ENABLE_LIVE_ORDERS=1`) | Yes, after a typed `LIVE SYMBOL` confirmation |
| `start_full_auto_dashboard.ps1` | Full auto (`ENABLE_LIVE_ORDERS=1`, `ENABLE_FULL_AUTO=1`) | Yes, from Auto Scout, at most one intent per NY market day |
| `start_ai_dashboard.ps1` | Safe, plus OpenAI news review | No |

`start_ai_dashboard.ps1` reads `OPENAI_API_KEY` from the environment or prompts for it as a
hidden input. The key lives only in that server process. It is never written to disk or sent to
the browser.

## IBKR

1. Start and log into the IBKR Client Portal Gateway (default `https://localhost:5000/v1/api`;
   override with `$env:IBKR_BASE`). IBKR Desktop on its own is not the Client Portal Gateway.
2. Start a mode above, then click `Sync IBKR`.
3. If sync fails, the `IBKR Checklist` tab probes the usual gateway ports and names the blocker.

TLS verification is skipped only for a gateway on `localhost`, because its certificate is
self-signed. Any other `IBKR_BASE` host must present a valid certificate.

## Live-order gates

The server rejects a live order unless all of these hold: it was started with
`ENABLE_LIVE_ORDERS=1`; IBKR is authenticated; an account is selected; the exact stock contract
is verified; readiness gates pass; a manual order carries the exact `LIVE SYMBOL` confirmation;
research/model risk is at most 1%; time in force is `DAY` for day trades and `GTC` otherwise;
current P&L, net liquidation and available funds are confirmed; there is no duplicate position
or active order; the spread is at most 20 bps; the daily loss is above -2%; and the quantity fits
the published stop-risk budget. Only one live submission can be in flight. The broker payload is
rebuilt from an allowlist after validation. An order counts as submitted only when every IBKR
response row has an order ID, and IBKR precautionary warnings cannot be acknowledged through
this server. The full specification is in [../docs/SAFETY_GATES.md](../docs/SAFETY_GATES.md).

Test every order type at paper or live-small size before scaling.

## Local data

`data/` is gitignored because it can hold account IDs and trading history:

- `app_state.json`: dashboard state, universe, account settings, tracked orders, conids
- `audit.jsonl`: append-only log of dashboard events and every live-order intent and response
- `market_bars.json`, `research_*.json`: written by `run_research_agent.py`

CSV import format:

```csv
symbol,date,open,high,low,close,volume
AAPL,2026-06-19,210,215,208,214,52000000
```

Logic check: `node self_check.js`.
