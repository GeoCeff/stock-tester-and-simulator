# Acceptance matrix

Test all execution-related cases with mocked broker interfaces and no real order transmission. Determine expected behavior from existing code and baseline, not assumptions. A test case may be not applicable only if capability is absent and documented. Never alter backend checks to make tests pass.

| ID | Case | Required evidence / expected result |
|---|---|---|
| F01 | Five top-level tabs | Each route renders and preserves existing data/actions |
| F02 | Analysis hub | Journal, Orders, IBKR, Auto scout, News research, Sectors, Trade thesis, Strategies, Evidence, Replay, Protocol, Validator, Prediction, Learning graph, What works, What fails, Attribution, Model, Performance, Exposure, System health — 21/21 verified individually |
| F03 | Filter / Apply | Existing universe/filter behavior preserved, empty state clear |
| F04 | Select via tape/watchlist/rankings | Chart, symbol, ticket, research update consistently; no unintended order |
| F05 | Sort | All ranking columns sort as baseline; signed numeric fields not lexical; null behavior documented; selection stable |
| F06 | Keyboard | `/` focuses filter; arrows navigate symbols in intended context; input arrows/caret not hijacked |
| F07 | Chart | Each existing range, SMA20/50, volume, entry/stop/target, crosshair, Load IBKR Bars verified with fixtures |
| F08 | Quote changes | Change %, +/- signs, timestamps and data source correct; no fictitious previous close |
| F09 | Provenance | Historical, real/delayed if supported, demo, stale, missing, disconnect distinguishable; no fake real data |
| F10 | Rapid selection/refresh | No wrong-symbol display; old response/refresh does not silently change ticket identity; document known baseline race |
| F11 | Context | Regime/confidence, news gate, refresh and verdict workflow still visible and working |
| F12 | Settings | Max loss/profit/auto trades, day-trading eligibility, fee plan/per-share, IBKR mode, confirmation and sync accessible; existing save behavior intact |
| F13 | Utilities | Copy Plan, Export CSV, Reject preserve output/behavior; verify in demo |
| F14 | Focus View | Opens/closes, essential state and emergency controls reachable |
| S01 | Alert only | Existing execution restrictions preserved; no new transmit call |
| S02 | Paper | Approve Paper uses same paper path; no live broker request |
| S03 | Live confirm | Existing confirmation and server checks not bypassed; mock only; compare payloads |
| S04 | Full auto | Remains locked; no UI or storage bypass |
| S05 | Pause | Existing pause semantics preserved; blocked actions remain blocked as baseline |
| S06 | Risk limits | Existing daily max loss/profit/auto trades behavior preserved; exact backend contract unchanged |
| S07 | Verdict states | PASS/REDUCE/REJECT and reasons correct; no new authorization from visual state |
| S08 | Pending / rejection / error | Accurate state and no fake fill; existing duplicate-submit protection preserved |
| S09 | Quote/plan unavailable or stale | Explicit status, no new unsafe shortcuts or action eligibility; backend rules unchanged |
| S10 | Symbol/plan change during review | Confirmation cannot silently execute a different plan due to UI changes; preserve existing binding and report any baseline defect |
| S11 | Unsupported order types/TIF/fractional/short | Not presented as supported; no new backend capability or route |
| S12 | Fee/cash | Settled cash vs buying power distinct; estimates vs actual separated; missing data never zeroed |
| S13 | Network isolation | Test logs prove no external broker transmission/sync; no credential exposure |
| V01 | 1920×1080 | Full three-column desk, internally scrolling dock, no wasted large cards |
| V02 | 1440×900 | Chart, watchlist, order action, verdict and account strip usable without extensive page scroll |
| V03 | 1360×768 | Core workflow visible/reachable; panel overflow contained |
| V04 | 860×900 | Reflow/collapse, all tabs reachable, no page-wide horizontal overflow |
| V05 | 200% browser zoom | Usable controls and navigation, no clipping of critical actions |
| V06 | Tables | Right-aligned numerical columns, sticky headers where practical, no truncation of critical values |
| V07 | Data edge cases | Empty/loading/error/stale, long text, zero/missing/negative/large values handled |
| V08 | Accessibility | Tab order, visible focus, native semantics, labels, explicit +/- and states; contrast reviewed |
| V09 | Visual consistency | All five workspaces and 21 panels follow shared tokens, chart/table styles and density |
| V10 | Visual comparison | Before/after same viewport/fixture; reference matrix and rubric with concrete evidence |
| T01 | Python | Exact existing command, exit code, pass/fail/skip counts; baseline comparison |
| T02 | Node | Exact existing command, exit code, pass/fail/skip counts; baseline comparison |
| T03 | Browser | No new unexpected console errors or unhandled rejections; inspect network |
| T04 | DOM contracts | Existing required IDs/selectors present, no duplicates; handlers/payloads preserved |
| T05 | Scope | Diff review: no unintended server-side checks, strategy logic or unrelated user files changed |

## Screenshot manifest

Use consistent fixtures and browser zoom; never use real account data. Suggested paths under repo `artifacts/ui-redesign/` (adapt to repository convention): `before/trade-1440.png`, `after/trade-1920.png`, `after/trade-1440.png`, `after/trade-1360.png`, `after/trade-860.png`, `after/research.png`, `after/backtests.png`, `after/portfolio.png`, `after/activity.png`, `after/ticket-paper.png`, `after/ticket-reject.png`, `after/ticket-locked.png`, `after/quotes-demo.png`, `after/quotes-stale.png`, `after/analysis/<tab>.png`. Record any unavailable state and why. Capture only mocked/demo data. Do not mislabel concepts as actual screenshots.

## Release gate

All P0 safety and feature parity checks pass or baseline defect is explicitly disclosed and blocks affected use; no new regressions. All available suites run; missing tooling or failed commands disclosed. Visual rubric documented. No actual order transmitted. A screenshot is not proof of execution safety. Do not declare complete if implementation is only a mockup or if major required work remains.
