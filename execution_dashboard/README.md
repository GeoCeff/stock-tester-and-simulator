# Execution dashboard

The desk starts with `..\start_all.ps1` and stops with `..\stop_all.ps1`. Both launch modes share
port 8787, so stop the running server before switching.

| Script | Mode | Can send real orders |
| --- | --- | --- |
| `..\start_all.ps1` | Safe: paper journal, plans, research | No |
| `start_ai_dashboard.ps1` | Safe, plus OpenAI news review | No |

Stock Lab has no broker connection. In the app, Mode is either **Alert only** or **Paper**:
Approve Paper records a simulated bracket order that closes against later daily bars at its stop,
target or maximum hold. Copy Plan and Export CSV hand you the bracket to review and place in your
own broker.

`start_ai_dashboard.ps1` reads `OPENAI_API_KEY` from the environment or prompts for it as a
hidden input. The key lives only in that server process. It is never written to disk or sent to
the browser.

## Paper-order gates

Approve Paper stays disabled unless the setup passes every readiness check: setup gates, day-trading
eligibility, non-zero size, buying power, the daily loss/profit limits, no imported position or open
order in the symbol, spread and slippage limits, and no panic regime. Pause blocks it too. The
research and evidence protocol is specified in [../docs/SAFETY_GATES.md](../docs/SAFETY_GATES.md).

## Local data

`data/` is gitignored because it holds your account settings and trading history:

- `app_state.json`: dashboard state, universe, account settings, paper orders
- `audit.jsonl`: append-only log of dashboard events
- `market_bars.json`, `research_*.json`: written by `run_research_agent.py`

CSV import format (daily bars; positions and open-order CSVs need at least a `symbol` column):

```csv
symbol,date,open,high,low,close,volume
AAPL,2026-06-19,210,215,208,214,52000000
```

Logic check: `node self_check.js`.
