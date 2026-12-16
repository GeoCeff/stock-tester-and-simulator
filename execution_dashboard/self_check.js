const assert = require("assert");
const fs = require("fs");
const path = require("path");
const app = require("./app.js");
const { NEWS_TERMS, validateLocalRequest, validateLiveOrders, validateAutoOrder, acquireLiveOrderLock, releaseLiveOrderLock, validateModelPack, validateResearchAgent, validateResearchOrder, ibkrNetLiquidation, validateBrokerRisk, validateResearchContract, canonicalResearchOrders, validateIbkrOrderAcknowledgement, parseRssItems, filterRelevantNews, mergeNews, conservativeAiAction, agentNewsSnapshot, ibkrDiagnosis, ibkrStatusConnected, validMarketBars } = require("./server.js");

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

const trade = app.normalizeIbkrTrades({ data: [{ ticker: "AAPL", buysell: "BOT", qty: 3, price: 192.25, order_ref: "SPA-AAPL-1", lastExecutionTime_r: 1702317649000 }] })[0];
assert.equal(trade.symbol, "AAPL");
assert.equal(trade.side, "BUY");
assert.equal(trade.clientOrderId, "SPA-AAPL-1");
assert.equal(trade.timeMs, 1702317649000);

assert.equal(validateLiveOrders([{ conid: 265598, side: "BUY", orderType: "LMT", price: 192.25, quantity: 3, tif: "DAY" }]).ok, true);
assert.equal(validateLiveOrders([{ conid: 0, side: "BUY", orderType: "LMT", price: 192.25, quantity: 3, tif: "DAY" }]).ok, false);
assert.equal(validateLiveOrders([{ conid: 265598, side: "BUY", orderType: "STOP_LIMIT", price: 192.25, quantity: 3, tif: "DAY" }]).ok, false);
assert.equal(validateLiveOrders([{ conid: 265598, side: "BUY", orderType: "STOP_LIMIT", price: 192.25, auxPrice: 191.75, quantity: 3, tif: "DAY" }]).ok, true);
assert.equal(validateAutoOrder({ auto: true }).ok, process.env.ENABLE_FULL_AUTO === "1");
assert.equal(validateAutoOrder({ auto: "false", symbol: "AAPL", confirmation: "LIVE AAPL" }).ok, false);
assert.equal(validateAutoOrder({ symbol: "AAPL", auto: false }).ok, false);
assert.equal(validateAutoOrder({ symbol: "AAPL", auto: false, confirmation: "LIVE AAPL" }).ok, true);
assert.equal(acquireLiveOrderLock(), true);
assert.equal(acquireLiveOrderLock(), false);
releaseLiveOrderLock();
assert.equal(acquireLiveOrderLock(), true);
releaseLiveOrderLock();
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
const validatedCandidate = {
  ...researchAgent.entries[0],
  plan_id: "exact-plan",
  strategy: "low_vol_trend",
  max_hold: 5,
  stop_atr: 2,
  target_r: 2,
  portfolio_slots: 20,
  news_action: "pass",
  news_status: "ok",
  news_created_at: "2026-07-25T23:50:00Z"
};
const validatedAgent = {
  ...researchAgent,
  entries: [validatedCandidate],
  styles: {
    SWING_5D: {
      enabled: true,
      strategy: "low_vol_trend",
      holding_period: 5,
      min_probability: 0.56,
      stop_atr: 2,
      target_r: 2,
      risk_pct: 0.005,
      metrics: { holdout_exposed: true },
      acceptance: { status: "pass" }
    }
  },
  holdout: { id: "0123456789abcdef", start: "2025-01-01", end: "2026-07-24", rows: 300 },
  paper_evidence: {
    status: "validated",
    validated_plans: ["exact-plan"],
    by_plan: {
      "exact-plan": {
        status: "validated",
        closed_trades: 30,
        symbols: 5,
        evidence_span_days: 90,
        portfolio_slots: 20,
        positive_symbol_ratio: 0.6,
        expectancy: 0.001,
        profit_factor: 1.2,
        max_drawdown: -0.15
      }
    }
  }
};
const approvedStyle = {
  ...modelStyle,
  enabled: true,
  strategy: "low_vol_trend",
  holding_period: 5,
  min_probability: 0.56,
  stop_atr: 2,
  target_r: 2,
  risk_pct: 0.005,
  acceptance: { status: "pass" }
};
const approvedModelPack = {
  ...modelPack,
  created_at: validatedAgent.created_at,
  styles: { ...modelPack.styles, SWING_5D: approvedStyle }
};
const researchOrder = {
  symbol: "AAPL",
  style: "SWING_5D",
  planId: "exact-plan",
  orders: [
    { side: "BUY", orderType: "LMT", price: 200, quantity: 2, tif: "GTC", cOID: "PARENT" },
    { side: "SELL", orderType: "LMT", price: 220, quantity: 2, tif: "GTC", parentId: "PARENT", cOID: "TARGET" },
    { side: "SELL", orderType: "STP", auxPrice: 190, quantity: 2, tif: "GTC", parentId: "PARENT", cOID: "STOP" }
  ]
};
const validationNow = Date.parse("2026-07-26T00:00:00Z");
assert.equal(validateResearchOrder(researchOrder, validatedAgent, approvedModelPack, 100000, validationNow).ok, true);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, paper_evidence: { status: "warming_up", validated_plans: [], by_plan: {} } }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, planId: "other-plan" }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, entries: [], shadow_entries: [validatedCandidate] }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, validatedAgent, approvedModelPack, 100000, Date.parse("2026-08-01T00:00:00Z")).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, planId: "" }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, entries: [{ ...validatedCandidate, signal_date: "2026-07-01" }] }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, entries: [{ ...validatedCandidate, news_created_at: "2026-07-24T00:00:00Z" }] }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(
  researchOrder,
  { ...validatedAgent, created_at: "2026-07-25T12:00:00Z", entries: [{ ...validatedCandidate, news_created_at: "2026-07-25T11:59:00Z" }] },
  { ...approvedModelPack, created_at: "2026-07-25T12:00:00Z" },
  100000,
  validationNow
).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, orders: researchOrder.orders.map((order, index) => index === 2 ? { ...order, auxPrice: 195 } : order) }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, orders: researchOrder.orders.map((order) => ({ ...order, quantity: 26 })) }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, orders: researchOrder.orders.map((order) => ({ ...order, quantity: 51 })) }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder({ ...researchOrder, orders: researchOrder.orders.map((order) => ({ ...order, tif: "IOC" })) }, validatedAgent, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, validatedAgent, approvedModelPack, NaN, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, validatedAgent, { ...approvedModelPack, created_at: "2026-07-24T00:00:00Z" }, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, data_provenance: { ...validatedAgent.data_provenance, is_demo: true } }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, validatedAgent, {
  ...approvedModelPack,
  styles: { ...approvedModelPack.styles, SWING_5D: { ...approvedStyle, risk_pct: 0.004 } }
}, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, { ...validatedAgent, styles: { SWING_5D: { ...validatedAgent.styles.SWING_5D, enabled: false } } }, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(validateResearchOrder(researchOrder, {
  ...validatedAgent,
  paper_evidence: {
    ...validatedAgent.paper_evidence,
    by_plan: { "exact-plan": { ...validatedAgent.paper_evidence.by_plan["exact-plan"], profit_factor: 1.19 } }
  }
}, approvedModelPack, 100000, validationNow).ok, false);
assert.equal(ibkrNetLiquidation({ ok: true, data: { netliquidation: { amount: 123456.78 } } }), 123456.78);
assert.equal(Number.isNaN(ibkrNetLiquidation({ ok: false, data: { netliquidation: { amount: 123456.78 } } })), true);
const aaplContract = { ok: true, data: [{ conid: 265598, symbol: "AAPL", secType: "STK" }] };
const contractOrders = researchOrder.orders.map((order) => ({ ...order, conid: 265598 }));
assert.equal(validateResearchContract(contractOrders, "AAPL", aaplContract).ok, true);
assert.equal(validateResearchContract(contractOrders.map((order) => ({ ...order, conid: 272093 })), "AAPL", aaplContract).ok, false);
assert.equal(validateResearchContract(contractOrders.map((order, index) => ({ ...order, conid: index ? 272093 : 265598 })), "AAPL", aaplContract).ok, false);
assert.equal("outsideRTH" in canonicalResearchOrders(contractOrders.map((order) => ({ ...order, outsideRTH: true })))[0], false);
assert.equal(validateIbkrOrderAcknowledgement({ ok: true, data: [{ order_id: "123", order_status: "Submitted" }] }).ok, true);
assert.equal(validateIbkrOrderAcknowledgement({ ok: false, error: "gateway unavailable" }).ok, false);
assert.equal(validateIbkrOrderAcknowledgement({ ok: true, data: [{ id: "warning", message: ["Confirm order"] }] }).status, 409);
assert.equal(validateIbkrOrderAcknowledgement({ ok: true, data: [{ status: "Success" }] }).ok, false);
const autoBody = { auto: true, accountId: "U123", orders: [{ conid: 265598, quantity: 2, price: 200 }] };
const autoSources = {
  accountSummary: { ok: true, data: { netliquidation: { amount: 100000 }, availablefunds: { amount: 50000 } } },
  pnl: { ok: true, data: { upnl: { "U123.Core": { dpl: -100, nl: 100000 } } } },
  positions: { ok: true, data: [] },
  openOrders: { ok: true, data: { orders: [] } },
  quote: { ok: true, data: [{ conid: 265598, 84: 199.9, 86: 200.1 }] },
  audit: []
};
assert.equal(validateBrokerRisk(autoBody, autoSources, validationNow).ok, true);
assert.equal(validateBrokerRisk({ ...autoBody, auto: false }, { ...autoSources, pnl: { ok: true, data: { upnl: { "U123.Core": { dpl: -2000, nl: 100000 } } } } }, validationNow).ok, false);
assert.equal(validateBrokerRisk(autoBody, { ...autoSources, accountSummary: { ok: true, data: { netliquidation: { amount: 100000 }, availablefunds: { amount: 100 } } } }, validationNow).ok, false);
assert.equal(validateBrokerRisk(autoBody, { ...autoSources, positions: { ok: true, data: [{ conid: 265598, position: 1 }] } }, validationNow).ok, false);
assert.equal(validateBrokerRisk({ ...autoBody, auto: false }, { ...autoSources, quote: { ok: true, data: [{ conid: 265598, 84: 199, 86: 201 }] } }, validationNow).ok, false);
assert.equal(validateBrokerRisk(autoBody, { ...autoSources, audit: [{ type: "live_order_intent", auto: true, accountId: "U123", time: "2026-07-26T00:00:00Z" }] }, validationNow).ok, false);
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
assert.equal(ibkrStatusConnected({ ok: true, data: { authenticated: true, connected: true, competing: false } }), true);
assert.equal(ibkrStatusConnected({ ok: true, data: { authenticated: false, connected: true, competing: false } }), false);
assert.equal(ibkrStatusConnected({ ok: true, data: { competing: false } }), false);
assert.equal(ibkrStatusConnected({ ok: false, data: { authenticated: true, connected: true, competing: false } }), false);
assert(ibkrDiagnosis({ processes: [{ name: "ntws", title: "IBKR Desktop" }] }).summary.includes("IBKR Desktop"), "IBKR doctor should identify Desktop without API");
assert(ibkrDiagnosis({ configuredStatus: { ok: true, data: { authenticated: true, connected: true } } }).summary.includes("connected"), "IBKR doctor should identify authenticated Gateway");
assert(app.dailyLimitReasons({ equity: 1000, dailyLossLimit: 0.02, dailyMaxLossDollars: 25, dayPL: -30, dailyProfitTargetDollars: 0, dailyMaxProfitDollars: 0 })[0].includes("daily max loss"));
assert(app.dailyLimitReasons({ equity: 1000, dailyLossLimit: 0.02, dailyMaxLossDollars: 0, dayPL: 55, dailyProfitTargetDollars: 50, dailyMaxProfitDollars: 0 })[0].includes("profit target"));
assert.equal(app.estimateSetupFees(10, 20, 22).roundTrip > 0, true);

const dashboardHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const dashboardJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const launcher = fs.readFileSync(path.join(__dirname, "..", "start_all.ps1"), "utf8");
assert(dashboardHtml.includes("<title>Stock Lab — Research & Execution</title>"), "unified dashboard title should be present");
assert(dashboardHtml.includes('id="workspace"') && dashboardHtml.includes('id="analysis-hub"'), "primary navigation targets should exist");
assert(dashboardHtml.includes('id="summary-primary-strategy"') && dashboardHtml.includes('data-tab="protocol"'), "research focus and fixed protocol should be visible");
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

console.log("self-check passed");
