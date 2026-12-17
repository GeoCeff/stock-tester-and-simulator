# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primarily one solo operator (the owner), in two situations: a quick daily check-in after the
06:00 research run, and long sessions with the app open while the US market trades, watching
the desk. Sometimes other people (friends, a mentor, a portfolio audience)
look at it and need to understand it quickly.

## Product Purpose
Stock Lab is a local research and paper-trading workstation for a fixed 20-stock US universe plus
SPY. It shows what the market is doing, ranks setups, and carries one frozen research lane
(`SWING_20D / low_vol_trend`) through walk-forward validation, a protected holdout, and
prospective paper and shadow evidence. It connects to no broker and sends no real orders.
Success means the operator always knows what the market is doing and why the
system will or will not trade, and never mistakes simulated or stale data for real data.

## Positioning
Unlike a charting app or a signal service, every trade suggestion is bound to published
evidence: exact data fingerprints, a holdout trial ID, a 30-trade paper record, and
server-enforced risk gates. "No trade" is a first-class, explained outcome.

## Operating Context
- Runs on Windows at `http://127.0.0.1:8787` (Node server, vanilla JS UI); localhost only.
- The Python research agent runs daily at 06:00 and writes `execution_dashboard/data/*.json`.
- No broker connection. Modes: Alert only and Paper.

## Capabilities and Constraints
- The first screen leads with the market: chart, rankings, regime, and news. The trade verdict
  sits on the order ticket beside it, not above it. One number per idea; no repeated panels.
- Real daily OHLCV bars come from the research agent's validated fetch (`market_bars.json`).
  Simulated demo prices appear only when no real data exists, and are always labelled DEMO.
- Research-protocol and paper-trade risk gates must not be weakened by UI work.
- No build step or framework; plain HTML/CSS/JS served by `server.js`.

## Evidence on Hand
Real research output in `execution_dashboard/data/` (research_agent.json, paper/shadow ledgers,
research_history.jsonl, market_bars.json). No paper trades have closed yet (0/30). Never show
fabricated performance, testimonials, or returns.

## Product Principles
1. Market first, verdict always visible, nothing shown twice.
2. Truth over polish: data source, freshness, and evidence state are always on screen.
3. "No trade" is an answer, explained in one sentence.
4. Safety gates are shown, never bypassed.
5. Explain enough that a non-owner can follow, without slowing the owner down.

## Accessibility & Inclusion
Keyboard-operable controls, visible focus, WCAG AA contrast. Gains and losses are never
conveyed by red/green colour alone (signs and labels too).
