(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.StockAnalyzer = api;
})(this, function () {
  // Headlines, AI text and imported CSV fields are untrusted: escape everything interpolated into innerHTML.
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const BENCHMARKS = new Set(["SPY", "QQQ", "XLK", "XLF", "XLE", "XLV"]);
  const STYLE_LABELS = {
    DAY_TRADE: "Day trade",
    OVERNIGHT_1D: "Overnight 1D",
    SWING_5D: "Swing 5D",
    SWING_20D: "Swing 20D"
  };
  // Watchlist columns: value(metric, ranks) feeds both the cell and sorting.
  const WATCH_COLUMNS = [
    { key: "price", label: "Last", num: true, title: "Last daily close", value: (m) => m.price, cell: (v) => formatPrice(v) },
    { key: "ret1", label: "Chg %", num: true, tone: true, title: "Change from the previous close", value: (m) => m.ret1, cell: (v) => formatSignedPct(v) },
    { key: "ret5", label: "5D %", num: true, tone: true, title: "Return over the last 5 trading days", value: (m) => m.ret5, cell: (v) => formatSignedPct(v) },
    { key: "ret20", label: "20D %", num: true, tone: true, title: "Return over the last 20 trading days (about a month)", value: (m) => m.ret20, cell: (v) => formatSignedPct(v) },
    { key: "ret60", label: "60D %", num: true, tone: true, title: "Return over the last 60 trading days (about a quarter)", value: (m) => m.ret60, cell: (v) => formatSignedPct(v) },
    { key: "relative20", label: "vs SPY", num: true, tone: true, title: "20-day return minus the S&P 500 (SPY) 20-day return: positive means it beat the market", value: (m) => m.relative20, cell: (v) => formatSignedPct(v) },
    { key: "vol20", label: "Volatility", num: true, title: "Annualised volatility of daily returns over 20 days: higher means bigger daily swings", value: (m) => m.vol20, cell: (v) => formatPct(v, 0) },
    { key: "liquidity", label: "Avg $ Vol", num: true, title: "Average dollars traded per day over 20 days: higher is easier to fill", value: (m) => m.liquidity, cell: (v) => compactNumber(v) },
    { key: "trend", label: "Trend", num: true, title: "Trend score 0–100 from price vs its 50- and 200-day averages", value: (m) => m.trend, cell: (v) => formatNumber(v * 100, 0) },
    { key: "sector", label: "Sector", title: "Sector", value: watchSector, cell: (v) => esc(v) },
    { key: "score", label: "Score", num: true, title: "Model score 0–100: a ranking of the expected edge, not a probability", value: (m) => m.score, cell: (v) => formatNumber(v, 0) },
    { key: "myRank", label: "My Rank", num: true, title: "Your own ranking from the factors in Rank by (0–100)", value: (m, ranks) => ranks.get(m.symbol), cell: (v) => Number.isFinite(v) ? formatNumber(v, 0) : "\u2014" },
    { key: "setup", label: "Setup", title: "Best setup for the selected holding period: PASS, REDUCE (smaller size) or REJECT", value: (m, _ranks, setupLookup = watchlistSetup) => ({ PASS: 3, REDUCE: 2, REJECT: 1 })[setupLookup(m.symbol)?.status] }
  ];
  const DEFAULT_COLUMNS = ["price", "ret1", "ret20", "score", "setup"];
  // MultiSort-style factors: dir 1 = higher is better, -1 = lower is better; weight 0 = off, 1-3 = ! !! !!!.
  const RANK_FACTORS = [
    { key: "ret5", label: "5-day return", dir: 1, weight: 0 },
    { key: "ret20", label: "20-day return", dir: 1, weight: 2 },
    { key: "ret60", label: "60-day return", dir: 1, weight: 1 },
    { key: "relative20", label: "Beat SPY (20D)", dir: 1, weight: 2 },
    { key: "trend", label: "Trend", dir: 1, weight: 2 },
    { key: "vol20", label: "Volatility", dir: -1, weight: 1 },
    { key: "liquidity", label: "Dollar volume", dir: 1, weight: 1 },
    { key: "drawdown", label: "1Y drawdown size", dir: -1, weight: 0, abs: true },
    { key: "score", label: "Model score", dir: 1, weight: 0 }
  ];
  const LAYOUTS = [
    { key: "trading", label: "Trading", note: "Watchlist, chart and order ticket side by side; orders panel open.", columns: ["price", "ret1", "ret20", "score", "setup"], dock: true },
    { key: "charting", label: "Charting", note: "Narrow watchlist and a wide chart; orders panel folded.", columns: ["price", "ret1", "setup"], dock: false },
    { key: "screening", label: "Screening", note: "Wide watchlist with research columns and My Rank; orders panel folded.", columns: ["price", "ret5", "ret20", "ret60", "relative20", "vol20", "liquidity", "myRank", "setup"], dock: false }
  ];
  const WINDOWS = ["watchlist", "chart", "ticket"];
  const CHART_LAYERS = [["sma20", "SMA 20"], ["sma50", "SMA 50"], ["volume", "Volume"], ["levels", "Entry / stop / target"]];
  const defaultUi = () => ({
    columns: [...DEFAULT_COLUMNS],
    rank: Object.fromEntries(RANK_FACTORS.map((f) => [f.key, { dir: f.dir, weight: f.weight }])),
    indicators: { sma20: true, sma50: true, volume: true, levels: true },
    textSize: "M",
    density: "comfortable",
    layout: "trading",
    maximized: ""
  });

  // Percentile of each factor across the watchlist, flipped when lower is better, then weight-averaged.
  function myRanks(metrics, rank) {
    const active = RANK_FACTORS.filter((f) => rank[f.key]?.weight > 0);
    const ranks = new Map();
    if (!active.length || metrics.length < 2) return ranks;
    const pct = {};
    // ponytail: drawdown is stored negative; abs ranks its size so "lower is better" means shallower.
    const read = (f, m) => (f.abs ? Math.abs(Number(m[f.key]) || 0) : Number(m[f.key]) || 0);
    active.forEach((f) => {
      const sorted = metrics.map((m) => read(f, m)).sort((a, b) => a - b);
      pct[f.key] = (v) => {
        const below = sorted.filter((x) => x < v).length;
        const equal = sorted.filter((x) => x === v).length;
        return (below + (equal - 1) / 2) / (sorted.length - 1);
      };
    });
    const total = active.reduce((sum, f) => sum + rank[f.key].weight, 0);
    metrics.forEach((m) => {
      const value = active.reduce((sum, f) => {
        const p = pct[f.key](read(f, m));
        return sum + rank[f.key].weight * (rank[f.key].dir === -1 ? 1 - p : p);
      }, 0);
      ranks.set(m.symbol, (value / total) * 100);
    });
    return ranks;
  }

  const WATCHLIST_PINS_KEY = "spa_watchlist_pins";
  const MAX_PINNED_SYMBOLS = 500;

  function normalizePinSymbol(value) {
    if (typeof value !== "string") return "";
    const clean = value.trim().toUpperCase();
    return /^[A-Z0-9][A-Z0-9.\-]{0,15}$/.test(clean) ? clean : "";
  }

  function parsePinnedSymbols(raw) {
    if (raw == null || raw === "") return [];
    let list = raw;
    if (typeof raw === "string") {
      try {
        list = JSON.parse(raw);
      } catch {
        return [];
      }
    } else if (raw instanceof Set) {
      list = [...raw];
    }
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    for (const item of list) {
      const symbol = normalizePinSymbol(item);
      if (!symbol || seen.has(symbol)) continue;
      seen.add(symbol);
      if (seen.size >= MAX_PINNED_SYMBOLS) break;
    }
    return [...seen];
  }

  function loadPinnedSymbols(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    if (!storage || typeof storage.getItem !== "function") return new Set();
    try {
      return new Set(parsePinnedSymbols(storage.getItem(WATCHLIST_PINS_KEY)));
    } catch {
      return new Set();
    }
  }

  function savePinnedSymbols(pins, storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const clean = parsePinnedSymbols(pins);
    if (!storage || typeof storage.setItem !== "function") return clean;
    try {
      storage.setItem(WATCHLIST_PINS_KEY, JSON.stringify(clean));
    } catch {
      // Storage full or restricted must not disrupt watchlist or trading gates.
    }
    return clean;
  }

  function togglePinnedSymbol(pins, symbol) {
    const next = new Set(parsePinnedSymbols(pins));
    const clean = normalizePinSymbol(symbol);
    if (!clean) return { pins: next, pinned: false };
    const pinned = !next.has(clean);
    if (pinned) next.add(clean);
    else next.delete(clean);
    return { pins: next, pinned };
  }

  function nextVisibleSymbol(visibleSymbols, currentSymbol, step) {
    if (!Array.isArray(visibleSymbols) || !visibleSymbols.length) return "";
    const index = visibleSymbols.indexOf(currentSymbol);
    if (index === -1) return step < 0 ? visibleSymbols[visibleSymbols.length - 1] : visibleSymbols[0];
    return visibleSymbols[(index + step + visibleSymbols.length) % visibleSymbols.length];
  }

  function watchNumber(value) {
    if (typeof value === "string" && value.trim()) value = Number(value);
    return Number.isFinite(value) ? value : null;
  }

  function watchSector(metric) {
    const sector = typeof metric.sector === "string" ? metric.sector.trim() : "";
    return !sector || /^(unknown|imported|unavailable|n\/a)$/i.test(sector) ? "Unknown" : sector;
  }

  function getWatchlistRows(metrics, options = {}) {
    const list = Array.isArray(metrics) ? metrics : [];
    const view = options.view === "PINNED" ? "PINNED" : "ALL";
    const pinnedSet = new Set(parsePinnedSymbols(options.pinnedSymbols));
    const query = String(options.query || "").trim().toUpperCase();
    const sort = options.sort || { key: "score", dir: "desc" };
    const key = sort.key || "score";
    const dir = sort.dir === "asc" ? "asc" : "desc";
    const sign = dir === "asc" ? 1 : -1;
    const rankConfig = options.rank || defaultUi().rank;
    const setupLookup = typeof options.setupForSymbol === "function" ? options.setupForSymbol : watchlistSetup;

    // Always rank across the full underlying universe before applying view or search filters.
    const ranks = myRanks(list, rankConfig);
    const availableSymbols = new Set(list.map((m) => m.symbol));
    const pinnedCount = list.filter((m) => pinnedSet.has(m.symbol)).length;
    const missingPinnedCount = [...pinnedSet].filter((s) => !availableSymbols.has(s)).length;

    const sectors = [...new Set(list.map(watchSector))].sort((a, b) => a.localeCompare(b));
    const sector = sectors.includes(options.sector) ? options.sector : "";
    const allMatches = list.filter((m) => (!sector || watchSector(m) === sector) && (!query || m.symbol.includes(query)));
    const pinnedMatches = allMatches.filter((m) => pinnedSet.has(m.symbol));
    const visible = view === "PINNED" ? pinnedMatches : allMatches;
    const sortColumn = WATCH_COLUMNS.find((c) => c.key === key);
    const sortValue = (m) => sortColumn ? sortColumn.value(m, ranks, setupLookup) : m.symbol;

    const rows = visible.slice().sort((a, b) => {
      if (key === "symbol" || key === "sector") {
        return sign * sortValue(a).localeCompare(sortValue(b)) || a.symbol.localeCompare(b.symbol);
      }
      const av = watchNumber(sortValue(a));
      const bv = watchNumber(sortValue(b));
      if (av === null && bv !== null) return 1;
      if (bv === null && av !== null) return -1;
      return av === bv ? a.symbol.localeCompare(b.symbol) : sign * (av - bv);
    });

    return {
      rows,
      ranks,
      pinnedSet,
      totalCount: list.length,
      pinnedCount,
      missingPinnedCount,
      sectors,
      sector,
      pinnedMatchCount: pinnedMatches.length,
      allMatchCount: allMatches.length,
      query,
      view
    };
  }

  const STYLE_SHORT = { DAY_TRADE: "Day", OVERNIGHT_1D: "1D", SWING_5D: "5D", SWING_20D: "20D" };
  const STYLE_CONFIG = {
    DAY_TRADE: { horizon: 1, riskPct: 0.0025, stopAtr: 0.7, targetR: 1.4, minProb: 0.53, flatten: true },
    OVERNIGHT_1D: { horizon: 1, riskPct: 0.003, stopAtr: 1.2, targetR: 1.6, minProb: 0.55 },
    SWING_5D: { horizon: 5, riskPct: 0.005, stopAtr: 2.0, targetR: 2.0, minProb: 0.56 },
    SWING_20D: { horizon: 20, riskPct: 0.005, stopAtr: 2.5, targetR: 2.5, minProb: 0.58 }
  };
  const DEFAULT_UNIVERSE = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "AVGO", "TSLA", "JPM", "BAC", "XOM", "CVX", "LLY", "JNJ", "PFE", "UNH", "WMT", "COST", "HD", "PG"];
  const SECTOR_BY_SYMBOL = {
    AAPL: "Technology", MSFT: "Technology", NVDA: "Technology", AMD: "Technology", AVGO: "Technology", ORCL: "Technology",
    AMZN: "Consumer", TSLA: "Consumer", HD: "Consumer", NKE: "Consumer",
    GOOGL: "Communication", META: "Communication", NFLX: "Communication", DIS: "Communication",
    JPM: "Financials", BAC: "Financials", GS: "Financials", MS: "Financials", V: "Financials",
    XOM: "Energy", CVX: "Energy", COP: "Energy",
    LLY: "Healthcare", JNJ: "Healthcare", PFE: "Healthcare", MRK: "Healthcare", ABBV: "Healthcare", UNH: "Healthcare", TMO: "Healthcare",
    MRNA: "Biotech", REGN: "Biotech", GILD: "Biotech",
    WMT: "Staples", COST: "Staples", PG: "Staples", KO: "Staples",
    BA: "Industrials", CAT: "Industrials", GE: "Industrials", LMT: "Industrials",
    NEE: "Utilities", DUK: "Utilities", PLD: "Real Estate"
  };
  const MODEL_VERSION = "heuristic-v2-learning";
  const RESEARCH_VERSION = "ai-research-v1";
  const MODEL_PACK_MAX_AGE_DAYS = 30;
  const RESEARCH_AGENT_MAX_AGE_DAYS = 1;
  const RESEARCH_NEWS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const RESEARCH_MAX_AGE_MINUTES = 30;
  const RESEARCH_REFRESH_MS = 60 * 60 * 1000;
  const ACCOUNT = {
    equity: 100000,
    buyingPower: 100000,
    dayPL: 0,
    dayTradingEligible: false,
    dayTradingMinimum: 25000,
    commissionPlan: "PER_SHARE",
    commissionPerShare: 0.005,
    minCommission: 1,
    maxCommissionPct: 0.01,
    maxFeeDragPct: 0.01,
    dailyMaxLossDollars: 0,
    dailyProfitTargetDollars: 0,
    dailyMaxProfitDollars: 0,
    maxPositionWeight: 0.05,
    maxSectorWeight: 0.25,
    maxTotalStopRisk: 0.03,
    dailyLossLimit: 0.02,
    maxSpreadBps: 20,
    maxSlippageBps: 25,
    minTradesToValidate: 10,
    minGraphTradesToBoost: 8,
    minGraphTradesToReject: 12,
    minExpectancy: 0.001,
    minProfitFactor: 1.05,
    maxConsecutiveLosses: 3,
    maxRejectedSetupRatio: 0.85
  };
  const API_BASE = typeof location !== "undefined" && location.protocol === "file:" ? "http://127.0.0.1:8787" : "";

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function formatMoney(value) {
    const number = Number(value);
    return value == null || value === "" || !Number.isFinite(number)
      ? "-"
      : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(number);
  }

  function formatPrice(value, digits = 2) {
    const number = Number(value);
    return value == null || value === "" || !Number.isFinite(number)
      ? "\u2014"
      : number.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function signedPrice(value, digits = 2) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "\u2014";
    return `${number > 0 ? "+" : number < 0 ? "\u2212" : ""}${formatPrice(Math.abs(number), digits)}`;
  }

  function formatSignedPct(value, digits = 2) {
    const text = formatPct(value, digits);
    return Number(value) > 0 ? `+${text}` : text;
  }

  function formatPct(value, digits = 2) {
    const number = Number(value);
    return value == null || value === "" || !Number.isFinite(number) ? "-" : `${(number * 100).toFixed(digits)}%`;
  }

  function formatNumber(value, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits) : "-";
  }

  function dayTradingAllowed() {
    return ACCOUNT.dayTradingEligible && ACCOUNT.equity >= ACCOUNT.dayTradingMinimum;
  }

  function estimateTradeFee(shares, price) {
    if (ACCOUNT.commissionPlan === "ZERO") return 0;
    const value = Math.max(0, Number(shares) * Number(price));
    if (!value) return 0;
    const raw = Math.max(ACCOUNT.minCommission, Number(shares) * ACCOUNT.commissionPerShare);
    return Math.min(raw, value * ACCOUNT.maxCommissionPct);
  }

  function estimateSetupFees(shares, buyPrice, sellPrice) {
    const buyFee = estimateTradeFee(shares, buyPrice);
    const sellFee = estimateTradeFee(shares, sellPrice);
    const roundTrip = buyFee + sellFee;
    const positionValue = Math.max(0, Number(shares) * Number(buyPrice));
    return { buyFee, sellFee, roundTrip, dragPct: positionValue ? roundTrip / positionValue : 0 };
  }

  function dailyLossLimitDollars(account = ACCOUNT) {
    return account.dailyMaxLossDollars > 0 ? account.dailyMaxLossDollars : account.equity * account.dailyLossLimit;
  }

  function dailyLimitReasons(account = ACCOUNT) {
    const reasons = [];
    const maxLoss = dailyLossLimitDollars(account);
    if (maxLoss > 0 && account.dayPL <= -maxLoss) reasons.push(`daily max loss hit (${formatMoney(maxLoss)})`);
    if (account.dailyProfitTargetDollars > 0 && account.dayPL >= account.dailyProfitTargetDollars) reasons.push(`daily profit target hit (${formatMoney(account.dailyProfitTargetDollars)})`);
    if (account.dailyMaxProfitDollars > 0 && account.dayPL >= account.dailyMaxProfitDollars) reasons.push(`daily max profit hit (${formatMoney(account.dailyMaxProfitDollars)})`);
    return reasons;
  }

  function ageMs(isoTime) {
    const ms = Date.parse(isoTime || "");
    return Number.isFinite(ms) ? Date.now() - ms : Infinity;
  }

  function camelOrSnake(row, camel, snake, fallback) {
    const value = row && row[camel] !== undefined ? row[camel] : row && row[snake] !== undefined ? row[snake] : fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function styleConfig(style, symbol = "") {
    const base = STYLE_CONFIG[style];
    const packStyle = state.modelPack?.styles?.[style] || {};
    return {
      ...base,
      horizon: camelOrSnake(packStyle, "holdingPeriod", "holding_period", base.horizon),
      riskPct: camelOrSnake(packStyle, "riskPct", "risk_pct", base.riskPct),
      stopAtr: camelOrSnake(packStyle, "stopAtr", "stop_atr", base.stopAtr),
      targetR: camelOrSnake(packStyle, "targetR", "target_r", base.targetR),
      minProb: camelOrSnake(packStyle, "minProb", "min_probability", base.minProb),
      maxPositionWeight: symbolPositionWeight(symbol)
    };
  }

  function symbolOverride(symbol) {
    return state.modelPack?.symbol_overrides?.[String(symbol || "").toUpperCase()] || {};
  }

  function symbolPositionWeight(symbol) {
    const override = symbolOverride(symbol);
    return camelOrSnake(override, "maxPositionWeight", "max_position_weight", ACCOUNT.maxPositionWeight);
  }

  function modelPackAgeDays() {
    return ageMs(state.modelPack?.created_at || state.modelPack?.createdAt) / 86400000;
  }

  function modelPackLabel(setup) {
    if (!state.modelPack) return "heuristic fallback";
    const style = setup?.style || Object.keys(state.modelPack.styles || {})[0] || "";
    const row = state.modelPack.styles?.[style] || {};
    const status = row.acceptance?.status || "unknown";
    const version = state.modelPack.model_version || state.modelPack.modelVersion || "model pack";
    const date = String(state.modelPack.created_at || state.modelPack.createdAt || "").slice(0, 10) || "unknown date";
    return `${version} / ${row.strategy || style || "no style"} ${status} / ${date}`;
  }

  function modelPackGateStatus(metric, style) {
    const pack = state.modelPack;
    if (!pack) return "pass";
    if (modelPackAgeDays() > MODEL_PACK_MAX_AGE_DAYS) return "reject";
    const row = pack.styles?.[style];
    if (!row || row.enabled === false) return "reject";
    const acceptance = String(row.acceptance?.status || "").toLowerCase();
    if (acceptance !== "pass") return "reject";
    const override = symbolOverride(metric.symbol);
    if (override.blocked || override.enabled === false) return "reject";
    return "pass";
  }

  function researchAgentCandidate(symbol, style) {
    return state.researchAgent?.entries?.find((entry) => entry.symbol === symbol && entry.style === style) || null;
  }

  function researchAgentGateStatus(metric, style) {
    if (!state.researchAgent) {
      const requiresAgent = Object.values(state.modelPack?.styles || {}).some((row) => row.strategy);
      return requiresAgent ? "reject" : "pass";
    }
    const modelCreatedAt = state.modelPack?.created_at || state.modelPack?.createdAt;
    const agentCreatedAt = state.researchAgent.created_at || state.researchAgent.createdAt;
    if (modelCreatedAt && Object.values(state.modelPack?.styles || {}).some((row) => row.strategy) && modelCreatedAt !== agentCreatedAt) return "reject";
    if (ageMs(agentCreatedAt) > RESEARCH_AGENT_MAX_AGE_DAYS * 86400000) return "reject";
    const candidate = researchAgentCandidate(metric.symbol, style);
    if (!candidate) return "reject";
    const newsCreatedAt = candidate.news_created_at || candidate.newsCreatedAt || "";
    const newsAt = Date.parse(newsCreatedAt);
    if (
      state.researchAgent.paper_evidence?.status !== "validated"
      || !state.researchAgent.paper_evidence?.validated_plans?.includes(candidate.plan_id)
      || candidate.news_action !== "pass"
      || candidate.news_status !== "ok"
      || !Number.isFinite(newsAt)
      || newsAt < Date.parse(agentCreatedAt)
      || ageMs(newsCreatedAt) > RESEARCH_NEWS_MAX_AGE_MS
    ) return "reject";
    return Math.abs(metric.price - candidate.entry) / candidate.entry <= 0.03 ? "pass" : "reject";
  }

  function researchAgeMinutes() {
    return ageMs(state.researchSnapshot?.created_at || state.researchSnapshot?.createdAt) / 60000;
  }

  function researchForSymbol(symbol) {
    return state.researchSnapshot?.symbols?.[String(symbol || "").toUpperCase()] || null;
  }

  function researchPanelContent(setup, row, candidate) {
    if (!setup) return { title: "Market context", summary: "No selected setup.", label: "Context veto", action: "unavailable" };
    if (candidate) {
      return {
        title: `Candidate news gate: ${setup.symbol}`,
        summary: `Exact-plan news gate is ${candidate.news_action || "unavailable"}. Technical context does not authorize an order.`,
        label: "News gate",
        action: candidate.news_action || "unavailable"
      };
    }
    return {
      title: `Market context: ${setup.symbol}`,
      summary: `${row?.ai_view || "Market context unavailable."} Technical/news context only — not a trade approval.`,
      label: "Context veto",
      action: row?.action === "pass" ? "clear" : row?.action || "unavailable"
    };
  }

  function researchEvidence(agent) {
    const primary = agent?.styles?.SWING_20D || {};
    const diagnostic = agent?.development_diagnostics?.find((row) => (
      row.style === "SWING_20D" && row.strategy === primary.strategy
    )) || {};
    const publishedPlan = primary.metrics?.execution_plan || {};
    const rawPlan = Object.keys(publishedPlan).length ? publishedPlan : diagnostic.execution_plan || {};
    const plan = {
      ...rawPlan,
      development_validation: rawPlan.development_validation || rawPlan.final || {}
    };
    const paper = agent?.paper_evidence || {};
    const shadow = agent?.shadow_evidence || {};
    const provenance = agent?.data_provenance || {};
    const coverage = Object.values(provenance.coverage || {});
    const holdoutExposed = primary.metrics?.holdout_exposed === true;
    const signalStatus = diagnostic.signal_status || "not evaluated";
    const executionStatus = diagnostic.execution_status || (Object.keys(plan).length ? "pass" : "not evaluated");
    let nextAction = "Run a real-data preflight before research.";
    if (agent && executionStatus !== "pass") {
      nextAction = "Keep the rules frozen; review the failed development gate.";
    } else if (agent && !holdoutExposed) {
      nextAction = "Collect shadow outcomes and wait for materially new data before a predeclared final holdout.";
    } else if (primary.acceptance?.status !== "pass") {
      nextAction = "Record the holdout failure and keep the strategy frozen.";
    } else if (paper.status !== "validated") {
      nextAction = `Collect exact-plan paper evidence: ${Number(paper.current_closed_trades || 0)} of 30 closes.`;
    } else {
      nextAction = "Review fresh news-gated candidates with manual confirmation.";
    }
    return {
      strategy: primary.strategy || "low_vol_trend",
      signalStatus,
      executionStatus,
      holdoutExposed,
      holdoutStatus: holdoutExposed ? primary.acceptance?.status || "exposed" : "protected / not exposed",
      paperStatus: paper.status || "warming_up",
      paperClosed: Number(paper.current_closed_trades || 0),
      shadowClosed: Number(shadow.current_closed_trades || 0),
      shadowPlans: shadow.by_plan || {},
      currentShadowPlanIds: [...new Set((agent?.shadow_entries || []).map((row) => row.plan_id).filter(Boolean))],
      source: provenance.source || "unavailable",
      providerClient: provenance.provider_client || "unrecorded",
      isDemo: provenance.is_demo === true,
      datasetHash: provenance.dataset_sha256 || "",
      coverageLabel: coverage.length === 21 ? "20 stocks + SPY" : `${coverage.length} symbols`,
      coverageStart: coverage.map((row) => row.first).filter(Boolean).sort().at(-1) || "-",
      coverageEnd: coverage.map((row) => row.last).filter(Boolean).sort().at(0) || "-",
      holdout: agent?.holdout || {},
      plan,
      nextAction
    };
  }

  function researchGateStatus(metric) {
    const row = researchForSymbol(metric.symbol);
    if (!row || researchAgeMinutes() > RESEARCH_MAX_AGE_MINUTES) return "reduce";
    const action = String(row.action || "").toLowerCase();
    if (action === "reject") return "reject";
    if (action === "reduce" || action === "news_unavailable") return "reduce";
    return "pass";
  }

  function newsTone(symbol) {
    const news = researchForSymbol(symbol)?.news || [];
    if (news.some((item) => item.sentiment === "negative")) return "negative";
    if (news.some((item) => item.sentiment === "positive")) return "positive";
    return news.length ? "neutral" : "unavailable";
  }

  function tradeFeatures(setup) {
    const metric = setup.metric || {};
    return {
      symbol: setup.symbol,
      style: setup.style,
      sector: metric.sector || setup.sector || "Unknown",
      regime: setup.marketRegime || "UNKNOWN",
      probability: setup.probability || 0,
      probabilityBucket: probabilityBucket(setup.probability || 0),
      expectedReturn: setup.expectedReturn || 0,
      netExpectedReturn: setup.netExpectedReturn || 0,
      trend: metric.trend || 0,
      trendBucket: band(metric.trend || 0.5, 0.45, 0.7),
      volatility: metric.vol20 || 0,
      volatilityBucket: band(metric.vol20 || 0, 0.2, 0.45),
      relative20: metric.relative20 || 0,
      liquidity: metric.liquidity || 0,
      spreadBps: metric.spreadBps || 0,
      slippageBps: metric.slippageBps || 0,
      stopDistancePct: setup.entry ? Math.abs(setup.entry - setup.stop) / setup.entry : 0,
      riskPct: setup.accountRiskPct || 0,
      feeDragPct: setup.fees?.dragPct || 0,
      eventRisk: eventRiskStatus(setup.symbol, setup.style),
      researchAction: researchForSymbol(setup.symbol)?.action || "none",
      newsTone: newsTone(setup.symbol),
      modelPack: state.modelPack ? modelPackLabel(setup) : "heuristic fallback"
    };
  }

  function hashSymbol(symbol) {
    return String(symbol).split("").reduce((sum, char) => sum + char.charCodeAt(0), 0);
  }

  function seededNoise(seed) {
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  }

  function previousTradingDays(endDate, count) {
    const days = [];
    const date = new Date(endDate);
    date.setHours(0, 0, 0, 0);
    while (days.length < count) {
      const day = date.getDay();
      if (day !== 0 && day !== 6) days.unshift(date.toISOString().slice(0, 10));
      date.setDate(date.getDate() - 1);
    }
    return days;
  }

  function sectorForSymbol(symbol, fallback = "Imported") {
    return SECTOR_BY_SYMBOL[String(symbol || "").toUpperCase()] || fallback;
  }

  function generateSampleData(endDate = new Date(), count = 320) {
    const profiles = {
      SPY: [520, 0.00025, 0.008, "Market"],
      QQQ: [455, 0.00032, 0.010, "Market"],
      XLK: [228, 0.00035, 0.012, "Technology"],
      XLF: [42, 0.00012, 0.009, "Financials"],
      XLE: [94, 0.00005, 0.013, "Energy"],
      XLV: [155, 0.00018, 0.009, "Healthcare"],
      AAPL: [215, 0.00034, 0.014, "Technology"],
      MSFT: [480, 0.00038, 0.013, "Technology"],
      NVDA: [140, 0.00058, 0.026, "Technology"],
      AMZN: [190, 0.00028, 0.017, "Consumer"],
      GOOGL: [178, 0.00024, 0.016, "Communication"],
      JPM: [205, 0.00017, 0.012, "Financials"],
      XOM: [113, 0.00008, 0.014, "Energy"],
      LLY: [910, 0.00036, 0.015, "Healthcare"],
      JNJ: [148, 0.00008, 0.008, "Healthcare"],
      PFE: [28, 0.00004, 0.014, "Healthcare"],
      MRK: [130, 0.00016, 0.011, "Healthcare"],
      MRNA: [135, 0.00010, 0.032, "Biotech"]
    };
    const dates = previousTradingDays(endDate, count);
    const rows = [];
    Object.entries(profiles).forEach(([symbol, [start, drift, vol, sector]]) => {
      let close = start;
      const baseVolume = 5000000 + hashSymbol(symbol) * 65000;
      dates.forEach((date, index) => {
        const cycle = Math.sin(index / 21 + hashSymbol(symbol) / 9) * vol * 0.35;
        const shock = (seededNoise(index * 17 + hashSymbol(symbol)) - 0.48) * vol * 2;
        close = Math.max(3, close * (1 + drift + cycle + shock));
        const open = close * (1 + (seededNoise(index * 19 + hashSymbol(symbol)) - 0.5) * vol);
        const high = Math.max(open, close) * (1 + seededNoise(index * 23 + hashSymbol(symbol)) * vol);
        const low = Math.min(open, close) * (1 - seededNoise(index * 29 + hashSymbol(symbol)) * vol);
        const volume = Math.round(baseVolume * (0.65 + seededNoise(index * 31 + hashSymbol(symbol)) * 0.9));
        rows.push({ symbol, date, open, high, low, close, adjustedClose: close, volume, sector });
      });
    });
    return rows;
  }

  function parseCsv(text) {
    const rows = [];
    let field = "";
    let row = [];
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      const next = text[i + 1];
      if (char === '"' && quoted && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === "," && !quoted) {
        row.push(field);
        field = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && next === "\n") i += 1;
        row.push(field);
        if (row.some(Boolean)) rows.push(row);
        row = [];
        field = "";
      } else {
        field += char;
      }
    }
    row.push(field);
    if (row.some(Boolean)) rows.push(row);
    if (rows.length < 2) return [];

    const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    return rows.slice(1).map((values) => {
      const item = {};
      headers.forEach((header, index) => { item[header] = (values[index] || "").trim(); });
      return {
        symbol: item.symbol || item.ticker,
        date: item.date,
        open: Number(item.open),
        high: Number(item.high),
        low: Number(item.low),
        close: Number(item.close),
        adjustedClose: Number(item.adjusted_close || item.adj_close || item.close),
        volume: Number(item.volume || 0),
        sector: sectorForSymbol(item.symbol, item.sector || "Imported")
      };
    }).filter((row) => row.symbol && row.date && row.close > 0 && row.high >= row.low);
  }

  function parseGenericCsv(text) {
    const rows = [];
    let field = "";
    let row = [];
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      const next = text[i + 1];
      if (char === '"' && quoted && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === "," && !quoted) {
        row.push(field);
        field = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && next === "\n") i += 1;
        row.push(field);
        if (row.some(Boolean)) rows.push(row);
        row = [];
        field = "";
      } else {
        field += char;
      }
    }
    row.push(field);
    if (row.some(Boolean)) rows.push(row);
    if (rows.length < 2) return [];
    const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/[\s-]+/g, "_"));
    return rows.slice(1).map((values) => {
      const item = {};
      headers.forEach((header, index) => { item[header] = (values[index] || "").trim(); });
      return item;
    });
  }

  function groupBySymbol(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const symbol = String(row.symbol || "").trim().toUpperCase();
      if (!symbol) return;
      if (!groups.has(symbol)) groups.set(symbol, []);
      groups.get(symbol).push({ ...row, symbol });
    });
    groups.forEach((items) => items.sort((a, b) => a.date.localeCompare(b.date)));
    return groups;
  }

  function mean(values) {
    const clean = values.filter(Number.isFinite);
    return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
  }

  function std(values) {
    const avg = mean(values);
    const clean = values.filter(Number.isFinite);
    if (clean.length < 2) return 0;
    return Math.sqrt(mean(clean.map((value) => (value - avg) ** 2)));
  }

  function pctChange(rows, days) {
    if (rows.length <= days) return 0;
    const last = rows[rows.length - 1].adjustedClose;
    const prior = rows[rows.length - 1 - days].adjustedClose;
    return prior ? last / prior - 1 : 0;
  }

  function sma(rows, days) {
    if (rows.length < days) return mean(rows.map((row) => row.adjustedClose));
    return mean(rows.slice(-days).map((row) => row.adjustedClose));
  }

  function dailyReturns(rows, days) {
    const slice = rows.slice(Math.max(1, rows.length - days));
    return slice.map((row, index) => {
      const prior = rows[rows.length - slice.length + index - 1];
      return prior ? row.adjustedClose / prior.adjustedClose - 1 : 0;
    });
  }

  function atr(rows, days = 14) {
    const slice = rows.slice(Math.max(1, rows.length - days));
    const ranges = slice.map((row, index) => {
      const prior = rows[rows.length - slice.length + index - 1];
      const prevClose = prior ? prior.close : row.close;
      return Math.max(row.high - row.low, Math.abs(row.high - prevClose), Math.abs(row.low - prevClose));
    });
    return mean(ranges);
  }

  function maxDrawdown(rows) {
    let peak = 0;
    let drawdown = 0;
    rows.forEach((row) => {
      peak = Math.max(peak, row.adjustedClose);
      if (peak) drawdown = Math.min(drawdown, row.adjustedClose / peak - 1);
    });
    return drawdown;
  }

  function averageDollarVolume(rows, days = 20) {
    return mean(rows.slice(-days).map((row) => row.close * row.volume));
  }

  function trendScore(rows) {
    const last = rows[rows.length - 1]?.adjustedClose || 0;
    const sma50 = sma(rows, 50);
    const sma200 = sma(rows, 200);
    let score = 0.5;
    if (last > sma50) score += 0.18;
    if (last > sma200) score += 0.22;
    if (pctChange(rows, 20) > 0) score += 0.1;
    if (pctChange(rows, 5) < -0.03) score -= 0.12;
    return clamp(score, 0, 1);
  }

  function marketRegime(groups) {
    const spy = groups.get("SPY") || firstGroup(groups);
    const qqq = groups.get("QQQ") || spy;
    const stocks = [...groups.entries()].filter(([symbol]) => !BENCHMARKS.has(symbol));
    const breadth = stocks.length
      ? stocks.filter(([, rows]) => rows[rows.length - 1].adjustedClose > sma(rows, 50)).length / stocks.length
      : 0.5;
    const spyTrend = trendScore(spy);
    const qqqTrend = trendScore(qqq);
    const vol20 = std(dailyReturns(spy, 20)) * Math.sqrt(252);
    const inverseVol = clamp(1 - vol20 / 0.45, 0, 1);
    const sectorConfirmation = mean(["XLK", "XLF", "XLE"].map((symbol) => {
      const rows = groups.get(symbol);
      return rows ? trendScore(rows) : 0.5;
    }));
    const score = 0.30 * spyTrend + 0.20 * qqqTrend + 0.20 * breadth + 0.15 * inverseVol + 0.15 * sectorConfirmation;
    const regime = score >= 0.70 ? "BULLISH" : score >= 0.45 ? "NEUTRAL" : score >= 0.20 ? "BEARISH" : "PANIC";
    return { regime, score, spyTrend, qqqTrend, breadth, vol20, sectorConfirmation };
  }

  function firstGroup(groups) {
    return groups.values().next().value || [];
  }

  function metricForSymbol(symbol, rows, groups, regime) {
    const last = rows[rows.length - 1];
    const ret1 = pctChange(rows, 1);
    const ret5 = pctChange(rows, 5);
    const ret20 = pctChange(rows, 20);
    const ret60 = pctChange(rows, 60);
    const spyRows = groups.get("SPY") || rows;
    const relative20 = ret20 - pctChange(spyRows, 20);
    const vol20 = std(dailyReturns(rows, 20)) * Math.sqrt(252);
    const liquidity = averageDollarVolume(rows, 20);
    const priceAtr = atr(rows, 14);
    const trend = trendScore(rows);
    const expected20 = 0.35 * ret20 + 0.20 * ret60 + 0.20 * relative20 + 0.12 * (trend - 0.5) + 0.10 * (regime.score - 0.5) - 0.06 * vol20;
    const probability = clamp(0.5 + expected20 * 2.4 + (trend - 0.5) * 0.16 + (regime.score - 0.5) * 0.14, 0.05, 0.95);
    const score = clamp(50 + expected20 * 260 + relative20 * 110 + trend * 28 + regime.score * 18 - vol20 * 24, 0, 100);
    return {
      symbol,
      sector: last.sector || "Unknown",
      rows,
      last,
      price: last.close,
      ret1,
      ret5,
      ret20,
      ret60,
      relative20,
      vol20,
      liquidity,
      atr: priceAtr,
      drawdown: maxDrawdown(rows.slice(-252)),
      trend,
      expected20,
      probability,
      score,
      spreadBps: clamp(4 + vol20 * 26 + 25000000 / Math.max(liquidity, 1), 2, 80),
      slippageBps: clamp(3 + vol20 * 18 + 15000000 / Math.max(liquidity, 1), 2, 70)
    };
  }

  function expectedForStyle(metric, style, regime) {
    if (style === "DAY_TRADE") return metric.expected20 / 9 + metric.ret1 * 0.15;
    if (style === "OVERNIGHT_1D") return metric.expected20 / 6 + metric.ret5 * 0.08;
    if (style === "SWING_5D") return metric.expected20 / 2.4 + metric.ret5 * 0.12 + (regime.score - 0.5) * 0.015;
    return metric.expected20 + metric.ret20 * 0.08 + (regime.score - 0.5) * 0.025;
  }

  function eventRiskStatus(symbol, style) {
    const text = state.eventBlocklist.join("\n").toUpperCase();
    if (!text.includes(symbol.toUpperCase())) return "pass";
    return style === "DAY_TRADE" ? "reduce" : "reject";
  }

  function strategyStats(style) {
    const trades = state.closedTrades.filter((trade) => trade.style === style);
    const wins = trades.filter((trade) => trade.pnl > 0);
    const losses = trades.filter((trade) => trade.pnl < 0);
    const grossWin = wins.reduce((sum, trade) => sum + trade.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.pnl, 0));
    const expectancy = trades.length ? trades.reduce((sum, trade) => sum + trade.returnPct, 0) / trades.length : 0;
    const profitFactor = grossLoss ? grossWin / grossLoss : wins.length ? 99 : 0;
    const winRate = trades.length ? wins.length / trades.length : 0;
    return { trades: trades.length, winRate, expectancy, profitFactor };
  }

  function strategyValidationStatus(style) {
    const stats = strategyStats(style);
    if (stats.trades < ACCOUNT.minTradesToValidate) return "reduce";
    if (stats.expectancy < ACCOUNT.minExpectancy || stats.profitFactor < ACCOUNT.minProfitFactor) return "reject";
    return "pass";
  }

  function probabilityBucket(value) {
    if (value >= 0.8) return "80+";
    if (value >= 0.7) return "70-80";
    if (value >= 0.6) return "60-70";
    return "50-60";
  }

  function band(value, low, high) {
    if (value >= high) return "high";
    if (value <= low) return "low";
    return "mid";
  }

  function setupLearningNodes(setup) {
    const features = setup.features || tradeFeatures(setup);
    return [
      `symbol:${features.symbol}`,
      `style:${features.style}`,
      `sector:${features.sector}`,
      `regime:${features.regime}`,
      `prob:${features.probabilityBucket}`,
      `trend:${features.trendBucket}`,
      `vol:${features.volatilityBucket}`,
      `event:${features.eventRisk}`,
      `research:${features.researchAction}`,
      `news:${features.newsTone}`
    ];
  }

  function addGraphStats(map, key, trade) {
    const row = map.get(key) || { id: key, count: 0, wins: 0, pnl: 0, returnSum: 0 };
    row.count += 1;
    row.wins += trade.pnl > 0 ? 1 : 0;
    row.pnl += Number(trade.pnl || 0);
    row.returnSum += Number(trade.returnPct || 0);
    map.set(key, row);
  }

  function finalizeGraphStats(row) {
    return {
      ...row,
      winRate: row.count ? row.wins / row.count : 0,
      expectancy: row.count ? row.returnSum / row.count : 0
    };
  }

  function learningGraph(trades = state.closedTrades) {
    const nodes = new Map();
    const edges = new Map();
    trades.forEach((trade) => {
      const tradeNodes = Array.isArray(trade.learningNodes) && trade.learningNodes.length
        ? trade.learningNodes
        : setupLearningNodes(trade);
      const all = [...new Set([...tradeNodes, trade.pnl > 0 ? "outcome:win" : "outcome:loss"])];
      all.forEach((node) => addGraphStats(nodes, node, trade));
      // ponytail: tiny feature sets; if trade history gets large, move this graph build server-side.
      for (let i = 0; i < all.length; i += 1) {
        for (let j = i + 1; j < all.length; j += 1) {
          addGraphStats(edges, [all[i], all[j]].sort().join(" -> "), trade);
        }
      }
    });
    return {
      nodes: [...nodes.values()].map(finalizeGraphStats),
      edges: [...edges.values()].map(finalizeGraphStats)
    };
  }

  function learningSignal(setup) {
    const graph = learningGraph();
    const nodeIds = new Set(setupLearningNodes(setup));
    const matched = graph.nodes.filter((node) => nodeIds.has(node.id) && node.count >= 3);
    if (!matched.length) return { status: "reduce", multiplier: 0.75, score: -3, reason: "learning warmup" };
    const count = matched.reduce((sum, node) => sum + node.count, 0);
    const expectancy = matched.reduce((sum, node) => sum + node.expectancy * node.count, 0) / count;
    const winRate = matched.reduce((sum, node) => sum + node.winRate * node.count, 0) / count;
    if (count < ACCOUNT.minGraphTradesToBoost) return { status: "reduce", multiplier: 0.75, score: -3, reason: "learning sample too small" };
    if (count >= ACCOUNT.minGraphTradesToReject && expectancy < -0.004) return { status: "reject", multiplier: 0, score: -20, reason: "similar trade graph is losing" };
    if (count >= 5 && expectancy < 0) return { status: "reduce", multiplier: 0.5, score: -8, reason: "similar trade graph underperforming" };
    if (count >= ACCOUNT.minGraphTradesToBoost && expectancy > 0.003 && winRate > 0.55) return { status: "pass", multiplier: 1.05, score: 4, reason: "similar trade graph working" };
    return { status: "pass", multiplier: 1, score: 0, reason: "similar trade graph neutral" };
  }

  function gateResults(metric, style, expected, probability, regime) {
    const config = styleConfig(style, metric.symbol);
    const learning = learningSignal({ symbol: metric.symbol, style, probability, marketRegime: regime.regime, metric });
    const gates = {
      data: metric.rows.length >= 80 ? "pass" : "reject",
      liquidity: metric.liquidity >= 10000000 ? "pass" : "reject",
      volatility: metric.vol20 <= 0.75 ? "pass" : "reduce",
      prediction: expected > 0 && probability >= config.minProb ? "pass" : "reject",
      execution: metric.spreadBps <= ACCOUNT.maxSpreadBps && metric.slippageBps <= ACCOUNT.maxSlippageBps ? "pass" : "reject",
      eventRisk: eventRiskStatus(metric.symbol, style),
      strategyValidation: strategyValidationStatus(style),
      modelPack: modelPackGateStatus(metric, style),
      researchAgent: researchAgentGateStatus(metric, style),
      aiResearch: researchGateStatus(metric),
      tradeLearning: learning.status,
      dayTrading: style === "DAY_TRADE" ? dayTradingAllowed() ? "pass" : "reject" : "pass",
      accountRisk: "pass",
      exitPlan: "pass"
    };

    if (style === "DAY_TRADE") {
      gates.marketRegime = regime.regime === "PANIC" ? "reject" : "pass";
    } else if (style === "OVERNIGHT_1D") {
      gates.marketRegime = regime.regime === "PANIC" ? "reject" : regime.regime === "BEARISH" ? "reduce" : "pass";
    } else if (style === "SWING_5D") {
      gates.marketRegime = regime.regime === "BULLISH" ? "pass" : regime.regime === "NEUTRAL" ? "reduce" : "reject";
    } else {
      gates.marketRegime = regime.regime === "BULLISH" ? "pass" : "reject";
    }
    return gates;
  }

  function summarizeGateStatus(gates) {
    if (Object.values(gates).includes("reject")) return "REJECT";
    if (Object.values(gates).includes("reduce")) return "REDUCE";
    return "PASS";
  }

  function firstReject(gates) {
    const entry = Object.entries(gates).find(([, status]) => status === "reject");
    return entry ? entry[0] : "";
  }

  function buildSetup(metric, style, regime) {
    const config = styleConfig(style, metric.symbol);
    const agentCandidate = researchAgentCandidate(metric.symbol, style);
    const expected = expectedForStyle(metric, style, regime);
    const probability = clamp(metric.probability + expected * 1.8, 0.05, 0.95);
    const gates = gateResults(metric, style, expected, probability, regime);
    const learning = learningSignal({ symbol: metric.symbol, style, probability, marketRegime: regime.regime, metric });
    let gateStatus = summarizeGateStatus(gates);
    const stats = strategyStats(style);
    const recent = state.closedTrades.slice(0, 8);
    const recentLosses = recent.filter((trade) => trade.pnl < 0).length;
    const styleMultiplier = stats.trades >= ACCOUNT.minTradesToValidate && stats.expectancy > ACCOUNT.minExpectancy ? 1 : 0.5;
    const streakMultiplier = recentLosses >= ACCOUNT.maxConsecutiveLosses ? 0.35 : 1;
    const reduction = (gateStatus === "REDUCE" ? 0.5 : 1) * styleMultiplier * streakMultiplier * learning.multiplier;
    const entry = agentCandidate ? Number(agentCandidate.entry) : metric.price;
    const stopDistance = agentCandidate
      ? entry - Number(agentCandidate.stop)
      : Math.max(metric.atr * config.stopAtr, metric.price * 0.004);
    const stop = agentCandidate ? Number(agentCandidate.stop) : entry - stopDistance;
    const target = agentCandidate ? Number(agentCandidate.target) : entry + stopDistance * config.targetR;
    const riskDollars = ACCOUNT.equity * config.riskPct * reduction;
    const rawShares = Math.floor(riskDollars / stopDistance);
    const maxValueShares = Math.floor((ACCOUNT.equity * config.maxPositionWeight) / entry);
    const liquidityShares = Math.floor((metric.liquidity / entry) * 0.01);
    const shares = Math.max(0, Math.min(rawShares, maxValueShares, liquidityShares));
    const fees = estimateSetupFees(shares, entry, target);
    gates.fees = shares > 0 && fees.dragPct <= ACCOUNT.maxFeeDragPct && expected > fees.dragPct ? "pass" : shares > 0 && fees.dragPct <= ACCOUNT.maxFeeDragPct ? "reduce" : "reject";
    gateStatus = summarizeGateStatus(gates);
    const rewardToRisk = (target - entry) / stopDistance;
    const setupScore = clamp(metric.score * 0.45 + probability * 30 + rewardToRisk * 7 + regime.score * 14 - metric.vol20 * 12 - fees.dragPct * 500 + learning.score, 0, 100);
    const rejectionReason = gateStatus === "REJECT" ? firstReject(gates) : "";
    return {
      id: `${metric.symbol}-${style}-${metric.last.date}`,
      symbol: metric.symbol,
      side: "LONG",
      style,
      label: STYLE_LABELS[style],
      status: gateStatus,
      rejectionReason,
      entry,
      stop,
      target,
      shares,
      positionValue: shares * entry,
      riskDollars: shares * stopDistance,
      fees,
      accountRiskPct: ACCOUNT.equity ? shares * stopDistance / ACCOUNT.equity : 0,
      maxHold: config.horizon,
      expectedReturn: expected,
      netExpectedReturn: expected - fees.dragPct,
      probability,
      rewardToRisk,
      setupScore,
      confidence: clamp(metric.score / 100 * 0.55 + probability * 0.30 + regime.score * 0.15, 0, 1),
      gates,
      strategyStats: stats,
      researchAgent: agentCandidate,
      learning,
      metric,
      marketRegime: regime.regime,
      orderType: style === "DAY_TRADE" ? "limit intraday bracket" : "limit bracket"
    };
  }

  function analyze(rows, universeSymbols = []) {
    const groups = groupBySymbol(rows);
    const regime = marketRegime(groups);
    const allowed = new Set(universeSymbols.map((symbol) => symbol.toUpperCase()).filter(Boolean));
    const metrics = [...groups.entries()]
      .filter(([symbol, items]) => items.length > 30 && !BENCHMARKS.has(symbol) && (!allowed.size || allowed.has(symbol)))
      .map(([symbol, items]) => metricForSymbol(symbol, items, groups, regime))
      .sort((a, b) => b.score - a.score);
    const setups = metrics.flatMap((metric) => Object.keys(STYLE_CONFIG).map((style) => buildSetup(metric, style, regime)))
      .sort((a, b) => {
        const passRank = { PASS: 2, REDUCE: 1, REJECT: 0 };
        return passRank[b.status] - passRank[a.status] || b.setupScore - a.setupScore;
      });
    return { groups, regime, metrics, setups, latestDate: latestDate(rows) };
  }

  function latestDate(rows) {
    return rows.reduce((latest, row) => row.date > latest ? row.date : latest, "");
  }

  const state = {
    data: [],
    analysis: null,
    selectedSymbol: "",
    selectedStyle: "ALL",
    selectedSetupId: "",
    activeTab: "journal",
    dataSource: "demo",
    dataOrigin: "",
    marketMeta: { source: "", latestDate: "" },
    chartRange: 66,
    rankSort: { key: "score", dir: "desc" },
    watchlistView: "ALL",
    pinnedSymbols: new Set(),
    searchNavigated: false,
    ui: defaultUi(),
    mode: "ALERT_ONLY",
    paused: false,
    orders: [],
    closedTrades: [],
    positions: [],
    openOrders: [],
    universe: [...DEFAULT_UNIVERSE],
    autoScout: false,
    autoScoutSeen: new Set(),
    viewMode: "DETAILED",
    serverStore: false,
    auditCount: 0,
    modelPack: null,
    researchAgent: null,
    researchSnapshot: null,
    researchInFlight: false,
    openAiEnabled: false,
    openAiModel: "",
    lastStateSave: "",
    killSwitch: false,
    eventBlocklist: [],
    journal: []
  };

  async function initDashboard() {
    if (location.protocol === "file:") {
      try {
        const response = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
        if (response.ok) {
          location.replace(API_BASE);
          return;
        }
      } catch {
        // ponytail: keep the read-only file fallback when the local server is not running.
      }
    }
    await loadState();
    await syncServerHealth();
    await loadModelPack();
    await loadResearchAgent();
    await loadResearchSnapshot();
    await loadMarketBars();
    state.analysis = analyze(state.data, state.universe);
    markOpenOrdersToMarket();
    selectBotPick();
    wireEvents();
    render();
    refreshResearch(true).then(() => render()).catch(() => {});
    setInterval(() => refreshResearch(true).then(() => render()).catch(() => {}), RESEARCH_REFRESH_MS);
  }

  async function loadState() {
    try {
      let saved = JSON.parse(localStorage.getItem("spa_state") || "{}");
      if (typeof fetch !== "undefined") {
        try {
          const response = await fetch(`${API_BASE}/api/state`);
          if (response.ok) {
            const serverState = await response.json();
            state.serverStore = true;
            saved = serverState.state && Object.keys(serverState.state).length ? serverState.state : saved;
            state.auditCount = Array.isArray(serverState.audit) ? serverState.audit.length : 0;
            if (Array.isArray(serverState.audit) && serverState.audit.length) {
              state.journal = serverState.audit.slice(-200).reverse().map((event) => ({
                time: journalTime(event.time),
                type: event.type || event.source || "Audit",
                message: event.summary || event.message || auditSummary(event)
              }));
            }
          }
        } catch {
          state.serverStore = false;
          // ponytail: server store unavailable in file mode; localStorage fallback covers it.
        }
      }
      state.universe = Array.isArray(saved.universe) && saved.universe.length ? saved.universe : state.universe;
      state.viewMode = saved.viewMode === "FOCUS" ? "FOCUS" : "DETAILED";
      state.orders = Array.isArray(saved.orders) ? saved.orders : [];
      state.closedTrades = Array.isArray(saved.closedTrades) ? saved.closedTrades : [];
      state.journal = state.journal.length ? state.journal : Array.isArray(saved.journal) ? saved.journal.slice(0, 200) : [];
      state.eventBlocklist = Array.isArray(saved.eventBlocklist) ? saved.eventBlocklist : [];
      state.ui = sanitizeUi(saved.ui);
      if (saved.account) Object.assign(ACCOUNT, saved.account);
      // ponytail: migrate state saved before broker integration was removed.
      ACCOUNT.commissionPlan = ACCOUNT.commissionPlan === "ZERO" || ACCOUNT.commissionPlan === "IBKR_LITE" ? "ZERO" : "PER_SHARE";
      ["ibkrMode", "maxAutoTradesPerDay", "minPaperTradesForLive"].forEach((key) => delete ACCOUNT[key]);
    } catch {
      // ponytail: local persistence is convenience only; corrupted state falls back to defaults.
    }
    state.pinnedSymbols = loadPinnedSymbols();
  }

  // Saved display preferences are untrusted input: keep only known keys and values.
  function sanitizeUi(saved) {
    const ui = defaultUi();
    if (!saved || typeof saved !== "object") return ui;
    const known = new Set(WATCH_COLUMNS.map((c) => c.key));
    if (Array.isArray(saved.columns)) ui.columns = saved.columns.filter((key) => known.has(key));
    RANK_FACTORS.forEach((f) => {
      const item = saved.rank?.[f.key];
      if (item) ui.rank[f.key] = { dir: item.dir === -1 ? -1 : 1, weight: [0, 1, 2, 3].includes(item.weight) ? item.weight : f.weight };
    });
    CHART_LAYERS.forEach(([key]) => { if (typeof saved.indicators?.[key] === "boolean") ui.indicators[key] = saved.indicators[key]; });
    if (["S", "M", "L"].includes(saved.textSize)) ui.textSize = saved.textSize;
    if (["comfortable", "compact"].includes(saved.density)) ui.density = saved.density;
    if (LAYOUTS.some((l) => l.key === saved.layout)) ui.layout = saved.layout;
    if (WINDOWS.includes(saved.maximized)) ui.maximized = saved.maximized;
    return ui;
  }

  function saveState() {
    const payload = {
      account: ACCOUNT,
      viewMode: state.viewMode,
      universe: state.universe,
      orders: state.orders.slice(0, 100),
      closedTrades: state.closedTrades.slice(0, 500),
      journal: state.journal.slice(0, 200),
      modelVersion: MODEL_VERSION,
      eventBlocklist: state.eventBlocklist,
      ui: state.ui
    };
    state.lastStateSave = new Date().toLocaleTimeString();
    try {
      localStorage.setItem("spa_state", JSON.stringify(payload));
    } catch {
      // ponytail: storage full should not block trading gates.
    }
    if (typeof fetch !== "undefined") {
      fetch(`${API_BASE}/api/state`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(() => {});
    }
  }

  function bestSetupForSymbol(symbol) {
    const style = state.selectedStyle;
    return state.analysis.setups.find((setup) => setup.symbol === symbol && (style === "ALL" || setup.style === style))
      || state.analysis.setups.find((setup) => setup.symbol === symbol)
      || state.analysis.setups[0];
  }

  function selectedSetup() {
    return state.analysis.setups.find((setup) => setup.id === state.selectedSetupId) || bestSetupForSymbol(state.selectedSymbol);
  }

  async function syncServerHealth() {
    try {
      const health = await apiGet("/api/health");
      state.openAiEnabled = Boolean(health.openAiEnabled);
      state.openAiModel = health.openAiModel || "";
    } catch {
      state.openAiEnabled = false;
      state.openAiModel = "";
    }
  }

  async function loadModelPack() {
    try {
      const result = await apiGet("/api/model-pack");
      state.modelPack = result.modelPack || null;
    } catch {
      state.modelPack = null;
    }
  }

  async function loadResearchAgent() {
    try {
      const result = await apiGet("/api/research-agent");
      state.researchAgent = result.result || null;
    } catch {
      state.researchAgent = null;
    }
  }

  async function loadMarketBars() {
    try {
      const result = await apiGet("/api/market-bars");
      const rows = result.exists ? Object.entries(result.market.bars).flatMap(([symbol, bars]) => bars.map((bar) => ({
        symbol, date: bar.date, open: bar.open, high: bar.high, low: bar.low, close: bar.close, adjustedClose: bar.close, volume: Number(bar.volume || 0), sector: sectorForSymbol(symbol)
      }))) : [];
      if (rows.length) {
        state.data = rows;
        state.dataSource = "research";
        state.dataOrigin = "research";
        state.marketMeta = {
          source: typeof result.market.source === "string" ? result.market.source.trim() : "",
          latestDate: typeof result.market.latestDate === "string" ? result.market.latestDate.trim() : ""
        };
        // ponytail: page loads are not audit events; keep this note local so the journal stays signal.
        state.journal.unshift({ time: journalTime(), type: "Data", message: `Loaded daily bars through ${result.market.latestDate} for ${Object.keys(result.market.bars).length} symbols` });
        return;
      }
    } catch {
      // ponytail: fall through to clearly labelled demo data when the server or bar cache is unavailable.
    }
    state.data = generateSampleData();
    state.dataSource = "demo";
    state.dataOrigin = "demo";
    state.marketMeta = { source: "", latestDate: "" };
    state.journal.unshift(journalLine("No real bar cache found: showing DEMO ONLY simulated prices (not for real orders). Run run_research_agent.py to load real data.", "Data"));
  }

  function currentDataSource() {
    return state.dataOrigin || state.dataSource;
  }

  function cleanLabelText(value) {
    return String(value ?? "").replace(/[\r\n\t]+/g, " ").trim();
  }

  function planProvenance(setup, context = {}) {
    const hasOwn = (key) => Object.prototype.hasOwnProperty.call(context, key);
    const sourceType = hasOwn("dataSource") ? context.dataSource : currentDataSource();
    const rawDate = hasOwn("asOfDate")
      ? context.asOfDate
      : (setup?.metric?.last?.date || state.marketMeta?.latestDate || state.analysis?.latestDate || "");
    const dateMatch = cleanLabelText(rawDate).match(/^(\d{4}-\d{2}-\d{2})$/);
    const asOfDate = dateMatch ? dateMatch[1] : "";
    const dateText = asOfDate ? `as of ${asOfDate}` : "date unknown";
    const rawProvider = hasOwn("provider")
      ? context.provider
      : (sourceType === "research" ? state.marketMeta?.source : "");
    const providerClean = cleanLabelText(rawProvider);
    const provider = providerClean && !/^(unknown|unavailable|unrecorded|none)$/i.test(providerClean) ? providerClean : "";
    const stale = context.stale === true;
    const unavailable = context.unavailable === true || sourceType === "unavailable";

    if (sourceType === "demo") {
      return {
        kind: "demo",
        isDemo: true,
        sourceType: "demo",
        provider: "",
        asOfDate,
        dateText,
        badge: "DEMO ONLY",
        sourceLabel: `DEMO ONLY (simulated prices, ${dateText})`,
        planTitle: "SIMULATED / EDUCATIONAL ORDER PLAN — DEMO ONLY — NOT FOR REAL ORDERS",
        disclaimer: "Simulated/educational demo data only. NOT live quotes, NOT trade approval, and NOT for real orders.",
        csvNote: `DEMO ONLY: simulated/educational (${dateText}); NOT for real orders; no broker action`,
        ticketNotice: `Simulated prices (${dateText}). Educational only — NOT live quotes, NOT trade approval, NOT for real orders.`
      };
    }

    if (unavailable) {
      return {
        kind: "unavailable",
        isDemo: false,
        sourceType: "unavailable",
        provider: "",
        asOfDate,
        dateText,
        badge: "SOURCE UNAVAILABLE",
        sourceLabel: `data source unavailable (${dateText})`,
        planTitle: "Order plan — data source unavailable — NOT a live quote",
        disclaimer: `Data source unavailable (${dateText}). Not a live quote, no order approval, and not for real orders.`,
        csvNote: `Source unavailable (${dateText}); not live quote; no order approval; manual verification required`,
        ticketNotice: `Data source unavailable (${dateText}). Not a live quote — no order approval.`
      };
    }

    if (sourceType === "research") {
      const providerText = provider || "source unknown";
      const prefix = stale ? "STALE " : "";
      return {
        kind: stale ? "stale" : "daily",
        isDemo: false,
        sourceType: "research",
        provider,
        asOfDate,
        dateText,
        badge: `${prefix}DAILY BARS`,
        sourceLabel: `${prefix}daily bars (${providerText}, ${dateText})`,
        planTitle: `${prefix}Daily-bar order plan — manual review only — NOT a live quote`,
        disclaimer: `Source: ${prefix}daily bars (${providerText}, ${dateText}). Not a live quote. No order approval — manual review only.`,
        csvNote: `${prefix}daily bars (${providerText}, ${dateText}); not live quote; no order approval; manual review only`,
        ticketNotice: `${prefix}Daily bars (${providerText}, ${dateText}). Not a live quote — no order approval; manual review only.`
      };
    }

    if (sourceType === "csv") {
      const providerText = provider || "source unverified";
      const prefix = stale ? "STALE " : "";
      return {
        kind: stale ? "stale" : "csv",
        isDemo: false,
        sourceType: "csv",
        provider,
        asOfDate,
        dateText,
        badge: `${prefix}IMPORTED CSV`,
        sourceLabel: `${prefix}imported CSV (${providerText}, ${dateText})`,
        planTitle: `${prefix}Imported CSV order plan — unverified source — NOT a live quote`,
        disclaimer: `Source: ${prefix}imported CSV (${providerText}, ${dateText}). Not a live quote. No order approval — manual review only.`,
        csvNote: `${prefix}imported CSV (${providerText}, ${dateText}); unverified source; not live quote; no order approval; manual review only`,
        ticketNotice: `${prefix}Imported CSV (${providerText}, ${dateText}). Unverified source — not a live quote; no order approval.`
      };
    }

    // Any unknown or unverified source (including an unconfirmed "live" string) is never classified as live.
    const providerSuffix = provider ? ` (${provider})` : "";
    return {
      kind: "unknown",
      isDemo: false,
      sourceType: cleanLabelText(sourceType) || "unknown",
      provider,
      asOfDate,
      dateText,
      badge: "UNKNOWN SOURCE",
      sourceLabel: `unknown source${providerSuffix} (${dateText})`,
      planTitle: "Order plan — unknown data source — NOT a live quote",
      disclaimer: `Data source is unknown${providerSuffix} (${dateText}). Not a live quote and no order approval — verify source independently.`,
      csvNote: `Unknown source${providerSuffix} (${dateText}); not live quote; no order approval; verify source independently`,
      ticketNotice: `Unknown data source${providerSuffix} (${dateText}). Not a live quote — no order approval.`
    };
  }

  function dataSourceLabel() {
    return planProvenance(null).sourceLabel;
  }

  async function loadResearchSnapshot() {
    try {
      const result = await apiGet("/api/research-snapshot");
      state.researchSnapshot = result.snapshot || null;
    } catch {
      state.researchSnapshot = null;
    }
  }

  function rsi(rows, days = 14) {
    const returns = dailyReturns(rows, days);
    const gains = returns.map((value) => Math.max(0, value));
    const losses = returns.map((value) => Math.max(0, -value));
    const avgLoss = mean(losses);
    if (!avgLoss) return 100;
    return 100 - (100 / (1 + mean(gains) / avgLoss));
  }

  function volumeTrend(rows) {
    const recent = mean(rows.slice(-5).map((row) => row.volume));
    const base = mean(rows.slice(-20).map((row) => row.volume));
    return base ? recent / base - 1 : 0;
  }

  function technicalForSymbol(symbol, rows, groups) {
    const spyRows = groups.get("SPY") || rows;
    return {
      price: rows.at(-1)?.adjustedClose || rows.at(-1)?.close || 0,
      sma20: sma(rows, 20),
      sma50: sma(rows, 50),
      sma200: sma(rows, 200),
      rsi14: rsi(rows, 14),
      atr14: atr(rows, 14),
      relative_20d: pctChange(rows, 20) - pctChange(spyRows, 20),
      volume_trend: volumeTrend(rows)
    };
  }

  function researchDecision(technical) {
    const reasons = [];
    let action = "pass";
    if (technical.price < technical.sma200) {
      action = "reject";
      reasons.push("below SMA200");
    } else if (technical.price < technical.sma50) {
      action = "reduce";
      reasons.push("below SMA50");
    }
    if (technical.rsi14 > 72) {
      action = action === "reject" ? "reject" : "reduce";
      reasons.push("RSI extended");
    }
    if (technical.relative_20d < -0.04) {
      action = action === "reject" ? "reject" : "reduce";
      reasons.push("weak 20D relative strength");
    }
    if (!reasons.length) reasons.push("trend and relative strength acceptable");
    return { action, reasons };
  }

  function researchView(symbol, technical, decision) {
    const trend = technical.price >= technical.sma50 ? "constructive trend" : "trend under pressure";
    const rsiText = technical.rsi14 > 72 ? "RSI extended" : technical.rsi14 < 35 ? "RSI washed out" : "RSI neutral";
    return `${symbol} ${trend}; ${rsiText}; ${decision.action === "pass" ? "no research reduction" : "sizing/trade gate tightened"}.`;
  }

  function buildResearchSnapshot(rows, universeSymbols = []) {
    const groups = groupBySymbol(rows);
    const regime = marketRegime(groups);
    const symbols = {};
    universeSymbols.forEach((symbol) => {
      const clean = String(symbol || "").toUpperCase();
      const symbolRows = groups.get(clean);
      if (!symbolRows?.length) return;
      const technical = technicalForSymbol(clean, symbolRows, groups);
      const decision = researchDecision(technical);
      symbols[clean] = {
        technical,
        news: [],
        news_status: "news_unavailable",
        ai_view: researchView(clean, technical, decision),
        action: decision.action,
        reasons: decision.reasons
      };
    });
    const spy = groups.get("SPY") || firstGroup(groups);
    return {
      schema_version: 1,
      created_at: new Date().toISOString(),
      research_version: RESEARCH_VERSION,
      market: {
        regime: regime.regime,
        breadth: regime.breadth,
        spy_sma50: spy.length ? sma(spy, 50) : 0,
        spy_sma200: spy.length ? sma(spy, 200) : 0
      },
      symbols
    };
  }

  function withCachedNews(snapshot) {
    const previous = state.researchSnapshot?.symbols || {};
    Object.entries(snapshot.symbols || {}).forEach(([symbol, row]) => {
      const old = previous[symbol];
      if (!old) return;
      row.news = Array.isArray(old.news) ? old.news : row.news;
      row.news_status = old.news_status || row.news_status;
      row.news_error = old.news_error || "";
      if ((row.news || []).some((item) => item.sentiment === "negative") && row.action === "pass") {
        row.action = "reduce";
        row.reasons = [...new Set([...(row.reasons || []), "negative headline risk"])];
      }
    });
    return snapshot;
  }

  function refreshLocalResearch() {
    if (!state.data.length || !state.universe.length) return;
    state.researchSnapshot = withCachedNews(buildResearchSnapshot(state.data, state.universe));
  }

  async function refreshResearch(silent = false) {
    if (!state.analysis || state.researchInFlight) return;
    state.researchInFlight = true;
    try {
      await Promise.all([loadModelPack(), loadResearchAgent()]);
      const local = withCachedNews(buildResearchSnapshot(state.data, state.universe));
      state.researchSnapshot = local;
      // Simulated prices must never be persisted or sent to news/AI review as market context.
      if (state.dataSource !== "demo") {
        try {
          const result = await apiPost("/api/research-refresh", { snapshot: local, symbols: state.universe });
          state.researchSnapshot = result.snapshot || local;
        } catch {
          // ponytail: local technical snapshot is enough when server/news is unavailable.
        }
      }
      state.analysis = analyze(state.data, state.universe);
      selectBotPick();
      if (!silent) state.journal.unshift(journalLine(`Market context refreshed for ${Object.keys(state.researchSnapshot.symbols || {}).length} symbol(s)`, "Research"));
    } finally {
      state.researchInFlight = false;
    }
  }

  function wireEvents() {
    document.getElementById("bot-mode").addEventListener("change", (event) => {
      state.mode = event.target.value === "PAPER" ? "PAPER" : "ALERT_ONLY";
      state.journal.unshift(journalLine(`Mode changed to ${state.mode}`, "Mode"));
      render();
    });
    document.getElementById("pause-bot").addEventListener("click", () => {
      state.paused = !state.paused;
      state.journal.unshift(journalLine(state.paused ? "Bot paused" : "Bot resumed", "Mode"));
      render();
    });
    document.querySelectorAll(".style-filter").forEach((button) => {
      button.addEventListener("click", () => {
        state.selectedStyle = button.dataset.style;
        state.selectedSetupId = bestSetupForSymbol(state.selectedSymbol)?.id || "";
        render();
      });
    });
    document.querySelectorAll(".tab").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeTab = button.dataset.tab;
        state.dockCollapsed = false;
        renderBlotter();
      });
    });
    document.querySelectorAll(".tab-group-label").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeTab = button.parentElement.querySelector(".tab").dataset.tab;
        state.dockCollapsed = false;
        renderBlotter();
      });
    });
    document.getElementById("dock-toggle").addEventListener("click", () => {
      state.dockCollapsed = !state.dockCollapsed;
      renderBlotter();
    });
    document.querySelectorAll(".section-link").forEach((button) => {
      button.addEventListener("click", () => {
        const analysisTab = button.dataset.analysisTab;
        // ponytail: Research/Backtests/Portfolio/Activity are the analysis hub opened full-height on its matching tab.
        document.body.dataset.view = analysisTab ? "hub" : "trade";
        // ponytail: the trade-view dock only shows .dock-tab tabs; fall back to the journal.
        if (!analysisTab && !document.querySelector(`.tab.dock-tab[data-tab="${state.activeTab}"]`)) state.activeTab = "journal";
        if (analysisTab) {
          state.viewMode = "DETAILED";
          state.activeTab = analysisTab;
          state.dockCollapsed = false;
        }
        document.querySelectorAll(".section-link").forEach((item) => {
          item.classList.toggle("is-active", item === button);
          if (item === button) item.setAttribute("aria-current", "page");
          else item.removeAttribute("aria-current");
        });
        render();
        window.scrollTo(0, 0);
      });
    });
    document.querySelectorAll("[data-watchlist-view]").forEach((button) => {
      button.addEventListener("click", () => setWatchlistView(button.dataset.watchlistView));
    });
    document.getElementById("watchlist-view-meta")?.addEventListener("click", (event) => {
      if (!event.target.closest("[data-clear-search]")) return;
      clearSymbolSearch({ focusSearch: true });
    });
    const watchlistBody = document.getElementById("watchlist-body");
    watchlistBody.addEventListener("click", (event) => {
      const pinBtn = event.target.closest("button.pin-toggle[data-pin-symbol]");
      if (pinBtn) {
        event.stopPropagation();
        const rows = [...watchlistBody.querySelectorAll("tr[data-symbol]")];
        const rowIndex = rows.indexOf(pinBtn.closest("tr[data-symbol]"));
        handleTogglePin(pinBtn.dataset.pinSymbol, { restoreFocus: event.detail === 0, rowIndex });
        return;
      }
      const cta = event.target.closest("[data-watchlist-cta]");
      if (cta) {
        if (cta.dataset.watchlistCta === "show-all") setWatchlistView("ALL");
        else if (cta.dataset.watchlistCta === "clear-sector") {
          sectorFilter.value = "";
          sectorFilter.focus();
          applySectorFilter();
        } else if (cta.dataset.watchlistCta === "clear-search") clearSymbolSearch({ focusSearch: true });
        return;
      }
      const row = event.target.closest("tr[data-symbol]");
      if (row && !event.target.closest("button, a, input, select, textarea")) {
        selectSymbol(row.dataset.symbol);
      }
    });
    watchlistBody.addEventListener("keydown", (event) => {
      if (event.target.closest("button, a, input, select, textarea")) return;
      const row = event.target.closest("tr[data-symbol]");
      if (!row) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      selectSymbol(row.dataset.symbol);
    });
    const sectorFilter = document.getElementById("watchlist-sector");
    function applySectorFilter() {
      state.searchNavigated = false;
      renderWatchlist();
      const count = watchlistBody.querySelectorAll("tr[data-symbol]").length;
      announceWatchlist(`${sectorFilter.value || "All sectors"}, ${count} symbol${count === 1 ? "" : "s"} shown.`);
    }
    sectorFilter.addEventListener("change", applySectorFilter);
    const symbolSearch = document.getElementById("symbol-search");
    symbolSearch.addEventListener("input", () => {
      state.searchNavigated = false;
      renderWatchlist();
    });
    symbolSearch.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const moved = moveSelection(event.key === "ArrowDown" ? 1 : -1);
        if (moved) state.searchNavigated = true;
        return;
      }
      if (event.key === "Escape" && symbolSearch.value) {
        event.preventDefault();
        clearSymbolSearch({ focusSearch: true });
        return;
      }
      if (event.key === "Enter") {
        const visibleRows = [...document.querySelectorAll("#watchlist-body tr[data-symbol]")];
        if (!visibleRows.length) return;
        event.preventDefault();
        const targetSymbol = state.searchNavigated && visibleRows.some((r) => r.dataset.symbol === state.selectedSymbol)
          ? state.selectedSymbol
          : visibleRows[0].dataset.symbol;
        state.searchNavigated = false;
        selectSymbol(targetSymbol);
      }
    });
    document.getElementById("watchlist-head").addEventListener("click", (event) => {
      const key = event.target.closest("button[data-sort]")?.dataset.sort;
      if (!key) return;
      state.rankSort = { key, dir: state.rankSort.key === key && state.rankSort.dir === "desc" ? "asc" : key === "symbol" || key === "sector" ? "asc" : "desc" };
      renderWatchlist();
    });
    document.getElementById("columns-list").addEventListener("change", (event) => {
      const key = event.target.dataset.column;
      if (key) changeUi((ui) => { ui.columns = WATCH_COLUMNS.map((c) => c.key).filter((k) => k === key ? event.target.checked : ui.columns.includes(k)); });
    });
    document.getElementById("columns-reset").addEventListener("click", () => changeUi((ui) => { ui.columns = [...DEFAULT_COLUMNS]; }));
    document.getElementById("indicators-list").addEventListener("change", (event) => {
      const key = event.target.dataset.layer;
      if (key) changeUi((ui) => { ui.indicators[key] = event.target.checked; }, { chart: true });
    });
    document.getElementById("rank-factors").addEventListener("click", (event) => {
      const flip = event.target.closest("[data-rank-dir]")?.dataset.rankDir;
      const weight = event.target.closest("[data-rank-weight]")?.dataset.rankWeight;
      if (flip) changeUi((ui) => { ui.rank[flip].dir *= -1; });
      if (weight) {
        const [key, w] = weight.split(":");
        changeUi((ui) => { ui.rank[key].weight = Number(w); });
      }
    });
    document.getElementById("rank-reset").addEventListener("click", () => changeUi((ui) => { ui.rank = defaultUi().rank; }));
    document.getElementById("rank-apply").addEventListener("click", () => {
      state.rankSort = { key: "myRank", dir: "desc" };
      changeUi((ui) => { if (!ui.columns.includes("myRank")) ui.columns = WATCH_COLUMNS.map((c) => c.key).filter((k) => k === "myRank" || ui.columns.includes(k)); });
      document.getElementById("rank-popover").hidePopover?.();
    });
    document.querySelectorAll("[data-text-size]").forEach((b) => b.addEventListener("click", () => changeUi((ui) => { ui.textSize = b.dataset.textSize; }, { chart: true })));
    document.querySelectorAll("[data-density]").forEach((b) => b.addEventListener("click", () => changeUi((ui) => { ui.density = b.dataset.density; }, { chart: true })));
    document.querySelectorAll("[data-win-max]").forEach((b) => b.addEventListener("click", () =>
      changeUi((ui) => { ui.maximized = ui.maximized === b.dataset.winMax ? "" : b.dataset.winMax; })));
    document.getElementById("layout-list").addEventListener("click", (event) => {
      const key = event.target.closest("[data-layout]")?.dataset.layout;
      const layout = LAYOUTS.find((l) => l.key === key);
      if (!layout) return;
      state.dockCollapsed = !layout.dock;
      if (key === "screening") state.rankSort = { key: "myRank", dir: "desc" };
      changeUi((ui) => { ui.layout = key; ui.maximized = ""; ui.columns = [...layout.columns]; });
      renderBlotter();
      document.getElementById("layout-popover").hidePopover?.();
    });
    document.getElementById("ui-reset").addEventListener("click", () => changeUi((ui) => Object.assign(ui, defaultUi()), { chart: true }));
    document.querySelectorAll("[data-range]").forEach((button) => {
      button.addEventListener("click", () => {
        state.chartRange = Number(button.dataset.range);
        document.querySelectorAll("[data-range]").forEach((item) => item.classList.toggle("is-active", item === button));
        drawChart();
      });
    });
    const chart = document.getElementById("price-chart");
    chart.addEventListener("mousemove", (event) => {
      const rect = chart.getBoundingClientRect();
      state.chartHover = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      drawChart();
    });
    chart.addEventListener("mouseleave", () => {
      state.chartHover = null;
      drawChart();
    });
    let chartFrame = 0;
    const queueChart = () => {
      cancelAnimationFrame(chartFrame);
      chartFrame = requestAnimationFrame(() => drawChart());
    };
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(queueChart).observe(chart.parentElement);
    else window.addEventListener("resize", queueChart);
    document.addEventListener("keydown", (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable;
      if (event.key === "Escape" && state.ui.maximized && !document.querySelector(":popover-open")) {
        changeUi((ui) => { ui.maximized = ""; });
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        document.getElementById("symbol-search").focus();
      } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !typing && document.body.dataset.view !== "hub" && !event.target.closest?.(".tabs, .app-nav, .blotter-content, details")) {
        event.preventDefault();
        const focusInWatchlist = Boolean(document.activeElement?.closest?.("#watchlist-body"));
        moveSelection(event.key === "ArrowDown" ? 1 : -1, { focusSelectedRow: focusInWatchlist });
      }
    });
    document.getElementById("paper-order").addEventListener("click", submitPaperOrder);
    document.getElementById("copy-plan").addEventListener("click", copyOrderPlan);
    document.getElementById("export-plan").addEventListener("click", exportOrderPlan);
    document.getElementById("reject-setup").addEventListener("click", rejectSetup);
    document.getElementById("csv-file").addEventListener("change", importCsv);
    document.getElementById("positions-file").addEventListener("change", importPositions);
    document.getElementById("orders-file").addEventListener("change", importOpenOrders);
    document.getElementById("auto-scout").addEventListener("click", toggleAutoScout);
    document.getElementById("view-mode").addEventListener("click", () => {
      state.viewMode = state.viewMode === "DETAILED" ? "FOCUS" : "DETAILED";
      state.journal.unshift(journalLine(`View mode changed to ${state.viewMode.toLowerCase()}`, "View"));
      saveState();
      render();
    });
    document.getElementById("apply-universe").addEventListener("click", applyUniverse);
    document.getElementById("refresh-research").addEventListener("click", async () => {
      await refreshResearch(false);
      render();
    });
    document.getElementById("event-blocklist").addEventListener("change", applyEventBlocklist);
    document.getElementById("account-equity-input").addEventListener("change", updateAccountInputs);
    document.getElementById("buying-power-input").addEventListener("change", updateAccountInputs);
    document.getElementById("day-pl-input").addEventListener("change", updateAccountInputs);
    document.getElementById("daily-max-loss-input").addEventListener("change", updateAccountInputs);
    document.getElementById("daily-profit-target-input").addEventListener("change", updateAccountInputs);
    document.getElementById("daily-max-profit-input").addEventListener("change", updateAccountInputs);
    document.getElementById("day-trade-eligible").addEventListener("change", updateAccountInputs);
    document.getElementById("day-trade-min-input").addEventListener("change", updateAccountInputs);
    document.getElementById("commission-plan").addEventListener("change", updateAccountInputs);
    document.getElementById("commission-per-share-input").addEventListener("change", updateAccountInputs);
    document.getElementById("min-commission-input").addEventListener("change", updateAccountInputs);
    renderClock();
    setInterval(renderClock, 30000);
  }

  function renderClock() {
    const clock = document.getElementById("status-clock");
    if (!clock) return;
    const time = (timeZone) => new Date().toLocaleTimeString("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
    clock.textContent = `ET ${time("America/New_York")} · PHT ${time("Asia/Manila")}`;
  }


  function renderStatusBar() {
    const prov = planProvenance(null);
    const source = document.getElementById("status-source");
    source.textContent = prov.isDemo ? "DEMO ONLY · simulated prices" : `Data: ${prov.sourceLabel}`;
    source.classList.toggle("is-demo", prov.isDemo);
    document.getElementById("status-mode").textContent = `Mode: ${executionModeLabel()}`;
    document.getElementById("status-scout").textContent = `Auto Scout: ${state.autoScout ? "on" : "off"}`;
    const paused = document.getElementById("status-paused");
    paused.textContent = state.paused ? "PAUSED · new orders blocked" : "Running";
    paused.classList.toggle("is-alert", state.paused);
  }


  function renderSymbolBar() {
    const target = document.getElementById("symbol-quote");
    if (!target) return;
    const metric = state.analysis.metrics.find((item) => item.symbol === state.selectedSymbol) || state.analysis.metrics[0];
    if (!metric) {
      target.innerHTML = `<b class="sq-symbol">\u2014</b><span class="muted">No symbol data</span>`;
      return;
    }
    const prov = planProvenance(null, { asOfDate: metric.last?.date || "" });
    const previous = metric.rows.at(-2);
    const change = previous ? metric.price - previous.close : NaN;
    const cls = !Number.isFinite(change) || change === 0 ? "" : change > 0 ? "positive" : "negative";
    target.innerHTML = `
      <b class="sq-symbol">${esc(metric.symbol)}</b>
      <span class="sq-last">${formatPrice(metric.price)}</span>
      <span class="sq-change ${cls}">${signedPrice(change)} ${formatSignedPct(metric.ret1)}</span>
      <span class="sq-meta">Vol ${metric.last.volume ? compactNumber(metric.last.volume) : "\u2014"} · H ${formatPrice(metric.last.high)} · L ${formatPrice(metric.last.low)} · ${esc(metric.sector)}</span>
      <span class="source-badge ${prov.isDemo ? "is-demo" : ""}">${esc(prov.badge)}${prov.isDemo ? " · simulated" : ` · ${esc(prov.dateText)}`}</span>`;
  }

  function render() {
    const activeSetup = selectedSetup();
    if (activeSetup) {
      state.selectedSymbol = activeSetup.symbol;
      state.selectedSetupId = activeSetup.id;
    }
    document.body.classList.toggle("simple-mode", state.viewMode !== "DETAILED");
    document.getElementById("bot-mode").value = state.mode;
    document.getElementById("account-equity-input").value = ACCOUNT.equity;
    document.getElementById("buying-power-input").value = ACCOUNT.buyingPower;
    document.getElementById("day-pl-input").value = ACCOUNT.dayPL;
    document.getElementById("daily-max-loss-input").value = ACCOUNT.dailyMaxLossDollars;
    document.getElementById("daily-profit-target-input").value = ACCOUNT.dailyProfitTargetDollars;
    document.getElementById("daily-max-profit-input").value = ACCOUNT.dailyMaxProfitDollars;
    document.getElementById("day-trade-eligible").value = ACCOUNT.dayTradingEligible ? "YES" : "NO";
    document.getElementById("day-trade-min-input").value = ACCOUNT.dayTradingMinimum;
    document.getElementById("commission-plan").value = ACCOUNT.commissionPlan;
    document.getElementById("commission-per-share-input").value = ACCOUNT.commissionPerShare;
    document.getElementById("min-commission-input").value = ACCOUNT.minCommission;
    document.getElementById("auto-scout").textContent = state.autoScout ? "Auto Scout On" : "Auto Scout Off";
    document.getElementById("view-mode").textContent = state.viewMode === "DETAILED" ? "Focus View" : "Full Workspace";
    const universeInput = document.getElementById("universe-input");
    if (document.activeElement !== universeInput) universeInput.value = state.universe.join(", ");
    const eventInput = document.getElementById("event-blocklist");
    if (document.activeElement !== eventInput) eventInput.value = state.eventBlocklist.join("\n");
    document.getElementById("market-regime").textContent = `${state.analysis.regime.regime} ${formatPct(state.analysis.regime.score, 0)}`;
    document.getElementById("account-equity").textContent = formatPrice(ACCOUNT.equity);
    document.getElementById("account-buying-power").textContent = formatPrice(ACCOUNT.buyingPower);
    const dayPl = document.getElementById("account-day-pl");
    dayPl.textContent = signedPrice(ACCOUNT.dayPL);
    dayPl.className = ACCOUNT.dayPL > 0 ? "positive" : ACCOUNT.dayPL < 0 ? "negative" : "";
    document.getElementById("account-loss-limit").textContent = formatPrice(dailyLossLimitDollars());
    document.getElementById("open-risk").textContent = formatPct(ACCOUNT.equity ? totalOpenRisk() / ACCOUNT.equity : 0);
    document.getElementById("pause-bot").textContent = state.paused ? "Resume" : "Pause";
    document.getElementById("pause-bot").setAttribute("aria-pressed", String(state.paused));
    document.body.classList.toggle("is-paused", state.paused);
    renderStatusBar();
    renderSymbolBar();
    renderCommandSummary();
    renderResearchPanel();
    document.querySelectorAll(".style-filter").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.style === state.selectedStyle);
      button.setAttribute("aria-pressed", String(button.dataset.style === state.selectedStyle));
    });
    renderPreferences();
    renderWatchlist();
    renderTicket();
    renderRisk();
    renderBlotter();
    drawChart();
  }

  function renderCommandSummary() {
    const banner = document.getElementById("system-banner");
    const fileMode = typeof location !== "undefined" && location.protocol === "file:";
    const prov = planProvenance(null);
    const messages = [
      fileMode ? "Offline file mode: start the local server and open http://127.0.0.1:8787 to save state and load real bars." : "",
      prov.isDemo ? "DEMO ONLY — simulated prices: no real bar cache was found, so every price, ranking, score, and order plan below is simulated/educational and NOT for real orders. Run run_research_agent.py to load real daily bars." : ""
    ].filter(Boolean);
    banner.textContent = messages.join(" ");
    banner.classList.toggle("is-hidden", !messages.length);

    const evidence = researchEvidence(state.researchAgent);
    document.getElementById("summary-primary-strategy").textContent = `Strategy: ${evidence.strategy} · rules frozen · paper ${evidence.paperClosed}/30`;
  }

  function renderResearchPanel() {
    const setup = selectedSetup() || bestReadySetup();
    const row = setup ? researchForSymbol(setup.symbol) : null;
    const candidate = setup ? researchAgentCandidate(setup.symbol, setup.style) : null;
    const content = researchPanelContent(setup, row, candidate);
    const summary = document.getElementById("research-summary");
    const button = document.getElementById("refresh-research");
    if (!summary || !button) return;
    button.disabled = state.researchInFlight;
    button.textContent = state.researchInFlight ? "Refreshing" : "Refresh";
    summary.title = content.summary;
    if (!setup) {
      summary.textContent = content.summary;
      return;
    }
    const action = String(content.action).toLowerCase();
    const badge = action === "clear" || action === "pass" ? "pass" : action === "reject" ? "reject" : "reduce";
    const age = Number.isFinite(researchAgeMinutes()) ? `updated ${Math.round(researchAgeMinutes())}m ago` : "not refreshed";
    const news = row?.news_status === "ok" ? `${row.news.length} headline${row.news.length === 1 ? "" : "s"}` : "news unavailable";
    summary.innerHTML = `<span class="mini-badge ${badge}">${esc(content.action)}</span> ${esc(content.label)} · ${esc(news)} · ${esc(age)}`;
  }

  function decisionActionText(setup, readiness, context = {}) {
    const prov = planProvenance(setup, context);
    if (!readiness.ok) {
      return prov.isDemo
        ? `Blocked: ${readiness.reason}. DEMO ONLY (simulated prices): NOT for real orders.`
        : `Blocked: ${readiness.reason}`;
    }
    if (prov.isDemo) {
      return state.mode === "PAPER"
        ? "DEMO ONLY (simulated prices): Approve Paper records a simulated order only; NOT for real orders."
        : "DEMO ONLY (simulated prices): educational view only; NOT for real orders.";
    }
    if (state.mode === "PAPER") return `Paper mode: Approve Paper records a simulated order. ${prov.badge} — not a live quote; no order approval.`;
    return `Alert only: ${prov.badge} — not a live quote; no order approval.`;
  }

  function executionModeLabel() {
    return state.mode === "PAPER" ? "paper" : "alerts only";
  }

  function parseUniverse(text) {
    return [...new Set(String(text || "")
      .toUpperCase()
      .split(/[\s,;]+/)
      .map((symbol) => symbol.replace(/[^A-Z0-9.\-]/g, ""))
      .filter(Boolean)
      .filter((symbol) => !BENCHMARKS.has(symbol)))];
  }

  function applyUniverse() {
    const next = parseUniverse(document.getElementById("universe-input").value);
    if (!next.length) {
      state.journal.unshift(journalLine("Universe unchanged: enter at least one stock symbol", "Universe"));
      renderBlotter();
      return;
    }
    state.universe = next;
    state.autoScoutSeen.clear();
    refreshLocalResearch();
    state.analysis = analyze(state.data, state.universe);
    selectBotPick();
    state.journal.unshift(journalLine(`Universe set to ${state.universe.join(", ")}`, "Universe"));
    saveState();
    render();
    refreshResearch(true).then(() => render()).catch(() => {});
  }

  function applyEventBlocklist() {
    state.eventBlocklist = document.getElementById("event-blocklist").value
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    refreshLocalResearch();
    state.analysis = analyze(state.data, state.universe);
    selectBotPick();
    state.journal.unshift(journalLine(`Event blocklist updated: ${state.eventBlocklist.length} item(s)`, "Risk"));
    saveState();
    render();
  }

  function toggleAutoScout() {
    state.autoScout = !state.autoScout;
    state.autoScoutSeen.clear();
    state.journal.unshift(journalLine(state.autoScout ? "Auto Scout enabled" : "Auto Scout disabled", "Scout"));
    if (state.autoScout) runAutoScout();
    render();
  }

  function markOpenOrdersToMarket() {
    const remaining = [];
    state.orders.forEach((order) => {
      const price = state.analysis.metrics.find((metric) => metric.symbol === order.symbol)?.price || order.entry;
      const ageDays = Math.max(0, Math.floor((Date.now() - Number(order.createdAt || order.createdAtMs || Date.now())) / 86400000));
      let exitReason = "";
      if (price <= order.stop) exitReason = "stop";
      else if (price >= order.target) exitReason = "target";
      else if (ageDays >= order.maxHold) exitReason = "time";
      if (!exitReason) return remaining.push(order);
      closeTrackedTrade(order, price, exitReason);
    });
    if (remaining.length !== state.orders.length) {
      state.orders = remaining;
      saveState();
    }
  }

  function tradeOutcomeMetrics(order, exitPrice) {
    const entry = Number(order.fillPrice || order.entry);
    const groups = groupBySymbol(state.data);
    const rows = groups.get(order.symbol) || [];
    const entryDate = order.entryDate || order.metric?.last?.date || "";
    const exitDate = latestDate(rows);
    const windowRows = entryDate ? rows.filter((row) => row.date >= entryDate && (!exitDate || row.date <= exitDate)) : [];
    const high = windowRows.length ? Math.max(...windowRows.map((row) => row.high || row.close || entry)) : Math.max(entry, exitPrice);
    const low = windowRows.length ? Math.min(...windowRows.map((row) => row.low || row.close || entry)) : Math.min(entry, exitPrice);
    const actualReturn = entry ? exitPrice / entry - 1 : 0;
    const expectedReturn = Number(order.netExpectedReturn ?? order.expectedReturn ?? 0);
    return {
      expectedReturn,
      actualReturn,
      predictionError: actualReturn - expectedReturn,
      maxFavorableReturn: entry ? high / entry - 1 : 0,
      maxAdverseReturn: entry ? low / entry - 1 : 0,
      expectedHit: expectedReturn >= 0 ? actualReturn >= expectedReturn * 0.5 : actualReturn > 0,
      entryDate,
      exitDate
    };
  }

  function closeTrackedTrade(order, exitPrice, exitReason) {
    const entryPrice = Number(order.fillPrice || order.entry);
    const grossPnl = (exitPrice - entryPrice) * order.shares * (order.side === "LONG" ? 1 : -1);
    const fees = (order.fees?.buyFee || estimateTradeFee(order.shares, entryPrice)) + estimateTradeFee(order.shares, exitPrice);
    const pnl = grossPnl - fees;
    const returnPct = entryPrice && order.shares ? pnl / (entryPrice * order.shares) : 0;
    const outcome = tradeOutcomeMetrics(order, exitPrice);
    state.closedTrades.unshift({
      id: `${order.id}-CLOSED`,
      symbol: order.symbol,
      style: order.style,
      entry: entryPrice,
      exit: exitPrice,
      shares: order.shares,
      source: order.source || "",
      grossPnl,
      fees,
      pnl,
      returnPct,
      outcome,
      features: order.features || tradeFeatures(order),
      probability: order.probability,
      marketRegime: order.marketRegime,
      sector: order.metric?.sector || order.sector || "Unknown",
      learningNodes: Array.isArray(order.learningNodes) ? order.learningNodes : setupLearningNodes(order),
      exitReason,
      closedAt: new Date().toLocaleString()
    });
    state.journal.unshift(journalLine(`Closed tracked ${order.symbol} ${order.label}: ${exitReason}, P/L ${formatMoney(pnl)}`, "Performance"));
  }

  function bestReadySetup() {
    return state.analysis.setups.find((setup) => setup.status !== "REJECT" && tradeReadiness(setup).ok)
      || state.analysis.setups.find((setup) => setup.status !== "REJECT")
      || null;
  }

  function selectBotPick() {
    const setup = bestReadySetup();
    if (!setup) return;
    state.selectedSymbol = setup.symbol;
    state.selectedSetupId = setup.id;
  }

  function killSwitchReasons() {
    const reasons = [];
    if (state.killSwitch) reasons.push("manual kill switch active");
    if (state.paused) reasons.push("bot paused");
    reasons.push(...dailyLimitReasons());
    const rejected = state.analysis.setups.filter((setup) => setup.status === "REJECT").length;
    if (state.analysis.setups.length && rejected / state.analysis.setups.length > ACCOUNT.maxRejectedSetupRatio) reasons.push("too many rejected setups");
    return reasons;
  }

  function calibrationBuckets() {
    const buckets = [
      { label: "50-60", min: 0.5, max: 0.6 },
      { label: "60-70", min: 0.6, max: 0.7 },
      { label: "70-80", min: 0.7, max: 0.8 },
      { label: "80+", min: 0.8, max: 1.01 }
    ];
    return buckets.map((bucket) => {
      const trades = state.closedTrades.filter((trade) => trade.probability >= bucket.min && trade.probability < bucket.max);
      const wins = trades.filter((trade) => trade.pnl > 0).length;
      return { ...bucket, count: trades.length, winRate: trades.length ? wins / trades.length : 0 };
    });
  }

  function returnsFor(rows, days = 60) {
    return dailyReturns(rows, days).filter(Number.isFinite);
  }

  function correlation(a, b) {
    const n = Math.min(a.length, b.length);
    if (n < 3) return 0;
    const x = a.slice(-n);
    const y = b.slice(-n);
    const mx = mean(x);
    const my = mean(y);
    const num = x.reduce((sum, value, index) => sum + (value - mx) * (y[index] - my), 0);
    const den = Math.sqrt(x.reduce((sum, value) => sum + (value - mx) ** 2, 0) * y.reduce((sum, value) => sum + (value - my) ** 2, 0));
    return den ? num / den : 0;
  }

  function replaySetups() {
    const groups = groupBySymbol(state.data);
    const rows = [];
    const styles = Object.keys(STYLE_CONFIG);
    for (const symbol of state.universe) {
      const data = groups.get(symbol);
      if (!data || data.length < 120) continue;
      for (let i = 80; i < data.length - 22; i += 5) {
        const windowRows = data.slice(0, i);
        const metric = metricForSymbol(symbol, windowRows, groups, state.analysis.regime);
        for (const style of styles) {
          const horizon = styleConfig(style, symbol).horizon;
          const future = data[i + horizon]?.adjustedClose && windowRows.at(-1)?.adjustedClose
            ? data[i + horizon].adjustedClose / windowRows.at(-1).adjustedClose - 1
            : 0;
          const expected = expectedForStyle(metric, style, state.analysis.regime);
          rows.push({
            symbol,
            style,
            date: windowRows.at(-1).date,
            expected,
            probability: clamp(metric.probability + expected * 1.8, 0.05, 0.95),
            actual: future,
            win: future > 0,
            regime: state.analysis.regime.regime,
            trend: metric.trend,
            vol20: metric.vol20,
            spreadBps: metric.spreadBps
          });
        }
      }
    }
    return rows;
  }

  function summarizeRows(rows) {
    const wins = rows.filter((row) => row.win);
    const losses = rows.filter((row) => !row.win);
    const avgWin = mean(wins.map((row) => row.actual));
    const avgLoss = Math.abs(mean(losses.map((row) => row.actual)));
    return {
      count: rows.length,
      winRate: rows.length ? wins.length / rows.length : 0,
      expectancy: mean(rows.map((row) => row.actual)),
      profitFactor: avgLoss ? (avgWin * wins.length) / (avgLoss * Math.max(losses.length, 1)) : wins.length ? 99 : 0
    };
  }

  function replaySummary() {
    const rows = replaySetups();
    return Object.keys(STYLE_CONFIG).map((style) => ({ style, ...summarizeRows(rows.filter((row) => row.style === style)) }));
  }

  function featureImportance() {
    const replay = replaySetups();
    const actual = replay.map((row) => row.actual);
    return [
      ["Probability", correlation(replay.map((row) => row.probability), actual)],
      ["Expected return", correlation(replay.map((row) => row.expected), actual)],
      ["Trend", correlation(replay.map((row) => row.trend), actual)],
      ["Volatility", correlation(replay.map((row) => row.vol20), actual)],
      ["Spread", correlation(replay.map((row) => row.spreadBps), actual)]
    ].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }

  function attributeTrade(trade) {
    if (trade.exitReason === "stop") return "Stop hit: entry timing, stop distance, or market reversal";
    if (trade.exitReason === "target") return "Target hit: setup followed expected path";
    if (trade.marketRegime === "BEARISH" || trade.marketRegime === "PANIC") return "Regime drag: market state was hostile";
    if (trade.probability < 0.58) return "Weak confidence: probability was low";
    if (trade.returnPct < 0) return "Unfavorable outcome: review sector, spread, and event risk";
    return "Positive outcome: keep tracking sample size";
  }

  function attributionRows() {
    return state.closedTrades.map((trade) => [trade.symbol, STYLE_LABELS[trade.style] || trade.style, formatMoney(trade.pnl), trade.exitReason, attributeTrade(trade)]);
  }

  function whatWorksRows() {
    return Object.keys(STYLE_CONFIG)
      .map((style) => ({ style, ...strategyStats(style) }))
      .filter((row) => row.trades || row.expectancy > 0)
      .sort((a, b) => b.expectancy - a.expectancy)
      .map((row) => [STYLE_LABELS[row.style], row.trades, formatPct(row.winRate, 0), formatPct(row.expectancy), formatNumber(row.profitFactor)]);
  }

  function whatFailsRows() {
    return Object.keys(STYLE_CONFIG)
      .map((style) => ({ style, ...strategyStats(style) }))
      .sort((a, b) => a.expectancy - b.expectancy)
      .map((row) => [STYLE_LABELS[row.style], row.trades, formatPct(row.winRate, 0), formatPct(row.expectancy), formatNumber(row.profitFactor), strategyValidationStatus(row.style)]);
  }

  function learningGraphRows(kind, direction = "best") {
    const graph = learningGraph();
    return graph[kind]
      .filter((row) => row.count >= 2)
      .sort((a, b) => direction === "best" ? b.expectancy - a.expectancy : a.expectancy - b.expectancy)
      .slice(0, 12)
      .map((row) => [row.id, row.count, formatPct(row.winRate, 0), formatPct(row.expectancy), formatMoney(row.pnl)]);
  }

  function slippageRows() {
    return state.closedTrades.map((trade) => {
      const expected = trade.entry;
      const actual = trade.fillPrice || trade.entry;
      return [trade.symbol, STYLE_LABELS[trade.style] || trade.style, formatMoney(expected), formatMoney(actual), formatPct(expected ? actual / expected - 1 : 0)];
    });
  }

  function predictionRows() {
    return state.closedTrades.slice(0, 40).map((trade) => {
      const outcome = trade.outcome || {};
      return [
        trade.symbol,
        STYLE_LABELS[trade.style] || trade.style,
        formatPct(trade.probability || 0, 0),
        formatPct(outcome.expectedReturn ?? trade.netExpectedReturn ?? trade.expectedReturn ?? 0),
        formatPct(outcome.actualReturn ?? trade.returnPct ?? 0),
        formatPct(outcome.predictionError || 0),
        formatPct(outcome.maxFavorableReturn || 0),
        formatPct(outcome.maxAdverseReturn || 0),
        outcome.expectedHit ? "yes" : "no"
      ];
    });
  }

  function researchRows() {
    return Object.entries(state.researchSnapshot?.symbols || {}).map(([symbol, row]) => [
      symbol,
      String(row.action || "reduce").toUpperCase(),
      formatMoney(row.technical?.price),
      formatMoney(row.technical?.sma50),
      formatMoney(row.technical?.sma200),
      formatNumber(row.technical?.rsi14, 1),
      formatPct(row.technical?.relative_20d),
      row.news_status === "ok" ? (row.news || []).map((item) => item.title).slice(0, 2).join(" | ") : "news unavailable",
      (row.reasons || []).join("; ")
    ]);
  }

  function exposureRows() {
    const groups = groupBySymbol(state.data);
    const selected = state.analysis.metrics.slice(0, 12);
    return selected.map((metric) => {
      const corr = selected
        .filter((other) => other.symbol !== metric.symbol)
        .map((other) => correlation(returnsFor(groups.get(metric.symbol) || [], 60), returnsFor(groups.get(other.symbol) || [], 60)));
      return [metric.symbol, metric.sector, formatPct(metric.vol20), formatNumber(mean(corr), 2), formatPct(metric.drawdown)];
    });
  }

  function modelRegistryRows() {
    const replay = replaySummary();
    const best = replay.slice().sort((a, b) => b.expectancy - a.expectancy)[0];
    return [
      ["Model version", MODEL_VERSION],
      ["Feature set", "price-volume-regime-v2"],
      ["Model pack", modelPackLabel(selectedSetup())],
      ["Market context", state.researchSnapshot ? `${RESEARCH_VERSION} / ${Math.round(researchAgeMinutes())}m old` : "not refreshed"],
      ["OpenAI API", state.openAiEnabled ? state.openAiModel : "off"],
      ["Universe", state.universe.join(", ")],
      ["Replay samples", replay.reduce((sum, row) => sum + row.count, 0)],
      ["Best replay style", best ? STYLE_LABELS[best.style] : "-"]
    ];
  }

  function sectorRows() {
    const setupsBySymbol = new Map();
    state.analysis.setups.forEach((setup) => setupsBySymbol.set(setup.symbol, [...(setupsBySymbol.get(setup.symbol) || []), setup]));
    const sectors = new Map();
    state.analysis.metrics.forEach((metric) => {
      const row = sectors.get(metric.sector) || { sector: metric.sector, metrics: [], ready: 0 };
      row.metrics.push(metric);
      if ((setupsBySymbol.get(metric.symbol) || []).some((setup) => setup.status !== "REJECT")) row.ready += 1;
      sectors.set(metric.sector, row);
    });
    return [...sectors.values()].map((row) => {
      const best = row.metrics.slice().sort((a, b) => b.score - a.score)[0];
      return [
        row.sector,
        row.metrics.map((metric) => metric.symbol).join(", "),
        row.ready,
        best ? best.symbol : "-",
        formatNumber(mean(row.metrics.map((metric) => metric.score)), 0),
        formatPct(mean(row.metrics.map((metric) => metric.expected20))),
        formatPct(mean(row.metrics.map((metric) => metric.vol20))),
        formatPct(mean(row.metrics.map((metric) => metric.drawdown)))
      ];
    }).sort((a, b) => Number(b[4]) - Number(a[4]));
  }

  async function runAutoScout() {
    const killReasons = killSwitchReasons();
    if (!state.autoScout || killReasons.length) {
      if (state.autoScout && killReasons.length) state.journal.unshift(journalLine(`Auto Scout blocked: ${killReasons[0]}`, "Kill"));
      return;
    }
    const setup = bestReadySetup();
    if (!setup) return;
    if (state.autoScoutSeen.has(setup.id)) return;
    state.autoScoutSeen.add(setup.id);
    if (state.mode === "PAPER") {
      submitPaperOrderFor(setup, "Auto Scout");
    } else {
      state.journal.unshift(journalLine(`Best setup: ${setup.symbol} ${setup.label}, ${setup.status}, score ${formatNumber(setup.setupScore, 0)}`, "Scout"));
    }
  }

  function moveSelection(step, { focusSelectedRow = false } = {}) {
    const symbols = [...document.querySelectorAll("#watchlist-body tr[data-symbol]")].map((row) => row.dataset.symbol);
    const next = nextVisibleSymbol(symbols, state.selectedSymbol, step);
    if (!next) return false;
    selectSymbol(next);
    const selectedRow = [...document.querySelectorAll("#watchlist-body tr[data-symbol]")].find((row) => row.dataset.symbol === next);
    selectedRow?.scrollIntoView?.({ block: "nearest" });
    if (focusSelectedRow) selectedRow?.focus?.();
    return true;
  }

  function symbolQuery() {
    return (document.getElementById("symbol-search")?.value || "").trim().toUpperCase();
  }

  function announceWatchlist(message) {
    const live = document.getElementById("watchlist-live");
    if (live) live.textContent = message;
  }

  function clearSymbolSearch({ focusSearch = false } = {}) {
    const input = document.getElementById("symbol-search");
    if (input) {
      input.value = "";
      if (focusSearch) input.focus();
    }
    state.searchNavigated = false;
    renderWatchlist();
    announceWatchlist("Cleared symbol search.");
  }

  function setWatchlistView(view, { announce = true } = {}) {
    const next = view === "PINNED" ? "PINNED" : "ALL";
    state.watchlistView = next;
    state.searchNavigated = false;
    renderWatchlist();
    if (announce) {
      const count = document.querySelectorAll("#watchlist-body tr[data-symbol]").length;
      announceWatchlist(`Showing ${next === "PINNED" ? "Pinned" : "All"} watchlist, ${count} symbol${count === 1 ? "" : "s"}.`);
    }
  }

  function handleTogglePin(symbol, { restoreFocus = false, rowIndex = -1 } = {}) {
    const result = togglePinnedSymbol(state.pinnedSymbols, symbol);
    state.pinnedSymbols = result.pins;
    savePinnedSymbols(state.pinnedSymbols);
    renderWatchlist();
    const availablePinned = state.analysis?.metrics?.filter((m) => state.pinnedSymbols.has(m.symbol)).length || 0;
    announceWatchlist(`${result.pinned ? "Pinned" : "Unpinned"} ${symbol}. ${availablePinned} pinned.`);
    if (restoreFocus) {
      const buttons = [...document.querySelectorAll("#watchlist-body button.pin-toggle")];
      const sameButton = buttons.find((btn) => btn.dataset.pinSymbol === symbol);
      if (sameButton) {
        sameButton.focus();
      } else if (buttons.length) {
        buttons[Math.min(Math.max(rowIndex, 0), buttons.length - 1)].focus();
      } else {
        document.querySelector("#watchlist-body [data-watchlist-cta]")?.focus();
      }
    }
  }

  function watchlistSetup(symbol) {
    const setups = state.analysis?.setups || [];
    const pool = setups.filter((setup) => setup.symbol === symbol && (state.selectedStyle === "ALL" || setup.style === state.selectedStyle));
    return pool.find((setup) => setup.status !== "REJECT") || pool[0] || null;
  }

  function renderWatchlistEmptyState(viewState, colSpan) {
    if (viewState.totalCount === 0) {
      return `<tr class="empty-row"><td colspan="${colSpan}">Universe is empty: edit it below and Apply.</td></tr>`;
    }
    if (viewState.sector) {
      const pinned = viewState.view === "PINNED";
      return `<tr class="empty-row"><td colspan="${colSpan}">
        <div class="watchlist-empty watchlist-empty-compact">
          <p class="watchlist-empty-title">No ${pinned ? "pinned " : ""}symbols match in ${esc(viewState.sector)}</p>
          <div class="watchlist-empty-actions">
            ${pinned && viewState.allMatchCount ? `<button type="button" class="watchlist-cta" data-watchlist-cta="show-all">Show in All (${viewState.allMatchCount})</button>` : ""}
            <button type="button" class="ghost-button watchlist-cta-secondary" data-watchlist-cta="clear-sector">All sectors</button>
            ${viewState.query ? '<button type="button" class="ghost-button watchlist-cta-secondary" data-watchlist-cta="clear-search">Clear search</button>' : ""}
          </div>
        </div>
      </td></tr>`;
    }
    if (viewState.view === "PINNED" && !viewState.query) {
      const title = viewState.missingPinnedCount > 0
        ? "No pinned symbols in this universe"
        : "No pinned symbols yet";
      const hint = viewState.missingPinnedCount > 0
        ? `${viewState.missingPinnedCount} saved pin${viewState.missingPinnedCount === 1 ? "" : "s"} ${viewState.missingPinnedCount === 1 ? "is" : "are"} outside the current universe. Star symbols in All to pin them here.`
        : "Click the star next to any symbol in All to keep a focused shortlist here.";
      return `
      <tr class="empty-row">
        <td colspan="${colSpan}">
          <div class="watchlist-empty">
            <span class="watchlist-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.65 5.37 5.93.86-4.29 4.18 1.01 5.91L12 17.03l-5.3 2.79 1.01-5.91-4.29-4.18 5.93-.86L12 3.5z"/></svg></span>
            <p class="watchlist-empty-title">${esc(title)}</p>
            <p class="watchlist-empty-copy">${esc(hint)}</p>
            <div class="watchlist-empty-actions">
              <button type="button" class="watchlist-cta" data-watchlist-cta="show-all">Show all symbols (${viewState.totalCount})</button>
            </div>
          </div>
        </td>
      </tr>`;
    }
    if (viewState.view === "PINNED" && viewState.query) {
      const hint = viewState.allMatchCount > 0
        ? `${viewState.allMatchCount} match${viewState.allMatchCount === 1 ? "" : "es"} available in All.`
        : "No ticker matches this filter in Pinned or All.";
      const showAllLabel = viewState.allMatchCount > 0
        ? `Show in All (${viewState.allMatchCount})`
        : "Show all symbols";
      return `
      <tr class="empty-row">
        <td colspan="${colSpan}">
          <div class="watchlist-empty">
            <p class="watchlist-empty-title">No pinned symbols match \u201c${esc(viewState.query)}\u201d</p>
            <p class="watchlist-empty-copy">${esc(hint)}</p>
            <div class="watchlist-empty-actions">
              <button type="button" class="watchlist-cta" data-watchlist-cta="show-all">${esc(showAllLabel)}</button>
              <button type="button" class="ghost-button watchlist-cta-secondary" data-watchlist-cta="clear-search">Clear search</button>
            </div>
          </div>
        </td>
      </tr>`;
    }
    return `
      <tr class="empty-row">
        <td colspan="${colSpan}">
          <div class="watchlist-empty watchlist-empty-compact">
            <p class="watchlist-empty-title">No symbol matches \u201c${esc(viewState.query)}\u201d</p>
            <div class="watchlist-empty-actions">
              <button type="button" class="ghost-button watchlist-cta-secondary" data-watchlist-cta="clear-search">Clear search</button>
            </div>
          </div>
        </td>
      </tr>`;
  }

  function renderWatchlist() {
    const body = document.getElementById("watchlist-body");
    if (!body || !state.analysis) return;
    const query = symbolQuery();
    const { key, dir } = state.rankSort;
    const columns = WATCH_COLUMNS.filter((c) => state.ui.columns.includes(c.key));
    const sectorFilter = document.getElementById("watchlist-sector");
    const viewState = getWatchlistRows(state.analysis.metrics, {
      sector: sectorFilter.value,
      view: state.watchlistView,
      pinnedSymbols: state.pinnedSymbols,
      query,
      sort: state.rankSort,
      rank: state.ui.rank,
      setupForSymbol: watchlistSetup
    });

    const { sectors, sector } = viewState;
    if (sectorFilter.options.length !== sectors.length + 1 || sectors.some((name, i) => sectorFilter.options[i + 1].value !== name)) {
      sectorFilter.replaceChildren(new Option("All sectors", ""), ...sectors.map((name) => new Option(name, name)));
      sectorFilter.value = sector;
    }
    const allCountEl = document.getElementById("watchlist-count-all");
    const pinnedCountEl = document.getElementById("watchlist-count-pinned");
    if (allCountEl) allCountEl.textContent = String(viewState.allMatchCount);
    if (pinnedCountEl) pinnedCountEl.textContent = String(viewState.pinnedMatchCount);
    document.querySelectorAll("[data-watchlist-view]").forEach((btn) => {
      const active = btn.dataset.watchlistView === viewState.view;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      if (btn.dataset.watchlistView === "PINNED") {
        btn.classList.toggle("has-pins", viewState.pinnedCount > 0);
      }
    });

    const metaEl = document.getElementById("watchlist-view-meta");
    if (metaEl) {
      if (viewState.query) {
        const scopeTotal = viewState.view === "PINNED" ? viewState.pinnedCount : viewState.totalCount;
        metaEl.innerHTML = `<span class="meta-text">${viewState.rows.length}/${scopeTotal} shown</span><button type="button" class="meta-clear" data-clear-search="true" aria-label="Clear symbol search" title="Clear symbol search">Clear</button>`;
      } else if ((sector || viewState.view === "PINNED") && state.selectedSymbol && !viewState.rows.some((m) => m.symbol === state.selectedSymbol)) {
        metaEl.innerHTML = `<span class="meta-text" title="Selected symbol stays open in chart and order ticket">Active: <b>${esc(state.selectedSymbol)}</b></span>`;
      } else {
        metaEl.innerHTML = "";
      }
    }

    const headerCell = (k, label, title, num) => `<th scope="col"${num ? ' class="num"' : ""}${k === key ? ` aria-sort="${dir === "asc" ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${k}" title="${esc(title)}">${label}</button></th>`;
    document.getElementById("watchlist-head").innerHTML = `<tr>${headerCell("symbol", "Symbol", "Ticker symbol", false)}${columns.map((c) => headerCell(c.key, c.label, c.title, c.num)).join("")}</tr>`;
    const tone = (value) => value > 0 ? "positive" : value < 0 ? "negative" : "";
    const cell = (c, metric) => {
      if (c.key === "setup") {
        const setup = watchlistSetup(metric.symbol);
        return `<td>${setup ? `<span class="mini-badge ${setup.status.toLowerCase()}" title="${esc(setup.label)}">${setup.status}</span> <span class="setup-style">${esc(STYLE_SHORT[setup.style] || setup.style)}</span>` : "\u2014"}</td>`;
      }
      const raw = c.value(metric, viewState.ranks);
      const value = c.num ? watchNumber(raw) : raw;
      if (c.num && value === null) return '<td class="num">\u2014</td>';
      return `<td class="${c.num ? "num" : ""} ${c.tone ? tone(value) : ""}">${c.cell(value)}</td>`;
    };
    body.innerHTML = viewState.rows.length ? viewState.rows.map((metric) => {
      const pinned = viewState.pinnedSet.has(metric.symbol);
      const selected = metric.symbol === state.selectedSymbol;
      const pinLabel = pinned ? `Unpin ${metric.symbol}` : `Pin ${metric.symbol}`;
      return `
      <tr class="${selected ? "is-selected" : ""}${pinned ? " is-pinned-row" : ""}" data-symbol="${esc(metric.symbol)}" tabindex="0" aria-selected="${selected}">
        <td class="symbol-cell"><div class="symbol-cell-inner"><button type="button" class="pin-toggle${pinned ? " is-pinned" : ""}" data-pin-symbol="${esc(metric.symbol)}" aria-pressed="${pinned}" aria-label="${esc(pinLabel)}" title="${esc(pinLabel)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.65 5.37 5.93.86-4.29 4.18 1.01 5.91L12 17.03l-5.3 2.79 1.01-5.91-4.29-4.18 5.93-.86L12 3.5z"/></svg></button><strong>${esc(metric.symbol)}</strong></div></td>
        ${columns.map((c) => cell(c, metric)).join("")}
      </tr>`;
    }).join("") : renderWatchlistEmptyState(viewState, columns.length + 1);
  }

  function renderPreferences() {
    const ui = state.ui;
    document.documentElement.dataset.textSize = ui.textSize;
    document.documentElement.dataset.density = ui.density;
    document.documentElement.dataset.layout = ui.layout;
    document.getElementById("workspace").dataset.max = ui.maximized;
    document.querySelectorAll("[data-win-max]").forEach((b) => {
      const on = b.dataset.winMax === ui.maximized;
      const name = b.getAttribute("aria-label").replace(/^(Maximize|Restore) /, "");
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", `${on ? "Restore" : "Maximize"} ${name}`);
      b.title = `${on ? "Restore" : "Maximize"} ${name}`;
    });
    const layout = LAYOUTS.find((l) => l.key === ui.layout);
    document.getElementById("layout-name").textContent = layout.label;
    document.getElementById("layout-list").innerHTML = LAYOUTS.map((l) => `
      <button type="button" class="layout-option ${l.key === ui.layout ? "is-active" : ""}" data-layout="${l.key}" aria-pressed="${l.key === ui.layout}">
        <b>${l.label}</b><span>${l.note}</span>
      </button>`).join("");
    document.querySelectorAll("[data-text-size]").forEach((b) => b.classList.toggle("is-active", b.dataset.textSize === ui.textSize));
    document.querySelectorAll("[data-density]").forEach((b) => b.classList.toggle("is-active", b.dataset.density === ui.density));
    document.getElementById("columns-list").innerHTML = WATCH_COLUMNS.map((c) => `
      <label title="${esc(c.title)}"><input type="checkbox" data-column="${c.key}" ${ui.columns.includes(c.key) ? "checked" : ""}> ${c.label}</label>`).join("");
    document.getElementById("indicators-list").innerHTML = CHART_LAYERS.map(([key, label]) => `
      <label><input type="checkbox" data-layer="${key}" ${ui.indicators[key] ? "checked" : ""}> ${label}</label>`).join("");
    const bang = ["Off", "!", "!!", "!!!"];
    const bangTitle = ["Not used", "Somewhat important", "Important", "Very important"];
    document.getElementById("rank-factors").innerHTML = RANK_FACTORS.map((f) => {
      const item = ui.rank[f.key];
      return `
      <div class="rank-row ${item.weight ? "" : "is-off"}">
        <span>${f.label}</span>
        <button type="button" class="dir-button" data-rank-dir="${f.key}" aria-label="${f.label}: ${item.dir === 1 ? "higher" : "lower"} is better, click to flip">${item.dir === 1 ? "\u2191 Higher" : "\u2193 Lower"}</button>
        <div class="segmented bang" role="group" aria-label="${f.label} importance">
          ${bang.map((label, w) => `<button type="button" data-rank-weight="${f.key}:${w}" title="${bangTitle[w]}" class="${item.weight === w ? "is-active" : ""}" aria-pressed="${item.weight === w}">${label}</button>`).join("")}
        </div>
      </div>`;
    }).join("");
    document.querySelectorAll(".chart-legend [data-legend]").forEach((el) => el.classList.toggle("is-hidden", !ui.indicators[el.dataset.legend]));
  }

  function changeUi(update, { chart = false } = {}) {
    update(state.ui);
    renderPreferences();
    renderWatchlist();
    if (chart) drawChart();
    saveState();
  }

  function renderTicket() {
    const setup = selectedSetup();
    if (!setup) {
      document.getElementById("ticket-status").textContent = "NO SETUP";
      document.getElementById("ticket-status").className = "status-badge reject";
      document.getElementById("ticket-body").innerHTML = `<div class="empty">No setup available. Add symbols to the universe or import a CSV of daily bars.</div>`;
      document.getElementById("paper-order").disabled = true;
      document.getElementById("paper-order").textContent = "Approve Paper";
      document.getElementById("copy-plan").disabled = true;
      document.getElementById("export-plan").disabled = true;
      document.getElementById("ticket-symbol").textContent = "";
      document.getElementById("ticket-action-note").textContent = "Execution blocked: no setup.";
      return;
    }
    const readiness = tradeReadiness(setup);
    const prov = planProvenance(setup);
    const status = document.getElementById("ticket-status");
    status.textContent = prov.isDemo ? `DEMO ONLY · ${readiness.status}` : readiness.status;
    status.className = `status-badge ${prov.isDemo ? `${readiness.ok ? "reduce" : "reject"} is-demo` : readiness.statusClass}`;
    document.getElementById("ticket-symbol").textContent = `/ ${setup.symbol}`;
    const metric = setup.metric || state.analysis.metrics.find((item) => item.symbol === setup.symbol);
    const action = setup.side === "LONG" ? "BUY" : "SELL";
    const tif = setup.style === "DAY_TRADE" ? "DAY" : "GTC";
    const verdictClass = !readiness.ok ? "reject" : prov.isDemo ? "reduce" : readiness.statusClass;
    const verdictText = readiness.ok
      ? prov.isDemo
        ? `DEMO ONLY (${setup.status}) · simulated/educational · NOT for real orders`
        : `${setup.status} · ${readiness.reason} · ${prov.badge.toLowerCase()} · not a live quote · manual review only`
      : `${setup.status === "REJECT" ? "REJECT" : "BLOCKED"} · ${readiness.reason}`;
    const sideClass = action === "BUY" ? "buy" : "sell";
    const noticeClass = prov.isDemo ? "is-demo" : prov.kind === "stale" || prov.kind === "unavailable" || prov.kind === "unknown" ? "is-warn" : "";
    document.getElementById("ticket-body").innerHTML = `
      <div class="provenance-notice ${noticeClass}" role="note">
        <strong>${esc(prov.badge)}</strong> — ${esc(prov.ticketNotice)}
      </div>
      <div class="ticket-quote">
        <div><b>${setup.symbol}</b><small>${esc(setup.label)} \u00b7 ${esc(setup.marketRegime)}</small></div>
        <div class="ticket-last"><b>${formatPrice(metric?.price)}</b><small class="${prov.isDemo ? "is-demo" : ""}">${esc(prov.isDemo ? "DEMO ONLY · simulated close" : `${prov.badge.toLowerCase()} · ${prov.dateText}`)}</small></div>
      </div>
      <div class="side-toggle" role="group" aria-label="Side (set by the plan)">
        <span class="buy ${action === "BUY" ? "is-on" : ""}">BUY</span><span class="sell ${action === "SELL" ? "is-on" : ""}">SELL</span>
      </div>
      <div class="order-grid" aria-label="Planned order (read-only)">
        <div class="order-field"><span>Quantity</span><output>${setup.shares}</output></div>
        <div class="order-field"><span>Order Type</span><output>LMT</output></div>
        <div class="order-field"><span>Lmt Price</span><output>${formatPrice(setup.entry)}</output></div>
        <div class="order-field"><span>Time in Force</span><output>${tif}</output></div>
        <div class="order-subhead">Attached orders</div>
        <div class="order-field"><span>Profit Taker</span><output class="positive">${formatPrice(setup.target)}</output></div>
        <div class="order-field"><span>Stop Loss</span><output class="negative">${formatPrice(setup.stop)}</output></div>
      </div>
      <div class="ticket-grid ticket-cost">
        ${kv("Est. value", formatPrice(setup.positionValue))}
        ${kv("Est. commission", formatPrice(setup.fees.buyFee))}
        ${kv("Max loss at stop", `${formatPrice(setup.riskDollars)} (${formatPct(setup.accountRiskPct)})`)}
        ${kv("Reward / risk", `${formatNumber(setup.rewardToRisk, 1)} : 1`)}
      </div>
      <div class="ticket-verdict ${verdictClass}" role="status">${esc(verdictText)}</div>
      ${readiness.reasons.length > 1 ? `<div class="reason-list">${readiness.reasons.slice(1).map((reason) => `<span>${esc(reason)}</span>`).join("")}</div>` : ""}
      <details class="ticket-details">
        <summary>Economics</summary>
        <div class="ticket-grid compact">
          ${kv("Round-trip fees", `${formatPrice(setup.fees.roundTrip)} (${formatPct(setup.fees.dragPct)})`)}
          ${kv("Gross edge", formatPct(setup.expectedReturn))}
          ${kv("Net edge", formatPct(setup.netExpectedReturn))}
          ${kv("Probability", formatPct(setup.probability))}
          ${kv("Confidence", formatPct(setup.confidence))}
        </div>
      </details>
      <details class="ticket-details">
        <summary>Gate results</summary>
        <div class="gate-list">
          ${Object.entries(setup.gates).map(([name, value]) => `
            <div class="gate-row">
              <span>${labelize(name)}</span>
              <span class="mini-badge ${value}">${value.toUpperCase()}</span>
            </div>
          `).join("")}
        </div>
      </details>
      <details class="ticket-details">
        <summary>Order plan</summary>
        <pre class="plan-block">${esc(orderPlanText(setup))}</pre>
      </details>
    `;
    const paperButton = document.getElementById("paper-order");
    paperButton.textContent = `Paper ${action} ${setup.shares} ${setup.symbol} LMT ${formatPrice(setup.entry)}`;
    paperButton.classList.toggle("is-sell", sideClass === "sell");
    const canSubmit = readiness.ok && !state.paused;
    document.getElementById("paper-order").disabled = !canSubmit || state.mode === "ALERT_ONLY";
    document.getElementById("copy-plan").disabled = !setup;
    document.getElementById("export-plan").disabled = !setup;
    document.getElementById("ticket-action-note").textContent = decisionActionText(setup, readiness);
  }

  function tradeReadiness(setup) {
    if (!setup) return { ok: false, status: "NO SETUP", statusClass: "reject", reason: "no analyzed setup", reasons: ["no analyzed setup"] };
    const reasons = [];
    if (setup.style === "DAY_TRADE" && !dayTradingAllowed()) reasons.push(`day trading blocked: account not eligible or below ${formatMoney(ACCOUNT.dayTradingMinimum)}`);
    if (setup.status === "REJECT" && setup.rejectionReason !== "dayTrading") reasons.push(`setup gate rejected: ${setup.rejectionReason || "risk gate"}`);
    if (setup.shares < 1) reasons.push("position size is zero");
    if (setup.positionValue > ACCOUNT.buyingPower) reasons.push("not enough buying power");
    reasons.push(...dailyLimitReasons());
    if (state.paused) reasons.push("bot paused");
    if (state.positions.some((position) => position.symbol === setup.symbol && Math.abs(position.quantity) > 0)) reasons.push("existing position in symbol");
    if (state.openOrders.some((order) => order.symbol === setup.symbol)) reasons.push("existing open order in symbol");
    if (setup.metric.spreadBps > ACCOUNT.maxSpreadBps) reasons.push("spread too wide");
    if (setup.metric.slippageBps > ACCOUNT.maxSlippageBps) reasons.push("slippage too high");
    if (setup.style !== "DAY_TRADE" && setup.marketRegime === "PANIC") reasons.push("market regime panic");

    if (reasons.length) {
      return { ok: false, status: "NOT READY", statusClass: "reject", reason: reasons[0], reasons };
    }
    if (setup.status === "REDUCE") {
      return { ok: true, status: "READY REDUCED", statusClass: "reduce", reason: "passes with reduced sizing", reasons: [] };
    }
    return { ok: true, status: "READY", statusClass: "pass", reason: "all checks pass", reasons: [] };
  }

  function orderPlanText(setup, context = {}) {
    const prov = planProvenance(setup, context);
    const action = setup.side === "LONG" ? "BUY" : "SELL";
    const exitAction = action === "BUY" ? "SELL" : "BUY";
    const tif = setup.style === "DAY_TRADE" ? "DAY" : "GTC";
    return [
      prov.planTitle,
      `Data source: ${prov.sourceLabel}`,
      `Parent: ${action} ${setup.shares} ${setup.symbol} STK SMART USD LMT ${formatNumber(setup.entry)}`,
      `Profit taker: ${exitAction} ${setup.shares} ${setup.symbol} LMT ${formatNumber(setup.target)}`,
      `Stop loss: ${exitAction} ${setup.shares} ${setup.symbol} STP ${formatNumber(setup.stop)}`,
      `TIF: ${tif}`,
      `Hold max: ${setup.maxHold} trading day(s)`,
      `Risk: ${formatMoney(setup.riskDollars)} / ${formatPct(setup.accountRiskPct)}`,
      `Estimated buy fee: ${formatMoney(setup.fees.buyFee)}`,
      `Estimated sell fee: ${formatMoney(setup.fees.sellFee)}`,
      `Estimated round-trip fees: ${formatMoney(setup.fees.roundTrip)} / ${formatPct(setup.fees.dragPct)} drag`,
      `Expected after fees: ${formatPct(setup.netExpectedReturn)}`,
      prov.disclaimer
    ].join("\n");
  }

  function orderPlanRows(setup, context = {}) {
    const prov = planProvenance(setup, context);
    const action = setup.side === "LONG" ? "BUY" : "SELL";
    const exitAction = action === "BUY" ? "SELL" : "BUY";
    const tif = setup.style === "DAY_TRADE" ? "DAY" : "GTC";
    return [
      ["role", "action", "symbol", "secType", "exchange", "currency", "orderType", "quantity", "limitPrice", "stopPrice", "estimatedFee", "timeInForce", "transmit", "notes"],
      ["parent_entry", action, setup.symbol, "STK", "SMART", "USD", "LMT", setup.shares, formatNumber(setup.entry), "", formatNumber(setup.fees.buyFee), tif, "false", `Parent entry — ${prov.csvNote}`],
      ["profit_target", exitAction, setup.symbol, "STK", "SMART", "USD", "LMT", setup.shares, formatNumber(setup.target), "", formatNumber(setup.fees.sellFee), tif, "false", `Attached profit target — ${prov.csvNote}`],
      ["stop_loss", exitAction, setup.symbol, "STK", "SMART", "USD", "STP", setup.shares, "", formatNumber(setup.stop), formatNumber(setup.fees.sellFee), tif, "false", `Attached stop loss — ${prov.csvNote}`]
    ];
  }

  function csvEscape(value) {
    const text = String(value ?? "");
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function copyOrderPlan() {
    const setup = selectedSetup();
    const text = orderPlanText(setup);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text)
        .then(() => {
          state.journal.unshift(journalLine(`Copied order plan for ${setup.symbol}`, "Plan"));
          renderBlotter();
        })
        .catch(() => {
          state.journal.unshift(journalLine("Clipboard copy failed; use the visible ticket plan", "Plan"));
          renderBlotter();
        });
    } else {
      state.journal.unshift(journalLine("Clipboard unavailable; use the visible ticket plan", "Plan"));
      renderBlotter();
    }
  }

  function exportOrderPlan() {
    const setup = selectedSetup();
    const prov = planProvenance(setup);
    const csv = orderPlanRows(setup).map((row) => row.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `trade_plan_${prov.isDemo ? "DEMO_" : ""}${setup.symbol}_${setup.style}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    state.journal.unshift(journalLine(`Exported ${prov.badge} order plan CSV for ${setup.symbol}`, "Plan"));
    renderBlotter();
  }

  function kv(label, value) {
    return `<div class="kv"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }

  function labelize(value) {
    return value.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
  }

  function renderRisk() {
    const approved = state.analysis.setups.filter((setup) => setup.status !== "REJECT");
    const openRisk = totalOpenRisk();
    document.getElementById("risk-panel").innerHTML = [
      kv("Approved setups", approved.length),
      kv("Open paper orders", state.orders.length),
      kv("Open stop risk", formatPct(ACCOUNT.equity ? openRisk / ACCOUNT.equity : 0)),
      kv("Max loss/day", formatMoney(dailyLossLimitDollars())),
      kv("Max position", formatPct(ACCOUNT.maxPositionWeight)),
      kv("Max spread", `${ACCOUNT.maxSpreadBps} bps`),
      kv("Day trading", dayTradingAllowed() ? "Eligible" : "Blocked"),
      kv("Fees", ACCOUNT.commissionPlan === "ZERO" ? "Commission-free" : `$${formatNumber(ACCOUNT.commissionPerShare, 3)}/sh, ${formatMoney(ACCOUNT.minCommission)} min`)
    ].join("");
  }

  function totalOpenRisk() {
    return state.orders.reduce((sum, order) => sum + order.riskDollars, 0);
  }

  const EVIDENCE_GUIDE_ITEMS = [
    {
      term: "Walk-forward (development folds)",
      body: "Rules are tested across earlier time periods using only data available at each point, then replayed with the same entry, stop, target, max-hold, cost, and slot limits on a shared calendar for the 20-stock universe plus SPY. It checks whether results held up across more than one past stretch."
    },
    {
      term: "Holdout (protected final window)",
      body: "A separate block of dates kept untouched while rules are checked, like a sealed final exam. Routine monitoring keeps the frozen SWING_20D / low_vol_trend lane out of another final-holdout test; a new holdout needs genuinely new data and predeclared authorization."
    },
    {
      term: "Sample-size & paper validation",
      body: "A handful of wins is not proof. One exact fingerprinted plan needs at least 30 closed paper trades across 5+ symbols and 90+ calendar days, with 60%+ positive symbols, positive cost-adjusted expectancy, profit factor 1.20+, and max drawdown within 15%. Changing a rule starts a new lane."
    },
    {
      term: "Simulated vs. actual evidence",
      body: "DEMO ONLY uses synthetic prices when no real bar cache exists. Backtests and Replay simulate past daily bars (subject to survivorship bias from today's 20 stocks). Shadow tracks real data for diagnostics only. Qualifying paper evidence counts only closed real-data trades with exact news_action: pass. Stock Lab has no broker connection and places no real orders."
    }
  ];
  const EVIDENCE_GUIDE_DISCLAIMER = "Historical simulations, backtests, and paper results do not guarantee future outcomes. No trading approval, investment recommendation, or broker execution is implied — even a PASS is a paper-trading candidate for manual review only.";

  function evidenceGuideHtml() {
    const items = EVIDENCE_GUIDE_ITEMS.map((item) => `
      <div class="evidence-guide-item">
        <dt>${esc(item.term)}</dt>
        <dd>${esc(item.body)}</dd>
      </div>`).join("");
    return `
      <details class="ticket-details evidence-guide" aria-label="Educational evidence guide">
        <summary>
          <span>Evidence guide: how to read these results</span>
          <span class="evidence-guide-tag">Optional</span>
        </summary>
        <div class="evidence-guide-body">
          <dl class="evidence-guide-grid">${items}</dl>
          <p class="provenance-notice is-warn evidence-guide-note" role="note">${esc(EVIDENCE_GUIDE_DISCLAIMER)}</p>
        </div>
      </details>`;
  }

  function renderBlotter() {
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.tab === state.activeTab));
    document.querySelectorAll(".tab-group").forEach((group) => {
      const open = Boolean(group.querySelector(`.tab[data-tab="${state.activeTab}"]`));
      group.classList.toggle("is-open", open);
      group.querySelector(".tab-group-label")?.setAttribute("aria-expanded", String(open));
    });
    const collapsed = Boolean(state.dockCollapsed) && document.body.dataset.view !== "hub";
    document.getElementById("analysis-hub").classList.toggle("is-collapsed", collapsed);
    const dockToggle = document.getElementById("dock-toggle");
    dockToggle.textContent = collapsed ? "Expand" : "Collapse";
    dockToggle.setAttribute("aria-expanded", String(!collapsed));
    const target = document.getElementById("blotter-content");
    if (state.activeTab === "orders") {
      target.innerHTML = state.orders.length ? table(["Time", "Symbol", "Style", "Shares", "Entry", "Fees", "Stop", "Status"], state.orders.map((order) => [
        order.time, order.symbol, order.label, order.shares, formatMoney(order.entry), formatMoney(order.fees?.roundTrip || 0), formatMoney(order.stop), order.status
      ])) : `<div class="empty">No open orders.</div>`;
    } else if (state.activeTab === "leaderboard") {
      const rows = state.analysis.setups.slice(0, 20).map((setup) => [
        setup.symbol,
        setup.label,
        setup.status,
        formatNumber(setup.setupScore, 0),
        formatPct(setup.probability, 0),
        formatPct(setup.expectedReturn),
        formatMoney(setup.fees.roundTrip),
        formatPct(setup.netExpectedReturn),
        tradeReadiness(setup).reason
      ]);
      target.innerHTML = table(["Symbol", "Style", "Gate", "Score", "Prob", "Expected", "Fees", "Net", "Readiness"], rows);
    } else if (state.activeTab === "strategy") {
      const paper = state.researchAgent?.paper_evidence || {};
      target.innerHTML = `
        <div class="health-grid">
          <div class="health-card"><span>Primary strategy</span><strong>low_vol_trend</strong></div>
          <div class="health-card"><span>Posture</span><strong>shadow only</strong></div>
          <div class="health-card"><span>Paper evidence</span><strong>${Number(paper.current_closed_trades || 0)} / 30 closed</strong></div>
          <div class="health-card"><span>Future challenger</span><strong>defensive / low beta</strong></div>
        </div>
        ${table(["Priority", "Strategy", "Status", "Rules", "Next valid evidence"], [
          ["A", "Low-volatility trend", "Rules frozen", "200D trend + 63D momentum + below-median 20D volatility", "Prospective shadow, then exact-plan paper evidence"],
          ["B", "Defensive / low beta", "Future challenger", "Separately registered experiment only", "Materially new point-in-time data"],
          ["Parked", "Other trend and mean-reversion variants", "Cooling down", "No nearby filters or threshold tuning", "A distinct predeclared hypothesis"]
        ])}
        ${evidenceGuideHtml()}
      `;
    } else if (state.activeTab === "evidence") {
      const evidence = researchEvidence(state.researchAgent);
      const development = evidence.plan.development || {};
      const validation = evidence.plan.development_validation || {};
      const shadowRows = Object.entries(evidence.shadowPlans).map(([planId, row]) => [
        `${planId.match(/@([0-9a-f]{12})/)?.[1] || "exact plan"} / ${evidence.currentShadowPlanIds.includes(planId) ? "current" : "prior"}`,
        row.closed_trades || 0,
        `${Number(row.symbols || 0)} / 5`,
        `${Number(row.evidence_span_days || 0)} / 90 days`,
        formatPct(row.expectancy),
        formatNumber(row.profit_factor),
        formatPct(row.positive_symbol_ratio),
        formatPct(row.max_drawdown)
      ]);
      target.innerHTML = `
        <div class="health-grid">
          <div class="health-card"><span>Signal development</span><strong>${evidence.signalStatus}</strong></div>
          <div class="health-card"><span>Execution plan</span><strong>${evidence.executionStatus}</strong></div>
          <div class="health-card"><span>Holdout access</span><strong>${evidence.holdoutStatus}</strong></div>
          <div class="health-card"><span>Paper evidence</span><strong>${evidence.paperClosed} / 30 closes</strong></div>
          <div class="health-card"><span>Shadow observations</span><strong>${evidence.shadowClosed} closed / diagnostic only</strong></div>
          <div class="health-card"><span>Data source</span><strong>${evidence.source}${evidence.isDemo ? " / demo rejected" : " / real"}</strong></div>
          <div class="health-card"><span>Provider client</span><strong>${evidence.providerClient}</strong></div>
          <div class="health-card"><span>Dataset fingerprint</span><strong>${evidence.datasetHash.slice(0, 12) || "unavailable"}</strong></div>
        </div>
        ${table(["Exact plan", "Trades", "Expectancy", "Profit factor", "Positive symbols", "Max drawdown"], [
          ["Development", development.trades || 0, formatPct(development.expectancy), formatNumber(development.profit_factor), formatPct(development.positive_symbol_ratio), formatPct(development.max_drawdown)],
          ["Internal validation", validation.trades || 0, formatPct(validation.expectancy), formatNumber(validation.profit_factor), formatPct(validation.positive_symbol_ratio), formatPct(validation.max_drawdown)]
        ])}
        ${shadowRows.length ? `<h3>Prospective shadow evidence</h3>${table(["Plan lane", "Closes", "Symbols", "Closed-outcome span", "Expectancy", "Profit factor", "Positive symbols", "Portfolio drawdown"], shadowRows)}` : ""}
        <div class="health-grid">
          <div class="health-card"><span>Validated common coverage</span><strong>${evidence.coverageLabel} / ${evidence.coverageStart} to ${evidence.coverageEnd}</strong></div>
          <div class="health-card"><span>${evidence.holdoutExposed ? "Exposed final holdout" : "Current protected window"}</span><strong>${evidence.holdout.start || "-"} to ${evidence.holdout.end || "-"} / ${evidence.holdout.rows || 0} rows</strong></div>
          <div class="health-card"><span>${evidence.holdoutExposed ? "Holdout ID" : "Window ID"}</span><strong>${evidence.holdout.id || "unavailable"}</strong></div>
          <div class="health-card"><span>Next valid action</span><strong>${evidence.nextAction}</strong></div>
        </div>
        ${evidenceGuideHtml()}
      `;
    } else if (state.activeTab === "sectors") {
      target.innerHTML = table(["Sector", "Symbols", "Ready", "Best", "Avg score", "Avg expected", "Avg vol", "Avg drawdown"], sectorRows());
    } else if (state.activeTab === "why") {
      const setup = selectedSetup();
      target.innerHTML = setup ? `
        <div class="health-grid">
          <div class="health-card"><span>Why this trade</span><strong>${setup.symbol} ${setup.label}</strong></div>
          <div class="health-card"><span>Edge</span><strong>${formatPct(setup.expectedReturn)}</strong></div>
          <div class="health-card"><span>Probability</span><strong>${formatPct(setup.probability, 0)}</strong></div>
          <div class="health-card"><span>Risk gate</span><strong>${setup.status}</strong></div>
        </div>
        ${table(["Gate", "Result"], Object.entries(setup.gates).map(([key, value]) => [labelize(key), value.toUpperCase()]))}
      ` : `<div class="empty">No selected setup.</div>`;
    } else if (state.activeTab === "performance") {
      const totalPnl = state.closedTrades.reduce((sum, trade) => sum + trade.pnl, 0);
      const byStyle = Object.keys(STYLE_CONFIG).map((style) => {
        const stats = strategyStats(style);
        return [STYLE_LABELS[style], stats.trades, formatPct(stats.winRate, 0), formatPct(stats.expectancy), formatNumber(stats.profitFactor)];
      });
      target.innerHTML = `
        <div class="health-grid">
          <div class="health-card"><span>Closed trades</span><strong>${state.closedTrades.length}</strong></div>
          <div class="health-card"><span>Total tracked P/L</span><strong>${formatMoney(totalPnl)}</strong></div>
          <div class="health-card"><span>Open tracked</span><strong>${state.orders.length}</strong></div>
          <div class="health-card"><span>Kill switch</span><strong>${killSwitchReasons()[0] || "Clear"}</strong></div>
        </div>
        ${table(["Style", "Trades", "Win", "Expectancy", "Profit factor"], byStyle)}
      `;
    } else if (state.activeTab === "prediction") {
      target.innerHTML = predictionRows().length
        ? table(["Symbol", "Style", "Prob", "Expected", "Actual", "Error", "MFE", "MAE", "Hit"], predictionRows())
        : `<div class="empty">No closed trades yet. Prediction-vs-reality starts after paper trades close.</div>`;
    } else if (state.activeTab === "validator") {
      const validationRows = Object.keys(STYLE_CONFIG).map((style) => {
        const stats = strategyStats(style);
        return [STYLE_LABELS[style], strategyValidationStatus(style).toUpperCase(), stats.trades, formatPct(stats.expectancy), formatNumber(stats.profitFactor), formatPct(stats.winRate, 0)];
      });
      const calibrationRows = calibrationBuckets().map((bucket) => [bucket.label, bucket.count, formatPct(bucket.winRate, 0)]);
      target.innerHTML = `${table(["Style", "Validator", "Trades", "Expectancy", "Profit factor", "Win rate"], validationRows)}${table(["Probability bucket", "Trades", "Realized win"], calibrationRows)}`;
    } else if (state.activeTab === "learning") {
      const graph = learningGraph();
      target.innerHTML = state.closedTrades.length ? `
        <div class="health-grid">
          <div class="health-card"><span>Closed trades</span><strong>${state.closedTrades.length}</strong></div>
          <div class="health-card"><span>Nodes</span><strong>${graph.nodes.length}</strong></div>
          <div class="health-card"><span>Edges</span><strong>${graph.edges.length}</strong></div>
          <div class="health-card"><span>Current setup</span><strong>${selectedSetup()?.learning?.reason || "learning warmup"}</strong></div>
        </div>
        ${table(["Best node", "Trades", "Win", "Expectancy", "P/L"], learningGraphRows("nodes", "best"))}
        ${table(["Weak node", "Trades", "Win", "Expectancy", "P/L"], learningGraphRows("nodes", "worst"))}
        ${table(["Best edge", "Trades", "Win", "Expectancy", "P/L"], learningGraphRows("edges", "best"))}
        ${table(["Weak edge", "Trades", "Win", "Expectancy", "P/L"], learningGraphRows("edges", "worst"))}
      ` : `<div class="empty">Learning graph is warming up. Close paper trades first; then nodes and edges will start gating similar setups.</div>`;
    } else if (state.activeTab === "works") {
      target.innerHTML = table(["Style", "Trades", "Win", "Expectancy", "Profit factor"], whatWorksRows());
    } else if (state.activeTab === "fails") {
      target.innerHTML = table(["Style", "Trades", "Win", "Expectancy", "Profit factor", "Validator"], whatFailsRows());
    } else if (state.activeTab === "replay") {
      const rows = replaySummary().map((row) => [STYLE_LABELS[row.style], row.count, formatPct(row.winRate, 0), formatPct(row.expectancy), formatNumber(row.profitFactor)]);
      target.innerHTML = table(["Style", "Replay samples", "Win", "Expectancy", "Profit factor"], rows);
    } else if (state.activeTab === "protocol") {
      target.innerHTML = `
        <div class="health-grid">
          <div class="health-card"><span>Universe</span><strong>${state.universe.length} objective liquid stocks</strong></div>
          <div class="health-card"><span>Minimum evidence</span><strong>30 closes / 5 symbols / 90 days</strong></div>
          <div class="health-card"><span>Acceptance</span><strong>60% positive symbols / PF 1.20+</strong></div>
          <div class="health-card"><span>Risk ceiling</span><strong>15% max drawdown</strong></div>
        </div>
        ${table(["Rule", "Policy"], [
          ["Strategy changes", "Changing an evidence-producing rule starts a new evidence lane"],
          ["Stock selection", "Exclude only for predeclared liquidity, spread, data, corporate-action, or broker constraints"],
          ["News", "Execution veto or size reduction only; never creates a trade signal"],
          ["Execution", "Paper only: Stock Lab never sends orders to a broker"]
        ])}
      `;
    } else if (state.activeTab === "attribution") {
      target.innerHTML = attributionRows().length
        ? table(["Symbol", "Style", "P/L", "Exit", "Attribution"], attributionRows())
        : `<div class="empty">No closed trades yet. Paper trade first; the system will attribute outcomes as they close.</div>`;
    } else if (state.activeTab === "model") {
      target.innerHTML = `${table(["Item", "Value"], modelRegistryRows())}${table(["Feature", "Correlation to future return"], featureImportance().map(([name, value]) => [name, formatNumber(value, 3)]))}`;
    } else if (state.activeTab === "research") {
      target.innerHTML = researchRows().length
        ? table(["Symbol", "Action", "Price", "SMA50", "SMA200", "RSI14", "Rel 20D", "News", "Reasons"], researchRows())
        : `<div class="empty">No market context snapshot yet.</div>`;
    } else if (state.activeTab === "exposure") {
      target.innerHTML = `${table(["Symbol", "Sector", "Volatility", "Avg corr", "Drawdown"], exposureRows())}${table(["Symbol", "Style", "Expected fill", "Actual fill", "Slippage"], slippageRows())}`;
    } else if (state.activeTab === "health") {
      const rejected = state.analysis.setups.filter((setup) => setup.status === "REJECT").length;
      target.innerHTML = `
        <div class="health-grid">
          <div class="health-card"><span>Data rows</span><strong>${state.data.length}</strong></div>
          <div class="health-card"><span>Latest date</span><strong>${state.analysis.latestDate}</strong></div>
          <div class="health-card"><span>Rejected setups</span><strong>${rejected}</strong></div>
          <div class="health-card"><span>Model state</span><strong>Heuristic MVP</strong></div>
          <div class="health-card"><span>State store</span><strong>${state.serverStore ? "Server" : "Browser"}</strong></div>
          <div class="health-card"><span>Audit events</span><strong>${state.auditCount}</strong></div>
          <div class="health-card"><span>Last save</span><strong>${state.lastStateSave || "-"}</strong></div>
          <div class="health-card"><span>Kill switch</span><strong>${killSwitchReasons()[0] || "Clear"}</strong></div>
          <div class="health-card"><span>Event blocks</span><strong>${state.eventBlocklist.length}</strong></div>
          <div class="health-card"><span>Calibration buckets</span><strong>${calibrationBuckets().filter((bucket) => bucket.count).length}</strong></div>
          <div class="health-card"><span>Graph boost min</span><strong>${ACCOUNT.minGraphTradesToBoost} matches</strong></div>
          <div class="health-card"><span>Graph reject min</span><strong>${ACCOUNT.minGraphTradesToReject} matches</strong></div>
        </div>
      `;
    } else {
      target.innerHTML = table(["Time", "Type", "Message"], state.journal.map((item) => [item.time, item.type, item.message]));
    }
  }

  function table(headers, rows) {
    // Right-align a column only when every filled cell in it reads as a number (money, %, R, x).
    const numeric = headers.map((_, col) => {
      const cells = rows.map((row) => String(row[col] ?? "").trim()).filter((cell) => cell && cell !== "-" && cell !== "—");
      return cells.length > 0 && cells.every((cell) => /^[+\-−]?\$?[\d,]*\.?\d+(%|R|x|×|d)?$/.test(cell));
    });
    const align = (col) => numeric[col] ? ` class="num"` : "";
    return `
      <div class="analysis-table-wrap">
        <table>
          <thead><tr>${headers.map((header, col) => `<th${align(col)}>${esc(header)}</th>`).join("")}</tr></thead>
          <tbody>${rows.map((row) => `<tr>${row.map((cell, col) => `<td${align(col)}>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>
    `;
  }

  function selectSymbol(symbol) {
    state.selectedSymbol = symbol;
    state.selectedSetupId = bestSetupForSymbol(symbol)?.id || "";
    render();
  }

  function submitPaperOrder() {
    const setup = selectedSetup();
    submitPaperOrderFor(setup, "Manual");
  }

  function submitPaperOrderFor(setup, source) {
    const readiness = setup ? tradeReadiness(setup) : { ok: false };
    if (!setup || !readiness.ok || state.mode === "ALERT_ONLY") return;
    const order = {
      id: `PAPER-${Date.now()}`,
      time: new Date().toLocaleTimeString(),
      createdAtMs: Date.now(),
      status: "paper_submitted",
      source,
      entryDate: setup.metric?.last?.date || state.analysis.latestDate,
      fillPrice: setup.entry,
      plannedSlippageBps: setup.metric.slippageBps,
      modelVersion: MODEL_VERSION,
      ...setup,
      features: tradeFeatures(setup),
      learningNodes: setupLearningNodes(setup)
    };
    state.orders.unshift(order);
    state.journal.unshift(journalLine(`${source} paper order submitted for ${setup.symbol} ${setup.label}`, "Order"));
    saveState();
    render();
  }

  function rejectSetup() {
    const setup = selectedSetup();
    if (!setup) return;
    state.journal.unshift(journalLine(`Setup rejected manually: ${setup.symbol} ${setup.label}`, "Setup"));
    saveState();
    renderBlotter();
  }

  function journalTime(value = Date.now()) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function auditSummary(event) {
    return Object.entries(event)
      .filter(([key, value]) => !["time", "type"].includes(key) && value !== "" && value !== null && value !== undefined)
      .map(([key, value]) => `${key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").toLowerCase()}: ${typeof value === "object" ? JSON.stringify(value) : value}`)
      .join(" · ")
      .slice(0, 220);
  }

  function journalLine(message, type) {
    const item = { time: journalTime(), type, message };
    if (typeof fetch !== "undefined") {
      fetch(`${API_BASE}/api/audit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type, message, source: "dashboard" })
      }).catch(() => {});
    }
    return item;
  }

  function importCsv(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsv(String(reader.result || ""));
      if (!rows.length) {
        state.journal.unshift(journalLine("CSV import failed: expected symbol,date,open,high,low,close,volume", "Data"));
      } else {
        state.data = rows;
        state.dataOrigin = "csv";
        state.marketMeta = { source: "", latestDate: latestDate(rows) };
        refreshLocalResearch();
        state.analysis = analyze(rows, state.universe);
        markOpenOrdersToMarket();
        selectBotPick();
        state.journal.unshift(journalLine(`Imported ${rows.length} rows from CSV (unverified source; not live quotes)`, "Data"));
      }
      render();
    };
    reader.readAsText(file);
  }

  async function apiGet(path) {
    const response = await fetch(`${API_BASE}${path}`);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    return response.json();
  }

  async function apiPost(path, body) {
    const response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `${response.status} ${response.statusText}`);
    return data;
  }

  function updateAccountInputs() {
    ACCOUNT.equity = Math.max(0, Number(document.getElementById("account-equity-input").value) || ACCOUNT.equity);
    ACCOUNT.buyingPower = Math.max(0, Number(document.getElementById("buying-power-input").value) || 0);
    ACCOUNT.dayPL = Number(document.getElementById("day-pl-input").value) || 0;
    ACCOUNT.dailyMaxLossDollars = Math.max(0, Number(document.getElementById("daily-max-loss-input").value) || 0);
    ACCOUNT.dailyProfitTargetDollars = Math.max(0, Number(document.getElementById("daily-profit-target-input").value) || 0);
    ACCOUNT.dailyMaxProfitDollars = Math.max(0, Number(document.getElementById("daily-max-profit-input").value) || 0);
    ACCOUNT.dayTradingEligible = document.getElementById("day-trade-eligible").value === "YES";
    ACCOUNT.dayTradingMinimum = Math.max(0, Number(document.getElementById("day-trade-min-input").value) || ACCOUNT.dayTradingMinimum);
    ACCOUNT.commissionPlan = document.getElementById("commission-plan").value;
    ACCOUNT.commissionPerShare = Math.max(0, Number(document.getElementById("commission-per-share-input").value) || 0);
    ACCOUNT.minCommission = Math.max(0, Number(document.getElementById("min-commission-input").value) || 0);
    state.journal.unshift(journalLine("Updated account settings", "Account"));
    state.analysis = analyze(state.data, state.universe);
    selectBotPick();
    saveState();
    render();
  }

  function importPositions(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseGenericCsv(String(reader.result || ""));
      state.positions = rows.map((row) => ({
        symbol: String(row.symbol || row.ticker || row.underlying || "").trim().toUpperCase(),
        quantity: Number(row.quantity || row.position || row.qty || 0),
        marketValue: Number(row.market_value || row.marketvalue || row.value || 0),
        averageCost: Number(row.average_cost || row.avg_cost || row.avgcost || 0)
      })).filter((row) => row.symbol);
      state.journal.unshift(journalLine(`Imported ${state.positions.length} position rows`, "Account"));
      render();
    };
    reader.readAsText(file);
  }

  function importOpenOrders(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseGenericCsv(String(reader.result || ""));
      state.openOrders = rows.map((row) => ({
        symbol: String(row.symbol || row.ticker || row.underlying || "").trim().toUpperCase(),
        action: String(row.action || row.side || "").trim().toUpperCase(),
        quantity: Number(row.quantity || row.qty || 0),
        status: String(row.status || row.order_status || "OPEN").trim()
      })).filter((row) => row.symbol);
      state.journal.unshift(journalLine(`Imported ${state.openOrders.length} open order rows`, "Account"));
      render();
    };
    reader.readAsText(file);
  }

  function movingAverage(rows, period) {
    let sum = 0;
    return rows.map((row, index) => {
      sum += row.close;
      if (index >= period) sum -= rows[index - period].close;
      return index >= period - 1 ? sum / period : null;
    });
  }

  function niceStep(span, target = 5) {
    const raw = span / Math.max(target, 1);
    const power = 10 ** Math.floor(Math.log10(raw || 1));
    const unit = raw / power;
    return (unit >= 5 ? 10 : unit >= 2 ? 5 : unit >= 1 ? 2 : 1) * power;
  }

  function chartDateLabel(iso, previous) {
    const date = new Date(`${iso}T00:00:00Z`);
    const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    return previous && previous.slice(0, 4) !== iso.slice(0, 4) ? `${month} '${iso.slice(2, 4)}` : `${month} ${date.getUTCDate()}`;
  }

  function drawChart() {
    const canvas = document.getElementById("price-chart");
    if (!canvas || !state.analysis || typeof getComputedStyle === "undefined") return;
    const metric = state.analysis.metrics.find((item) => item.symbol === state.selectedSymbol) || state.analysis.metrics[0];
    if (!metric) return;
    const css = getComputedStyle(document.documentElement);
    const token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    const color = {
      grid: token("--chart-grid", "#1c222c"), axis: token("--chart-axis", "#8a95a5"), text: token("--text", "#e6ebf2"),
      up: token("--up", "#22c55e"), down: token("--down", "#f05252"), sma20: token("--chart-sma20", "#f5a524"),
      sma50: token("--chart-sma50", "#a78bfa"), entry: token("--chart-entry", "#3b82f6"), panel: token("--panel", "#11151c")
    };
    const all = metric.rows;
    const count = Math.min(state.chartRange || 66, all.length);
    const start = all.length - count;
    const rows = all.slice(start);
    const sma20 = movingAverage(all, 20).slice(start);
    const sma50 = movingAverage(all, 50).slice(start);
    const setup = selectedSetup();
    const layers = state.ui.indicators;
    const levels = layers.levels && setup && setup.symbol === metric.symbol
      ? [["ENTRY", setup.entry, color.entry], ["STOP", setup.stop, color.down], ["TARGET", setup.target, color.up]].filter(([, value]) => Number.isFinite(value) && value > 0)
      : [];

    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, rect.width * ratio);
    canvas.height = Math.max(1, rect.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.font = "12px 'Segoe UI', system-ui, sans-serif";
    ctx.textBaseline = "middle";

    const pad = { left: 8, right: 62, top: 26, bottom: 22 };
    const hasVolume = layers.volume && rows.some((row) => row.volume > 0);
    const plotW = rect.width - pad.left - pad.right;
    const fullH = rect.height - pad.top - pad.bottom;
    const volH = hasVolume ? fullH * 0.22 : 0;
    const priceH = fullH - volH - (hasVolume ? 8 : 0);
    const prices = rows.flatMap((row) => [row.high, row.low]).concat(levels.map(([, value]) => value));
    let min = Math.min(...prices);
    let max = Math.max(...prices);
    const margin = (max - min) * 0.06 || max * 0.01;
    min -= margin;
    max += margin;
    const y = (price) => pad.top + (max - price) / (max - min) * priceH;
    const slot = plotW / rows.length;
    const x = (index) => pad.left + slot * (index + 0.5);
    const candleW = Math.max(1, Math.min(12, slot * 0.66));

    // Grid + price axis
    const step = niceStep(max - min, 6);
    ctx.lineWidth = 1;
    for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step) {
      const ty = Math.round(y(tick)) + 0.5;
      ctx.strokeStyle = color.grid;
      ctx.beginPath();
      ctx.moveTo(pad.left, ty);
      ctx.lineTo(pad.left + plotW, ty);
      ctx.stroke();
      ctx.fillStyle = color.axis;
      ctx.textAlign = "left";
      ctx.fillText(formatNumber(tick, step < 1 ? 2 : 0), pad.left + plotW + 8, ty);
    }

    // Date axis
    const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 90))));
    ctx.textAlign = "center";
    rows.forEach((row, index) => {
      if (index % labelEvery !== 0) return;
      const gx = Math.round(x(index)) + 0.5;
      if (gx < pad.left + 24) return;
      ctx.strokeStyle = color.grid;
      ctx.beginPath();
      ctx.moveTo(gx, pad.top);
      ctx.lineTo(gx, pad.top + fullH);
      ctx.stroke();
      ctx.fillStyle = color.axis;
      ctx.fillText(chartDateLabel(row.date, rows[index - labelEvery]?.date), gx, rect.height - pad.bottom / 2);
    });

    // Volume
    if (hasVolume) {
      const maxVol = Math.max(...rows.map((row) => row.volume));
      const base = pad.top + fullH;
      rows.forEach((row, index) => {
        const h = row.volume / maxVol * volH;
        ctx.fillStyle = row.close >= row.open ? color.up : color.down;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(x(index) - candleW / 2, base - h, candleW, h);
      });
      ctx.globalAlpha = 1;
    }

    // Candles
    rows.forEach((row, index) => {
      const cx = Math.round(x(index)) + 0.5;
      ctx.strokeStyle = ctx.fillStyle = row.close >= row.open ? color.up : color.down;
      ctx.beginPath();
      ctx.moveTo(cx, y(row.high));
      ctx.lineTo(cx, y(row.low));
      ctx.stroke();
      const top = y(Math.max(row.open, row.close));
      ctx.fillRect(cx - candleW / 2, top, candleW, Math.max(1, y(Math.min(row.open, row.close)) - top));
    });

    // Moving averages (computed on full history, then windowed)
    [[layers.sma20 && sma20, color.sma20], [layers.sma50 && sma50, color.sma50]].filter(([series]) => series).forEach(([series, stroke]) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      series.forEach((value, index) => {
        if (value == null) return;
        if (!started) ctx.moveTo(x(index), y(value));
        else ctx.lineTo(x(index), y(value));
        started = true;
      });
      ctx.stroke();
    });
    ctx.lineWidth = 1;

    const axisTag = (value, fill, textColor = "#fff") => {
      const ty = y(value);
      ctx.fillStyle = fill;
      ctx.fillRect(pad.left + plotW + 2, ty - 9, pad.right - 4, 18);
      ctx.fillStyle = textColor;
      ctx.textAlign = "left";
      ctx.fillText(formatNumber(value, 2), pad.left + plotW + 8, ty);
    };

    // Setup levels
    levels.forEach(([label, value, stroke]) => {
      ctx.strokeStyle = stroke;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, Math.round(y(value)) + 0.5);
      ctx.lineTo(pad.left + plotW, Math.round(y(value)) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = stroke;
      // Left side, clear of the OHLC readout row; fall back to the right edge when the level sits under it.
      const underReadout = y(value) < pad.top + 24;
      ctx.textAlign = underReadout ? "right" : "left";
      ctx.fillText(`${label} ${formatNumber(value, 2)}`, underReadout ? pad.left + plotW - 6 : pad.left + 6, y(value) + (label === "STOP" ? 9 : -8));
      axisTag(value, stroke, "#0b0d10");
    });

    // Last price tag
    const last = rows.at(-1);
    axisTag(last.close, last.close >= last.open ? color.up : color.down, "#06110a");

    // Crosshair + readout
    const readout = document.getElementById("chart-readout");
    const hover = state.chartHover;
    const hoverIndex = hover && hover.x >= pad.left && hover.x <= pad.left + plotW ? clamp(Math.floor((hover.x - pad.left) / slot), 0, rows.length - 1) : -1;
    const shown = rows[hoverIndex] || last;
    const previous = rows[(hoverIndex >= 0 ? hoverIndex : rows.length - 1) - 1];
    if (hoverIndex >= 0) {
      ctx.strokeStyle = color.axis;
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x(hoverIndex)) + 0.5, pad.top);
      ctx.lineTo(Math.round(x(hoverIndex)) + 0.5, pad.top + fullH);
      if (hover.y >= pad.top && hover.y <= pad.top + priceH) {
        ctx.moveTo(pad.left, Math.round(hover.y) + 0.5);
        ctx.lineTo(pad.left + plotW, Math.round(hover.y) + 0.5);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (hover.y >= pad.top && hover.y <= pad.top + priceH) axisTag(max - (hover.y - pad.top) / priceH * (max - min), "#2f3846", color.text);
    }
    if (readout) {
      const change = previous ? shown.close / previous.close - 1 : 0;
      const cls = change >= 0 ? "positive" : "negative";
      readout.innerHTML = `<span><b>${esc(metric.symbol)}</b> ${shown.date}</span><span><b>O</b> ${formatNumber(shown.open, 2)}</span><span><b>H</b> ${formatNumber(shown.high, 2)}</span><span><b>L</b> ${formatNumber(shown.low, 2)}</span><span><b>C</b> ${formatNumber(shown.close, 2)}</span><span class="${cls}">${formatSignedPct(change)}</span>${shown.volume ? `<span><b>Vol</b> ${compactNumber(shown.volume)}</span>` : ""}`;
    }

  }

  function compactNumber(value) {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  }

  if (typeof window !== "undefined") {
    window.addEventListener("DOMContentLoaded", initDashboard);
  }

  return {
    DEFAULT_UNIVERSE,
    WATCHLIST_PINS_KEY,
    normalizePinSymbol,
    parsePinnedSymbols,
    loadPinnedSymbols,
    savePinnedSymbols,
    togglePinnedSymbol,
    nextVisibleSymbol,
    getWatchlistRows,
    myRanks,
    sanitizeUi,
    generateSampleData,
    parseCsv,
    analyze,
    marketRegime,
    buildSetup,
    dailyLimitReasons,
    estimateSetupFees,
    rsi,
    buildResearchSnapshot,
    styleConfig,
    learningGraph,
    setupLearningNodes,
    tradeFeatures,
    researchEvidence,
    EVIDENCE_GUIDE_ITEMS,
    EVIDENCE_GUIDE_DISCLAIMER,
    evidenceGuideHtml,
    researchPanelContent,
    planProvenance,
    orderPlanText,
    orderPlanRows,
    decisionActionText,
    formatPct,
    formatMoney
  };
});
