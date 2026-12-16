# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primarily one solo operator (the owner), in two situations: a quick daily check-in after the
06:00 research run, and long sessions with the app open while the US market trades, watching
quotes and the IBKR state. Sometimes other people (friends, a mentor, a portfolio audience)
look at it and need to understand it quickly.

## Product Purpose
Stock Lab is a local research-to-execution workstation for a fixed 20-stock US universe plus
SPY. It shows what the market is doing, ranks setups, and carries one frozen research lane
(`SWING_20D / low_vol_trend`) through walk-forward validation, a protected holdout, and
prospective paper and shadow evidence. Only then can it allow a guarded, deliberately armed
IBKR order. Success means the operator always knows what the market is doing and why the
system will or will not trade, and never mistakes simulated or stale data for real data.

## Positioning
Unlike a charting app or a signal service, every trade suggestion is bound to published
evidence: exact data fingerprints, a holdout trial ID, a 30-trade paper record, and
server-enforced risk gates. "No trade" is a first-class, explained outcome.

## Operating Context
- Runs on Windows at `http://127.0.0.1:8787` (Node server, vanilla JS UI); localhost only.
- The Python research agent runs daily at 06:00 and writes `execution_dashboard/data/*.json`.
- IBKR Client Portal Gateway at `https://localhost:5000` for sync, quotes, and orders.
- Modes: Alert only, Paper, Live confirm, Full auto (locked unless enabled by environment variable).

## Capabilities and Constraints
- The first screen leads with the market: chart, rankings, regime, and news. The trade verdict
  sits beside it, not above it.
- Real daily OHLCV bars come from the research agent's validated fetch (`market_bars.json`).
  Simulated demo prices appear only when no real data exists, and are always labelled DEMO.
- Live-order, full-auto, broker-risk, and research-protocol gates are server-enforced and must
  not be weakened by UI work.
- No build step or framework; plain HTML/CSS/JS served by `server.js`.

## Evidence on Hand
Real research output in `execution_dashboard/data/` (research_agent.json, paper/shadow ledgers,
research_history.jsonl, market_bars.json). No paper trades have closed yet (0/30). Never show
fabricated performance, testimonials, or returns.

## Product Principles
1. Market first, verdict always visible.
2. Truth over polish: data source, freshness, and evidence state are always on screen.
3. "No trade" is an answer, explained in one sentence.
4. Safety gates are shown, never bypassed.
5. Explain enough that a non-owner can follow, without slowing the owner down.

## Accessibility & Inclusion
Keyboard-operable controls, visible focus, WCAG AA contrast. Gains and losses are never
conveyed by red/green colour alone (signs and labels too).
