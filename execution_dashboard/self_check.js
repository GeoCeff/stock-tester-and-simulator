const assert = require("assert");
const fs = require("fs");
const path = require("path");
const app = require("./app.js");
const { NEWS_TERMS, validateLocalRequest, validateModelPack, validateResearchAgent, parseRssItems, filterRelevantNews, mergeNews, conservativeAiAction, agentNewsSnapshot, validMarketBars } = require("./server.js");

const rows = app.generateSampleData(new Date("2026-06-19"), 260);
const analysis = app.analyze(rows);

assert.equal(app.formatMoney(undefined), "-", "missing money must not masquerade as zero");
assert.equal(app.formatMoney(0), "$0.00", "real zero money should remain visible");
assert.equal(app.formatPct(undefined), "-", "missing percentages must not masquerade as zero");
assert.equal(app.formatPct(0), "0.00%", "real zero percentages should remain visible");
assert.equal(app.DEFAULT_UNIVERSE.length, 20, "default research universe should be diversified");
assert(app.DEFAULT_UNIVERSE.every((symbol) => NEWS_TERMS[symbol]?.length), "every default symbol needs company news terms");
assert.equal(validateLocalRequest({ headers: { host: "127.0.0.1:8787" } }).ok, true);
assert.equal(validateLocalRequest({ headers: { host: "localhost:8787", origin: "http://localhost:8787" } }).ok, true);
assert.equal(validateLocalRequest({ headers: { host: "evil.example:8787" } }).ok, false);
assert.equal(validateLocalRequest({ headers: { host: "127.0.0.1:8787", origin: "null" } }).ok, false);
assert(rows.length > 1000, "sample data should include multiple symbols");
assert(analysis.metrics.length >= 5, "analysis should rank stocks");
assert(["BULLISH", "NEUTRAL", "BEARISH", "PANIC"].includes(analysis.regime.regime), "regime should be classified");
assert(analysis.setups.some((setup) => setup.style === "SWING_5D"), "swing setups should exist");
assert(analysis.setups.every((setup) => setup.gates && setup.entry > setup.stop && setup.target > setup.entry), "setups need gates and bracket prices");
assert(analysis.setups.every((setup) => setup.learning && setup.gates.tradeLearning), "trade learning graph should be attached");
assert(analysis.setups.every((setup) => setup.strategyStats && setup.gates.strategyValidation), "learning gates should be attached");
const sampleSetup = analysis.setups.find((setup) => setup.style === "SWING_5D");
assert(app.tradeFeatures(sampleSetup).probabilityBucket, "trade features should label probability buckets");
assert(analysis.metrics.some((metric) => metric.sector === "Healthcare"), "healthcare/medicine sector should be separated");
assert(analysis.setups.every((setup) => setup.fees && Number.isFinite(setup.fees.roundTrip)), "fee estimates should be attached");
assert.equal(analysis.setups.find((setup) => setup.style === "DAY_TRADE").gates.dayTrading, "reject");
assert(Number.isFinite(app.rsi(rows.filter((row) => row.symbol === "AAPL"), 14)), "RSI should be numeric");
const research = app.buildResearchSnapshot(rows, ["AAPL", "NVDA"]);
assert.equal(research.research_version, "ai-research-v1");
assert(research.symbols.AAPL.technical.sma50 > 0, "research snapshot should include SMA50");
assert(["pass", "reduce", "reject"].includes(research.symbols.AAPL.action), "research action should gate setups");
const contextPanel = app.researchPanelContent({ symbol: "AAPL", style: "SWING_20D" }, research.symbols.AAPL, null);
assert.equal(contextPanel.label, "Context veto");
assert.equal(contextPanel.action, research.symbols.AAPL.action === "pass" ? "clear" : research.symbols.AAPL.action);
assert(contextPanel.summary.includes("not a trade approval"), "local context must not look like trade authorization");
const candidatePanel = app.researchPanelContent(
  { symbol: "AAPL", style: "SWING_20D" },
  research.symbols.AAPL,
  { news_action: "reduce" }
);
assert.equal(candidatePanel.label, "News gate");
assert.equal(candidatePanel.action, "reduce", "an exact candidate must show its embedded news gate");
const graph = app.learningGraph([
  { pnl: 10, returnPct: 0.01, learningNodes: ["style:SWING_5D", "regime:BULLISH"] },
  { pnl: -5, returnPct: -0.01, learningNodes: ["style:SWING_5D", "regime:BEARISH"] }
]);
assert(graph.nodes.some((node) => node.id === "style:SWING_5D"), "learning graph should create nodes");
assert(graph.edges.some((edge) => edge.id.includes("style:SWING_5D")), "learning graph should create edges");

const imported = app.parseCsv("symbol,date,open,high,low,close,volume\nTST,2026-06-18,10,11,9,10.5,100000\n");
assert.equal(imported[0].symbol, "TST");
assert.equal(imported[0].close, 10.5);
const healthcare = app.parseCsv("symbol,date,open,high,low,close,volume\nLLY,2026-06-18,900,920,890,915,3000000\n");
assert.equal(healthcare[0].sector, "Healthcare");

const modelStyle = { enabled: false, holding_period: 0, min_probability: 0, stop_atr: 0, target_r: 0, risk_pct: 0, acceptance: { status: "reject" } };
const modelPack = {
  schema_version: 1,
  created_at: "2026-06-21T00:00:00Z",
  model_version: "self-check",
  universe: app.DEFAULT_UNIVERSE,
  styles: Object.fromEntries(["DAY_TRADE", "OVERNIGHT_1D", "SWING_5D", "SWING_20D"].map((style) => [style, { ...modelStyle }]))
};
assert.equal(validateModelPack(modelPack).ok, true);
assert.equal(validateModelPack({ ...modelPack, universe: modelPack.universe.slice(1) }).ok, false);
assert.equal(validateModelPack({ ...modelPack, styles: { ...modelPack.styles, SWING_5D: { ...modelStyle, enabled: true, stop_atr: 2, target_r: 2, risk_pct: 0.02 } } }).ok, false);
assert.equal(validateModelPack({ ...modelPack, styles: { ...modelPack.styles, SWING_5D: { ...modelStyle, enabled: true, risk_pct: 2 } } }).ok, false);
assert.equal(validateModelPack({ ...modelPack, symbol_overrides: { AAPL: { max_position_weight: 0.06 } } }).ok, false);
const researchAgent = {
  schema_version: 1,
  created_at: "2026-07-25T00:00:00Z",
  universe: app.DEFAULT_UNIVERSE,
  data_provenance: { source: "Yahoo Finance", is_demo: false, dataset_sha256: "a".repeat(64) },
  entries: [{ symbol: "AAPL", side: "LONG", style: "SWING_5D", signal_date: "2026-07-25", entry: 200, stop: 190, target: 220, risk_pct: 0.005 }]
};
assert.equal(validateResearchAgent(researchAgent).ok, true);
assert.equal(validateResearchAgent({ ...researchAgent, entries: [{ ...researchAgent.entries[0], risk_pct: 0.02 }] }).ok, false);
assert.equal(validateResearchAgent({ ...researchAgent, entries: [{ ...researchAgent.entries[0], stop: 210 }] }).ok, false);
const evidenceSummary = app.researchEvidence({
  styles: { SWING_20D: { strategy: "low_vol_trend", metrics: { holdout_exposed: false, execution_plan: {} }, acceptance: { status: "reject" } } },
  development_diagnostics: [{ style: "SWING_20D", strategy: "low_vol_trend", signal_status: "pass", execution_status: "pass", execution_plan: { development: { trades: 30 } } }],
  paper_evidence: { status: "warming_up", current_closed_trades: 0 },
  shadow_evidence: { status: "warming_up", current_closed_trades: 1, by_plan: { "exact-plan": { closed_trades: 1, symbols: 1, evidence_span_days: 0, expectancy: -0.05 } } },
  shadow_entries: [{ plan_id: "exact-plan" }, { plan_id: "exact-plan" }],
  data_provenance: { source: "Yahoo Finance", provider_client: "yfinance 1.2.0", is_demo: false, dataset_sha256: "abc123", coverage: { AAPL: { first: "2020-01-01", last: "2026-07-28" } } },
  holdout: { id: "held-back" }
});
assert.equal(evidenceSummary.executionStatus, "pass");
assert.equal(evidenceSummary.providerClient, "yfinance 1.2.0");
assert.equal(evidenceSummary.holdoutExposed, false, "a rolling protected window must not masquerade as an exposed final holdout");
assert.equal(evidenceSummary.shadowClosed, 1, "shadow evidence should remain visible but separate from qualifying paper evidence");
assert.deepEqual(evidenceSummary.currentShadowPlanIds, ["exact-plan"], "current shadow lanes should be deduplicated from published entries");
assert.equal(evidenceSummary.plan.development.trades, 30, "evidence summary should recover cooldown plan metrics from diagnostics");
assert(evidenceSummary.nextAction.includes("materially new data"), "protected holdout should name the next valid evidence");
assert.equal(app.researchEvidence({
  styles: { SWING_20D: { strategy: "low_vol_trend", metrics: { holdout_exposed: true, execution_plan: { development: {}, final: { trades: 12 } } }, acceptance: { status: "pass" } } },
  paper_evidence: { status: "warming_up" }
}).plan.development_validation.trades, 12, "published execution plans should label their final development fold consistently");
assert.equal(agentNewsSnapshot(researchAgent).symbols.AAPL.action, "pass");
assert.equal(mergeNews({ action: "pass" }, { status: "news_unavailable", items: [], error: "offline" }).action, "news_unavailable");
assert.equal(mergeNews({ action: "pass" }, { status: "ok", items: [{ sentiment: "negative" }], error: "" }).action, "reduce");
assert.equal(conservativeAiAction("news_unavailable", "pass"), "news_unavailable");
assert.equal(conservativeAiAction("pass", "reject"), "reject");
assert.equal(parseRssItems("<rss><channel><item><title>AAPL shares rise</title><link>https://example.com</link><pubDate>today</pubDate></item></channel></rss>")[0].sentiment, "positive");
const newsNow = Date.parse("2026-07-25T12:00:00Z");
const filteredNews = filterRelevantNews("NVDA", [
  { title: "NuScale Power may double", published_at: "2026-07-25T10:00:00Z" },
  { title: "Nvidia signs new AI customers", published_at: "2026-07-25T09:00:00Z" },
  { title: "Nvidia launches an older product", published_at: "2026-07-20T09:00:00Z" }
], newsNow);
assert.deepEqual(filteredNews.map((item) => item.title), ["Nvidia signs new AI customers"]);
assert(app.dailyLimitReasons({ equity: 1000, dailyLossLimit: 0.02, dailyMaxLossDollars: 25, dayPL: -30, dailyProfitTargetDollars: 0, dailyMaxProfitDollars: 0 })[0].includes("daily max loss"));
assert(app.dailyLimitReasons({ equity: 1000, dailyLossLimit: 0.02, dailyMaxLossDollars: 0, dayPL: 55, dailyProfitTargetDollars: 50, dailyMaxProfitDollars: 0 })[0].includes("profit target"));
assert.equal(app.estimateSetupFees(10, 20, 22).roundTrip > 0, true);

const dashboardHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const dashboardJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const launcher = fs.readFileSync(path.join(__dirname, "..", "start_all.ps1"), "utf8");
assert(dashboardHtml.includes("<title>Stock Lab — Research & Execution</title>"), "unified dashboard title should be present");
assert(dashboardHtml.includes('id="workspace"') && dashboardHtml.includes('id="analysis-hub"'), "primary navigation targets should exist");
assert(dashboardHtml.includes('id="summary-primary-strategy"') && dashboardHtml.includes('data-tab="protocol"'), "research focus and fixed protocol should be visible");
assert(!/ibkr|live-submit|queue-live|FULL_AUTO|LIVE_WITH_CONFIRM/i.test(dashboardHtml + dashboardJs.replace(/IBKR_LITE|"ibkrMode"/g, "")), "broker connectivity and live trading must stay removed");
assert(!dashboardHtml.includes('data-tab="optimizer"') && !dashboardJs.includes("optimizerResults"), "dashboard should not encourage nearby-rule optimization");
assert(dashboardJs.includes('location.protocol === "file:"') && dashboardJs.includes("location.replace(API_BASE)"), "direct file launches should recover into the local server");
assert(!launcher.includes("8501"), "the unified launcher must not start the retired Streamlit UI");
assert.equal((launcher.match(/Start-Process "http:/g) || []).length, 1, "the unified launcher should open one browser application");

const realBars = validMarketBars({ is_demo: false, created_at: "2026-12-17T00:00:00Z", bars: {
  AAPL: [{ date: "2026-12-14", open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }, { date: "bad", open: 1, high: 1, low: 1, close: 1, volume: 1 }, { date: "2026-12-15", open: 1, high: 2, low: 0.5, close: -1, volume: 1 }],
  "../x": [{ date: "2026-12-15", open: 1, high: 1, low: 1, close: 1, volume: 1 }]
} });
assert.deepEqual(Object.keys(realBars.bars), ["AAPL"], "market bars must reject unsafe symbol names");
assert.equal(realBars.bars.AAPL.length, 1, "market bars must drop malformed dates and non-positive prices");
assert.equal(realBars.latestDate, "2026-12-14");
assert.equal(validMarketBars({ is_demo: true, bars: realBars.bars }), null, "demo bars must never be served as real market data");

const dollarPreview = require("./dollar-preview.js");
const preview = dollarPreview(50, 99, 100, 0.20);
assert.deepStrictEqual(preview, { shares: 0.5, value: 50, spread: 0.5, breakEven: 100.4, drag: 0.7 });
assert(dollarPreview(50, 142.50, 142.84, 0.20).value <= 50, "fractional estimate cannot exceed budget");
assert.equal(dollarPreview(50, 101, 100, 0), null, "reject crossed quotes");
assert.equal(dollarPreview(50, 100, 100, -1), null, "reject negative fees");
assert.equal(dollarPreview(50, NaN, 100, 0), null, "reject missing prices");
assert.equal(dollarPreview(50, Infinity, 100, 0), null, "reject non-finite bid");
assert.equal(dollarPreview(0, 99, 100, 0), null, "reject zero budget");
assert.equal(dollarPreview(0.00005, 99, 100, 0), null, "reject budget below 0.000001 share increment");

const evalBase = dollarPreview.evaluate(50, 99, 100, 0.20);
assert.equal(evalBase.ok, true);
assert.equal(evalBase.shares, 0.5);
assert.equal(evalBase.value, 50);
assert.equal(evalBase.spread, 0.5);
assert.equal(evalBase.drag, 0.7);
assert(Math.abs(evalBase.dragPctOfCost - 1.4) < 1e-10, "drag % must use actual share cost as denominator");
assert.equal(evalBase.breakEven, 100.4);
assert.equal(evalBase.breakEvenCeil, 100.4);
assert(Math.abs(evalBase.breakEvenPctFromBid - ((100.4 - 99) / 99 * 100)) < 1e-10, "break-even % must use current bid as denominator");
assert(Math.abs(evalBase.breakEvenPctFromAsk - 0.4) < 1e-10, "break-even % vs ask must be distinct from bid");
assert.equal(evalBase.exit.status, "empty", "absent exit must leave exit empty without breaking basic estimates");

const evalBreakEven = dollarPreview.evaluate(50, 99, 100, 0.20, 100.40);
assert.equal(evalBreakEven.ok, true);
assert.equal(evalBreakEven.exit.status, "ok");
assert(Math.abs(evalBreakEven.exit.netPnl) < 1e-10, "exact break-even exit must yield zero net P/L");
assert.equal(dollarPreview.format.signedMoney(evalBreakEven.exit.netPnl, evalBreakEven.value), "$0.00");
assert.equal(dollarPreview.format.percent(evalBreakEven.exit.netPnlPct, { signed: true }), "0.00%");

const evalPositive = dollarPreview.evaluate(50, 99, 100, 0.20, 102);
assert(Math.abs(evalPositive.exit.netPnl - 0.8) < 1e-10, "positive exit net P/L must subtract round-trip fees");
assert(Math.abs(evalPositive.exit.netPnlPct - 1.6) < 1e-10, "positive exit net P/L % must use actual share cost");
assert.equal(dollarPreview.format.signedMoney(evalPositive.exit.netPnl, evalPositive.value), "+$0.80");
assert.equal(dollarPreview.format.percent(evalPositive.exit.netPnlPct, { signed: true }), "+1.60%");

const evalNegative = dollarPreview.evaluate(50, 99, 100, 0.20, 99);
assert(Math.abs(evalNegative.exit.netPnl - (-0.7)) < 1e-10, "exiting immediately at bid must match negative drag");
assert(Math.abs(evalNegative.exit.netPnlPct - (-1.4)) < 1e-10, "immediate exit P/L % must match negative drag %");
assert.equal(dollarPreview.format.signedMoney(evalNegative.exit.netPnl, evalNegative.value), "-$0.70");
assert.equal(dollarPreview.format.percent(evalNegative.exit.netPnlPct, { signed: true }), "-1.40%");

const evalInvalidExit = dollarPreview.evaluate(50, 99, 100, 0.20, -5);
assert.equal(evalInvalidExit.ok, true, "invalid optional exit must not break basic estimates");
assert.equal(evalInvalidExit.drag, 0.7);
assert.equal(evalInvalidExit.exit.status, "invalid");
assert.equal(dollarPreview.evaluate(50, 99, 100, 0.20, NaN).exit.status, "invalid");
assert.equal(dollarPreview.evaluate(50, 99, 100, 0.20, 0).exit.status, "invalid");
assert.equal(dollarPreview.evaluate(50, 99, 100, 0.20, Infinity).exit.status, "invalid");
assert.equal(dollarPreview.evaluate(50, 99, 100, 0.20, "").exit.status, "empty");

assert.equal(dollarPreview.evaluate(50, null, 100, 0.20).errorCode, "missing_quote");
assert.equal(dollarPreview.evaluate(50, 101, 100, 0).errorCode, "crossed_quote");
assert.equal(dollarPreview.evaluate(50, 99, 100, -0.01).errorCode, "invalid_input");
assert.equal(dollarPreview.evaluate(0.00005, 99, 100, 0).errorCode, "below_min_share");

const evalFrac = dollarPreview.evaluate(50, 142.50, 142.84, 0.20);
assert.equal(evalFrac.ok, true);
assert.equal(evalFrac.shares, 0.350042);
assert(evalFrac.value <= 50, "fractional share cost must not exceed budget");
assert(evalFrac.breakEven > 143.41 && evalFrac.breakEven < 143.42, "fractional break-even must fall between $143.41 and $143.42");
assert.equal(evalFrac.breakEvenCeil, 143.42, "rounded-up exit must ceil to the next whole cent");
assert.equal(dollarPreview.format.exactPrice(evalFrac.breakEven), "$143.4114", "exact break-even must not look rounded down");
assert(evalFrac.breakEvenCeilPctFromBid > evalFrac.breakEvenPctFromBid, "rounded-up exit % from bid must exceed exact break-even %");

const evalSubCentLoss = dollarPreview.evaluate(50, 142.50, 142.84, 0.20, 143.41);
assert(evalSubCentLoss.exit.netPnl < 0, "rounded-down $143.41 exit must be a loss, not break-even");
assert.equal(dollarPreview.format.signedMoney(evalSubCentLoss.exit.netPnl, evalSubCentLoss.value), "-$0.0005", "tiny negative P/L must never render as false zero");
assert.equal(dollarPreview.format.percent(evalSubCentLoss.exit.netPnlPct, { signed: true }), "-0.0010%", "tiny negative P/L % must never render as false zero");

const evalSubCentGain = dollarPreview.evaluate(50, 142.50, 142.84, 0.20, 143.42);
assert(evalSubCentGain.exit.netPnl > 0, "rounded-up $143.42 exit must not lose money");
assert.equal(dollarPreview.format.signedMoney(evalSubCentGain.exit.netPnl, evalSubCentGain.value), "+$0.0030", "tiny positive P/L must never render as false zero");
assert.equal(dollarPreview.format.percent(evalSubCentGain.exit.netPnlPct, { signed: true }), "+0.01%", "tiny positive P/L % must never render as false zero");

const evalZeroCost = dollarPreview.evaluate(50, 100, 100, 0, 100);
assert.equal(evalZeroCost.drag, 0);
assert.equal(evalZeroCost.dragPctOfCost, 0);
assert.equal(evalZeroCost.breakEvenPctFromBid, 0);
assert.equal(dollarPreview.format.unsignedMoney(evalZeroCost.drag), "$0.00");
assert.equal(dollarPreview.format.percent(evalZeroCost.dragPctOfCost), "0.00%");
assert.equal(dollarPreview.format.signedMoney(-0), "$0.00");
assert.equal(dollarPreview.format.percent(-0, { signed: true }), "0.00%");
assert.equal(dollarPreview.format.exactPrice(100.4000001), ">$100.40", "sub-microcent overshoot must not masquerade as exact cent");
assert.equal(dollarPreview.format.unsignedMoney(NaN), "—");
assert.equal(dollarPreview.format.signedMoney(Infinity), "—");
assert.equal(dollarPreview.format.percent(NaN, { signed: true }), "—");

assert(dashboardHtml.includes('id="dollar-preview"') && dashboardHtml.includes('src="dollar-preview.js"'));
assert(dashboardHtml.includes('data-field="exitBid"') && dashboardHtml.includes('data-output="dragPct"') && dashboardHtml.includes('data-output="breakEvenPctBid"'));

// Order plan / CSV provenance labeling checks (pure helpers, no network or live quotes).
const expectedCsvHeaders = ["role", "action", "symbol", "secType", "exchange", "currency", "orderType", "quantity", "limitPrice", "stopPrice", "estimatedFee", "timeInForce", "transmit", "notes"];
const demoProv = app.planProvenance(sampleSetup, { dataSource: "demo", asOfDate: "2026-06-19", provider: "Yahoo Finance" });
assert.equal(demoProv.kind, "demo");
assert.equal(demoProv.isDemo, true);
assert.equal(demoProv.badge, "DEMO ONLY");
assert.equal(demoProv.provider, "", "demo provenance must not attach a real provider name");
assert(demoProv.sourceLabel.includes("DEMO ONLY") && demoProv.sourceLabel.includes("2026-06-19"));

const demoPlan = app.orderPlanText(sampleSetup, { dataSource: "demo", asOfDate: "2026-06-19" });
assert(demoPlan.split("\n")[0].includes("DEMO ONLY") && demoPlan.split("\n")[0].includes("SIMULATED / EDUCATIONAL") && demoPlan.split("\n")[0].includes("NOT FOR REAL ORDERS"), "demo order plan title must warn it is simulated and not for real orders");
assert(demoPlan.includes(`Data source: ${demoProv.sourceLabel}`), "demo order plan must include explicit data source line");
assert(demoPlan.includes(`BUY ${sampleSetup.shares} ${sampleSetup.symbol}`), "demo order plan must keep existing order numbers unchanged");
assert(!/place it in your broker|review in your broker/i.test(demoPlan), "demo order plan must not encourage broker placement");

const demoRows = app.orderPlanRows(sampleSetup, { dataSource: "demo", asOfDate: "2026-06-19" });
assert.deepStrictEqual(demoRows[0], expectedCsvHeaders, "CSV schema/columns must remain unchanged");
assert.equal(demoRows.length, 4, "CSV must keep header + 3 bracket rows");
for (const row of demoRows.slice(1)) {
  assert.equal(row[12], "false", "CSV transmit column must stay false");
  assert(row[13].includes("DEMO ONLY") && row[13].includes("simulated/educational") && row[13].includes("NOT for real orders") && row[13].includes("2026-06-19"), "every demo CSV row note must disclose simulated/educational demo provenance and date");
  assert(!/place it in your broker|review in your broker/i.test(row[13]), "demo CSV row notes must not encourage broker placement");
  assert(row.every((cell) => !/^[=+\-@\r\n\t]/.test(String(cell)) && !/<script|javascript:/i.test(String(cell))), "CSV cells must not contain executable output");
}

const realProvKnown = app.planProvenance(sampleSetup, { dataSource: "research", asOfDate: "2026-12-14", provider: "Yahoo Finance" });
assert.equal(realProvKnown.kind, "daily");
assert.equal(realProvKnown.isDemo, false);
assert.equal(realProvKnown.badge, "DAILY BARS");
assert(realProvKnown.sourceLabel.includes("Yahoo Finance") && realProvKnown.sourceLabel.includes("2026-12-14"));
const realPlanKnown = app.orderPlanText(sampleSetup, { dataSource: "research", asOfDate: "2026-12-14", provider: "Yahoo Finance" });
assert(realPlanKnown.includes("NOT a live quote") && realPlanKnown.includes("No order approval") && realPlanKnown.includes("Yahoo Finance") && realPlanKnown.includes("2026-12-14"));
assert(!/place it in your broker/i.test(realPlanKnown), "daily-bar order plan must not encourage broker placement");
const realRowsKnown = app.orderPlanRows(sampleSetup, { dataSource: "research", asOfDate: "2026-12-14", provider: "Yahoo Finance" });
assert.deepStrictEqual(realRowsKnown[0], expectedCsvHeaders);
for (const row of realRowsKnown.slice(1)) {
  assert.equal(row[12], "false", "daily-bar CSV transmit must stay false");
  assert(row[13].includes("daily bars") && row[13].includes("Yahoo Finance") && row[13].includes("2026-12-14") && row[13].includes("not live quote") && row[13].includes("no order approval"));
}
assert.equal(realRowsKnown[1][7], demoRows[1][7], "provenance labeling must keep share quantity unchanged");
assert.equal(realRowsKnown[1][8], demoRows[1][8], "provenance labeling must keep limitPrice unchanged");
assert.equal(realRowsKnown[2][8], demoRows[2][8], "provenance labeling must keep profit_target limitPrice unchanged");
assert.equal(realRowsKnown[3][9], demoRows[3][9], "provenance labeling must keep stopPrice unchanged");
assert.equal(realRowsKnown[1][10], demoRows[1][10], "provenance labeling must keep estimatedFee unchanged");

const realProvNoMeta = app.planProvenance(sampleSetup, { dataSource: "research", asOfDate: "bad-date", provider: "" });
assert(realProvNoMeta.sourceLabel.includes("source unknown") && realProvNoMeta.sourceLabel.includes("date unknown"), "missing provider/date must not be invented");

const staleProv = app.planProvenance(sampleSetup, { dataSource: "research", asOfDate: "2026-01-02", provider: "Yahoo Finance", stale: true });
assert.equal(staleProv.kind, "stale");
assert(staleProv.badge.includes("STALE") && staleProv.csvNote.includes("STALE"));

const csvProv = app.planProvenance(sampleSetup, { dataSource: "csv", asOfDate: "2026-12-10" });
assert.equal(csvProv.kind, "csv");
assert(csvProv.sourceLabel.includes("imported CSV") && csvProv.sourceLabel.includes("source unverified") && csvProv.sourceLabel.includes("2026-12-10"));

const unavailableProv = app.planProvenance(sampleSetup, { dataSource: "research", asOfDate: "", unavailable: true });
assert.equal(unavailableProv.kind, "unavailable");
assert.equal(unavailableProv.badge, "SOURCE UNAVAILABLE");
assert(unavailableProv.csvNote.includes("Source unavailable") && unavailableProv.csvNote.includes("date unknown"));

for (const unknownSrc of ["unknown", "live", "", null]) {
  const unknownProv = app.planProvenance(sampleSetup, { dataSource: unknownSrc, asOfDate: "" });
  assert.equal(unknownProv.kind, "unknown", `source ${String(unknownSrc)} must stay unknown and never become live`);
  assert.equal(unknownProv.badge, "UNKNOWN SOURCE");
  assert(unknownProv.disclaimer.includes("Not a live quote") && unknownProv.disclaimer.includes("no order approval"));
  const unknownRows = app.orderPlanRows(sampleSetup, { dataSource: unknownSrc, asOfDate: "" });
  for (const row of unknownRows.slice(1)) {
    assert.equal(row[12], "false");
    assert(row[13].includes("Unknown source") && row[13].includes("not live quote") && row[13].includes("no order approval"));
    assert(row.every((cell) => !/^[=+\-@\r\n\t]/.test(String(cell))));
  }
}

const sanitizedProvider = app.planProvenance(sampleSetup, { dataSource: "research", asOfDate: "2026-12-14", provider: "Feed\r\n=CMD()" });
assert(!/[\r\n]/.test(sanitizedProvider.sourceLabel) && !/[\r\n]/.test(sanitizedProvider.csvNote), "control chars in provider must not inject lines");

assert(app.decisionActionText(sampleSetup, { ok: true, reason: "passes with reduced sizing" }, { dataSource: "demo" }).includes("DEMO ONLY"));
assert(app.decisionActionText(sampleSetup, { ok: true, reason: "all checks pass" }, { dataSource: "research", asOfDate: "2026-12-14" }).includes("not a live quote"));

assert(!dashboardJs.includes("Review and place it in your broker yourself."), "legacy encouraging broker text must be removed");
assert(!dashboardJs.includes('"Review in your broker"'), "legacy CSV broker text must be removed");

// Watchlist pinned shortlist checks (pure helpers with synthetic symbols only).
assert.equal(typeof app.WATCHLIST_PINS_KEY, "string");
assert(app.WATCHLIST_PINS_KEY && app.WATCHLIST_PINS_KEY !== "spa_state", "pinned symbols must use a separate localStorage key");

assert.deepStrictEqual(
  app.parsePinnedSymbols('["alpha", " BETA ", "ALPHA", "sym.1", "SYM-2", 42, null, "", "<script>", "BAD SPACE", "BAD_UNDERSCORE"]'),
  ["ALPHA", "BETA", "SYM.1", "SYM-2"],
  "pin parser must normalize, deduplicate, and discard malformed entries"
);
for (const malformed of ["", "{broken", "null", "123", "{}", "true", null, undefined]) {
  assert.deepStrictEqual(app.parsePinnedSymbols(malformed), [], `malformed pin storage (${String(malformed)}) must fall back to empty list`);
}

const memStore = (() => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    keys: () => [...map.keys()]
  };
})();
app.savePinnedSymbols(new Set(["alpha", "beta", "ALPHA"]), memStore);
assert.deepStrictEqual(memStore.keys(), [app.WATCHLIST_PINS_KEY], "saving pins must touch only the dedicated pin storage key");
assert.deepStrictEqual([...app.loadPinnedSymbols(memStore)], ["ALPHA", "BETA"]);
memStore.setItem(app.WATCHLIST_PINS_KEY, "{corrupt json");
assert.deepStrictEqual([...app.loadPinnedSymbols(memStore)], [], "corrupt pin storage must load safely as empty");
const throwingStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("quota"); } };
assert.deepStrictEqual([...app.loadPinnedSymbols(throwingStore)], [], "throwing storage getItem must not throw");
assert.deepStrictEqual(app.savePinnedSymbols(["ALPHA"], throwingStore), ["ALPHA"], "throwing storage setItem must not throw");

const toggledOn = app.togglePinnedSymbol([], "alpha");
assert.equal(toggledOn.pinned, true);
assert.deepStrictEqual([...toggledOn.pins], ["ALPHA"]);
const toggledOff = app.togglePinnedSymbol(toggledOn.pins, "ALPHA");
assert.equal(toggledOff.pinned, false);
assert.deepStrictEqual([...toggledOff.pins], []);

const syntheticMetrics = [
  { symbol: "ALPHA", sector: "Tech", price: 100, ret1: 0.01, ret5: 0.03, ret20: 0.08, ret60: 0.15, relative20: 0.04, vol20: 0.22, liquidity: 5e7, drawdown: -0.05, trend: 0.8, score: 82 },
  { symbol: "BETA", sector: "Health", price: 200, ret1: -0.02, ret5: -0.01, ret20: 0.02, ret60: 0.05, relative20: -0.01, vol20: 0.18, liquidity: 3e7, drawdown: -0.08, trend: 0.6, score: 68 },
  { symbol: "GAMMA", sector: "Energy", price: 50, ret1: 0.03, ret5: 0.05, ret20: -0.04, ret60: -0.02, relative20: -0.06, vol20: 0.35, liquidity: 2e7, drawdown: -0.15, trend: 0.4, score: 54 },
  { symbol: "DELTA", sector: "Tech", price: 150, ret1: 0.005, ret5: 0.02, ret20: 0.05, ret60: 0.11, relative20: 0.02, vol20: 0.20, liquidity: 4e7, drawdown: -0.06, trend: 0.75, score: 75 }
];
const allView = app.getWatchlistRows(syntheticMetrics, { view: "ALL", pinnedSymbols: ["BETA", "OMEGA"], sort: { key: "myRank", dir: "desc" } });
const pinnedSingleView = app.getWatchlistRows(syntheticMetrics, { view: "PINNED", pinnedSymbols: ["BETA", "OMEGA"], sort: { key: "myRank", dir: "desc" } });
assert.equal(allView.totalCount, 4);
assert.equal(allView.pinnedCount, 1, "pinned count must only count symbols present in the loaded universe");
assert.equal(allView.missingPinnedCount, 1, "missing pinned symbols must be tracked without crashing");
assert.deepStrictEqual(pinnedSingleView.rows.map((r) => r.symbol), ["BETA"], "pinned view must exclude missing symbols");
assert.equal(
  pinnedSingleView.ranks.get("BETA"),
  allView.ranks.get("BETA"),
  "My Rank in Pinned view must remain computed across the full underlying universe"
);
assert(Number.isFinite(pinnedSingleView.ranks.get("BETA")), "single pinned symbol must retain its full-universe rank");

const pinnedSearch = app.getWatchlistRows(syntheticMetrics, { view: "PINNED", pinnedSymbols: ["ALPHA", "DELTA"], query: "del", sort: { key: "symbol", dir: "asc" } });
assert.deepStrictEqual(pinnedSearch.rows.map((r) => r.symbol), ["DELTA"], "ticker search must filter within Pinned view");
assert.equal(pinnedSearch.allMatchCount, 1);

const pinnedSearchMiss = app.getWatchlistRows(syntheticMetrics, { view: "PINNED", pinnedSymbols: ["ALPHA"], query: "gam", sort: { key: "score", dir: "desc" } });
assert.deepStrictEqual(pinnedSearchMiss.rows, [], "non-pinned query match must not appear in Pinned view");
assert.equal(pinnedSearchMiss.allMatchCount, 1, "All match count should remain available for empty-state CTA");

const pinnedSortedAsc = app.getWatchlistRows(syntheticMetrics, { view: "PINNED", pinnedSymbols: ["ALPHA", "GAMMA", "DELTA"], sort: { key: "price", dir: "asc" } });
assert.deepStrictEqual(pinnedSortedAsc.rows.map((r) => r.symbol), ["GAMMA", "ALPHA", "DELTA"], "sorting must work cleanly in Pinned view");

assert.equal(app.nextVisibleSymbol(["BETA", "DELTA"], "ALPHA", 1), "BETA", "ArrowDown when selected symbol is hidden must land on first visible row");
assert.equal(app.nextVisibleSymbol(["BETA", "DELTA"], "ALPHA", -1), "DELTA", "ArrowUp when selected symbol is hidden must land on last visible row");
assert.equal(app.nextVisibleSymbol(["BETA", "DELTA"], "BETA", 1), "DELTA", "ArrowDown must advance through filtered display");
assert.equal(app.nextVisibleSymbol(["BETA", "DELTA"], "DELTA", 1), "BETA", "ArrowDown must wrap through filtered display");
assert.equal(app.nextVisibleSymbol(["BETA", "DELTA"], "BETA", -1), "DELTA", "ArrowUp must wrap through filtered display");
assert.equal(app.nextVisibleSymbol([], "ALPHA", 1), "", "empty filtered display must not switch selection");

assert(dashboardHtml.includes('data-watchlist-view="ALL"') && dashboardHtml.includes('data-watchlist-view="PINNED"'), "All/Pinned view controls should be present");
assert(dashboardHtml.includes('id="watchlist-count-all"') && dashboardHtml.includes('id="watchlist-count-pinned"'), "All/Pinned counts should be present");
const saveStateStart = dashboardJs.indexOf("function saveState()");
const saveStateEnd = dashboardJs.indexOf("function bestSetupForSymbol(", saveStateStart);
const saveStateBlock = saveStateStart >= 0 && saveStateEnd > saveStateStart ? dashboardJs.slice(saveStateStart, saveStateEnd) : "";
assert(dashboardJs.includes("WATCHLIST_PINS_KEY") && saveStateBlock.includes("spa_state") && !saveStateBlock.includes("pinnedSymbols") && !saveStateBlock.includes("WATCHLIST_PINS_KEY"), "pins must stay isolated from saveState and server/account state");

// Optional educational evidence guide checks (pure HTML helper, no DOM or market data).
const dashboardCss = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
const guideHtml = app.evidenceGuideHtml();
assert(guideHtml.includes('<details class="ticket-details evidence-guide"') && !/<details[^>]*\bopen\b/.test(guideHtml), "evidence guide must be optional and collapsed by default");
assert(guideHtml.includes("<summary>") && guideHtml.includes("<dl ") && guideHtml.includes("<dt>") && guideHtml.includes("<dd>"), "evidence guide must use accessible native details and definition-list markup");
assert(guideHtml.includes("Walk-forward") && guideHtml.includes("Holdout") && guideHtml.includes("Sample-size") && guideHtml.includes("Simulated vs. actual"), "evidence guide must cover walk-forward, holdout, sample-size/paper validation, and simulated vs actual evidence");
assert(guideHtml.includes("30 closed paper trades") && guideHtml.includes("5+ symbols") && guideHtml.includes("90+ calendar days") && guideHtml.includes("60%+") && guideHtml.includes("1.20+") && guideHtml.includes("15%"), "evidence guide must reflect exact project validation thresholds");
assert(guideHtml.includes("DEMO ONLY") && guideHtml.includes("Shadow") && guideHtml.includes("survivorship bias") && guideHtml.includes("news_action: pass"), "evidence guide must distinguish demo, backtest, shadow, and qualifying paper evidence");
assert(guideHtml.includes("do not guarantee future outcomes") && guideHtml.includes("No trading approval"), "evidence guide must clearly disclaim future guarantees and trading approval");
assert(guideHtml.includes("no broker connection") && guideHtml.includes("places no real orders"), "evidence guide must clarify Stock Lab places no real orders");
assert.equal((dashboardJs.match(/\$\{evidenceGuideHtml\(\)\}/g) || []).length, 2, "evidence guide should be rendered once each on strategy (Backtests) and evidence views without duplicating copy");
assert(dashboardCss.includes(".evidence-guide") && dashboardCss.includes(".evidence-guide-grid") && dashboardCss.includes(".evidence-guide-item"), "evidence guide styles must reuse the research panel stylesheet");

console.log("self-check passed");
