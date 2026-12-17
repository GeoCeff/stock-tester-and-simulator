const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const STATE_FILE = path.join(DATA_DIR, "app_state.json");
const AUDIT_FILE = path.join(DATA_DIR, "audit.jsonl");
const MODEL_PACK_FILE = path.join(DATA_DIR, "bot_model_pack.json");
const RESEARCH_AGENT_FILE = path.join(DATA_DIR, "research_agent.json");
const RESEARCH_FILE = path.join(DATA_DIR, "market_research_snapshot.json");
const MAX_RESEARCH_RISK_PCT = 0.01;
const MAX_POSITION_WEIGHT = 0.05;
const NEWS_RSS_URL = process.env.NEWS_RSS_URL || "https://feeds.finance.yahoo.com/rss/2.0/headline?s={symbol}&region=US&lang=en-US";
const NEWS_DISABLED = process.env.DISABLE_NEWS_FETCH === "1";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-5.4-mini";
const NEWS_TERMS = {
  AAPL: ["Apple"],
  MSFT: ["Microsoft"],
  NVDA: ["Nvidia"],
  AMZN: ["Amazon"],
  GOOGL: ["Google", "Alphabet"],
  META: ["Meta Platforms", "Facebook", "Instagram"],
  AVGO: ["Broadcom"],
  TSLA: ["Tesla"],
  JPM: ["JPMorgan", "JP Morgan"],
  BAC: ["Bank of America"],
  XOM: ["Exxon", "ExxonMobil"],
  CVX: ["Chevron"],
  LLY: ["Eli Lilly"],
  JNJ: ["Johnson & Johnson", "J&J"],
  PFE: ["Pfizer"],
  UNH: ["UnitedHealth", "United Healthcare"],
  WMT: ["Walmart"],
  COST: ["Costco"],
  HD: ["Home Depot"],
  PG: ["Procter & Gamble", "P&G"]
};

fs.mkdirSync(DATA_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};
const MODEL_PACK_STYLES = new Set(["DAY_TRADE", "OVERNIGHT_1D", "SWING_5D", "SWING_20D"]);
const LOCAL_HOSTS = new Set([`${HOST}:${PORT}`, `localhost:${PORT}`]);
const LOCAL_ORIGINS = new Set([`http://${HOST}:${PORT}`, `http://localhost:${PORT}`]);

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function validateLocalRequest(req) {
  const host = String(req?.headers?.host || "").toLowerCase();
  const origin = req?.headers?.origin;
  if (!LOCAL_HOSTS.has(host)) return { ok: false, error: "local Host header required" };
  if (origin && !LOCAL_ORIGINS.has(String(origin).toLowerCase())) return { ok: false, error: "foreign Origin rejected" };
  return { ok: true };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error("request too large"));
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function readJsonFile(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

const MARKET_BARS_FILE = path.join(DATA_DIR, "market_bars.json");

// Display-only bars written by run_research_agent.py after real-data validation; never order evidence.
function validMarketBars(stored) {
  if (!stored || stored.is_demo !== false || !stored.bars || typeof stored.bars !== "object") return null;
  const bars = {};
  Object.entries(stored.bars).forEach(([symbol, rows]) => {
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(symbol) || !Array.isArray(rows)) return;
    const clean = rows.filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(String(row?.date))
      && [row.open, row.high, row.low, row.close].every((value) => Number.isFinite(value) && value > 0)
      && (row.volume === null || (Number.isFinite(row.volume) && row.volume >= 0)));
    if (clean.length) bars[symbol] = clean;
  });
  if (!Object.keys(bars).length) return null;
  const dates = Object.values(bars).map((rows) => rows.at(-1).date).sort();
  return { createdAt: stored.created_at || "", latestDate: dates.at(-1), bars };
}

function writeJsonFile(filePath, value) {
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function writeState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify({ ...state, savedAt: new Date().toISOString() }, null, 2));
}

function appendAudit(event) {
  const row = { time: new Date().toISOString(), ...event };
  fs.appendFileSync(AUDIT_FILE, `${JSON.stringify(row)}\n`);
  return row;
}

function readAudit(limit = 500) {
  try {
    return fs.readFileSync(AUDIT_FILE, "utf8")
      .trim()
      .split(/\n+/)
      .filter(Boolean)
      .slice(-limit)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function fetchText(targetUrl, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const target = new URL(targetUrl);
    const client = target.protocol === "http:" ? http : https;
    const req = client.request({
      hostname: target.hostname,
      port: target.port || (target.protocol === "http:" ? 80 : 443),
      path: `${target.pathname}${target.search}`,
      method: "GET",
      headers: { "user-agent": "StockPerformanceAnalyzer/1.0", "accept": "application/rss+xml, application/xml, text/xml, */*" }
    }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        reject(new Error(`news feed returned ${res.statusCode}`));
        return;
      }
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        text += chunk;
        if (text.length > 500000) req.destroy(new Error("news feed too large"));
      });
      res.on("end", () => resolve(text));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("news feed timeout")));
    req.on("error", reject);
    req.end();
  });
}

function postJson(targetUrl, body, headers = {}, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const target = new URL(targetUrl);
    const client = target.protocol === "http:" ? http : https;
    const payload = JSON.stringify(body);
    const req = client.request({
      hostname: target.hostname,
      port: target.port || (target.protocol === "http:" ? 80 : 443),
      path: `${target.pathname}${target.search}`,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "accept": "application/json",
        "content-length": Buffer.byteLength(payload),
        ...headers
      }
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = text;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(typeof data === "object" && data?.error?.message ? data.error.message : `HTTP ${res.statusCode}`));
          return;
        }
        resolve(data);
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("OpenAI request timeout")));
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function xmlDecode(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function xmlTag(item, tag) {
  const match = item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? xmlDecode(match[1]) : "";
}

function newsSentiment(title) {
  const text = String(title || "").toLowerCase();
  if (/\b(beat|beats|upgrade|upgraded|raises|raised|rise|rises|surge|rally|record|approval|profit|growth)\b/.test(text)) return "positive";
  if (/\b(cut|cuts|downgrade|downgraded|miss|misses|probe|lawsuit|fall|falls|drop|weak|warning|loss|recall)\b/.test(text)) return "negative";
  return "neutral";
}

function parseRssItems(xml, limit = 3) {
  const items = String(xml || "").match(/<item\b[\s\S]*?<\/item>/gi) || [];
  return items.slice(0, limit).map((item) => {
    const title = xmlTag(item, "title");
    return {
      title,
      source: "Yahoo Finance RSS",
      url: xmlTag(item, "link"),
      published_at: xmlTag(item, "pubDate"),
      sentiment: newsSentiment(title)
    };
  }).filter((item) => item.title);
}

function filterRelevantNews(symbol, items, now = Date.now()) {
  const terms = [symbol, ...(NEWS_TERMS[symbol] || [])];
  return items.filter((item) => {
    const published = Date.parse(item.published_at || "");
    if (!Number.isFinite(published) || published > now + 300000 || now - published > 3 * 86400000) return false;
    return terms.some((term) => new RegExp(`(^|[^A-Z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Z0-9]|$)`, "i").test(item.title));
  }).slice(0, 3);
}

async function fetchNews(symbol) {
  if (NEWS_DISABLED) return { status: "news_unavailable", items: [], error: "news fetch disabled" };
  try {
    const url = NEWS_RSS_URL.replace(/\{symbol\}/g, encodeURIComponent(symbol));
    const xml = await fetchText(url);
    const items = filterRelevantNews(symbol, parseRssItems(xml, 20));
    return {
      status: items.length ? "ok" : "news_unavailable",
      items,
      error: items.length ? "" : "no recent symbol-relevant headlines"
    };
  } catch (error) {
    return { status: "news_unavailable", items: [], error: error.message };
  }
}

function extractOpenAiText(response) {
  if (typeof response?.output_text === "string") return response.output_text;
  const parts = [];
  for (const item of response?.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n");
}

function parseJsonFromText(text) {
  const raw = String(text || "").trim();
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    return match ? JSON.parse(match[0]) : null;
  }
}

async function openAiResearch(symbol, row, market) {
  if (!OPENAI_API_KEY) return { ok: false, skipped: "OPENAI_API_KEY not set" };
  const response = await postJson("https://api.openai.com/v1/responses", {
    model: OPENAI_MODEL,
    reasoning: { effort: "low" },
    text: { verbosity: "low" },
    max_output_tokens: 700,
    input: [
      {
        role: "system",
        content: "You are a cautious market research assistant for a local stock dashboard. Return only JSON. You may pass, reduce, reject, or news_unavailable; you may not approve live trading. Use only supplied technicals and cited news."
      },
      {
        role: "user",
        content: JSON.stringify({
          task: "Return JSON with keys action, ai_view, reasons. action must be pass, reduce, reject, or news_unavailable.",
          symbol,
          market,
          technical: row.technical || {},
          news: (row.news || []).slice(0, 5).map((item) => ({
            title: item.title,
            source: item.source,
            url: item.url,
            published_at: item.published_at,
            sentiment: item.sentiment
          })),
          current_action: row.action || "reduce",
          current_reasons: row.reasons || []
        })
      }
    ]
  }, { authorization: `Bearer ${OPENAI_API_KEY}` });
  const parsed = parseJsonFromText(extractOpenAiText(response));
  const action = String(parsed?.action || row.action || "reduce").toLowerCase();
  return {
    ok: true,
    action: ["pass", "reduce", "reject", "news_unavailable"].includes(action) ? action : "reduce",
    ai_view: String(parsed?.ai_view || row.ai_view || "").slice(0, 500),
    reasons: Array.isArray(parsed?.reasons) ? parsed.reasons.map(String).slice(0, 8) : row.reasons || []
  };
}

function mergeNews(row, news) {
    const next = { ...row };
    const reasons = Array.isArray(next.reasons) ? [...next.reasons] : [];
    if (news.status !== "ok") {
      if (!reasons.includes("news unavailable")) reasons.push("news unavailable");
      if (next.action === "pass") next.action = "news_unavailable";
    }
    if (news.items.some((item) => item.sentiment === "negative") && next.action === "pass") {
      next.action = "reduce";
      reasons.push("negative headline risk");
    }
    return {
      ...next,
      news: news.items,
      news_status: news.status,
      news_error: news.error,
      reasons
    };
}

function conservativeAiAction(current, proposed) {
  return current === "pass" ? proposed : ["reduce", "reject", "news_unavailable"].includes(current) ? current : "reduce";
}

async function attachNews(snapshot, symbols) {
  const next = snapshot && typeof snapshot === "object" ? snapshot : {};
  next.symbols = next.symbols && typeof next.symbols === "object" ? next.symbols : {};
  const requested = [...new Set((symbols || Object.keys(next.symbols)).map((symbol) => String(symbol || "").toUpperCase()).filter(Boolean))].slice(0, 25);
  await Promise.all(requested.map(async (symbol) => {
    next.symbols[symbol] = mergeNews(next.symbols[symbol] || {}, await fetchNews(symbol));
  }));
  next.created_at = next.created_at || new Date().toISOString();
  return next;
}

function agentNewsSnapshot(agent) {
  const symbols = {};
  for (const entry of agent.entries || []) {
    symbols[entry.symbol] = {
      action: "pass",
      reasons: ["walk-forward and final holdout passed"],
      candidate: entry
    };
  }
  return {
    schema_version: 1,
    created_at: new Date().toISOString(),
    research_version: "agent-news-v2",
    symbols
  };
}

async function refreshAgentNews() {
  const agent = readJsonFile(RESEARCH_AGENT_FILE);
  const validation = validateResearchAgent(agent);
  if (!validation.ok) throw new Error(validation.error);
  const snapshot = await attachAiResearch(await attachNews(agentNewsSnapshot(agent)));
  writeJsonFile(RESEARCH_FILE, snapshot);
  const counts = Object.values(snapshot.symbols).reduce((result, row) => {
    result[row.action] = (result[row.action] || 0) + 1;
    return result;
  }, {});
  return { symbols: Object.keys(snapshot.symbols).length, actions: counts };
}

async function attachAiResearch(snapshot, symbols) {
  const next = snapshot && typeof snapshot === "object" ? snapshot : {};
  next.symbols = next.symbols && typeof next.symbols === "object" ? next.symbols : {};
  const requested = [...new Set((symbols || Object.keys(next.symbols)).map((symbol) => String(symbol || "").toUpperCase()).filter(Boolean))].slice(0, 25);
  if (!OPENAI_API_KEY) {
    next.ai_status = "openai_unavailable";
    next.ai_error = "OPENAI_API_KEY not set";
    return next;
  }
  await Promise.all(requested.map(async (symbol) => {
    const row = next.symbols[symbol] || {};
    try {
      const ai = await openAiResearch(symbol, row, next.market || {});
      if (ai.ok) {
        const existing = Array.isArray(row.reasons) ? row.reasons : [];
        next.symbols[symbol] = {
          ...row,
          action: conservativeAiAction(row.action, ai.action),
          ai_view: ai.ai_view,
          reasons: [...new Set([...existing, ...ai.reasons])],
          ai_status: "ok",
          ai_model: OPENAI_MODEL
        };
      }
    } catch (error) {
      next.symbols[symbol] = { ...row, ai_status: "openai_error", ai_error: error.message };
    }
  }));
  next.ai_status = "ok";
  next.ai_model = OPENAI_MODEL;
  return next;
}

function executionHistory() {
  const state = readState();
  const audit = readAudit(1000);
  return {
    closedTrades: Array.isArray(state.closedTrades) ? state.closedTrades : [],
    submittedOrders: Array.isArray(state.orders) ? state.orders : [],
    audit: audit.filter((event) => String(event.type || "").includes("order") || String(event.type || "").includes("fill")),
    modelVersion: state.modelVersion || "heuristic-v2-learning"
  };
}

function validateModelPack(pack) {
  if (!pack || typeof pack !== "object" || Array.isArray(pack)) return { ok: false, error: "model pack object required" };
  if (Number(pack.schema_version ?? pack.schemaVersion) !== 1) return { ok: false, error: "unsupported model pack schema" };
  if (!String(pack.model_version || pack.modelVersion || "").trim()) return { ok: false, error: "model_version required" };
  const createdAt = Date.parse(pack.created_at || pack.createdAt || "");
  if (!Number.isFinite(createdAt) || createdAt > Date.now() + 300000) return { ok: false, error: "valid created_at required" };
  if (
    !Array.isArray(pack.universe)
    || pack.universe.length !== 20
    || new Set(pack.universe).size !== 20
    || pack.universe.some((symbol) => typeof symbol !== "string" || !/^[A-Z0-9.-]{1,12}$/.test(symbol))
  ) return { ok: false, error: "model pack requires 20 unique valid universe symbols" };
  if (!pack.styles || typeof pack.styles !== "object" || Array.isArray(pack.styles)) return { ok: false, error: "styles object required" };

  const unknownStyles = Object.keys(pack.styles).filter((style) => !MODEL_PACK_STYLES.has(style));
  if (unknownStyles.length) return { ok: false, error: `unsupported style: ${unknownStyles[0]}` };

  const fields = [
    ["holdingPeriod", "holding_period", 0, 252],
    ["minProb", "min_probability", 0, 1],
    ["stopAtr", "stop_atr", 0, 20],
    ["targetR", "target_r", 0, 20],
    ["riskPct", "risk_pct", 0, MAX_RESEARCH_RISK_PCT]
  ];
  for (const style of MODEL_PACK_STYLES) {
    const row = pack.styles[style];
    if (!row || typeof row !== "object" || Array.isArray(row)) return { ok: false, error: `${style} config required` };
    if (typeof row.enabled !== "boolean") return { ok: false, error: `${style}.enabled must be boolean` };
    const status = String(row.acceptance?.status || "").toLowerCase();
    if (!["pass", "reject"].includes(status)) return { ok: false, error: `${style}.acceptance.status must be pass or reject` };
    if (row.enabled !== (status === "pass")) return { ok: false, error: `${style}.enabled must match acceptance.status` };
    if (row.enabled && !String(row.strategy || "").trim()) return { ok: false, error: `${style}.strategy required when enabled` };
    for (const [camel, snake, min, max] of fields) {
      const value = Number(row[camel] ?? row[snake]);
      if (!Number.isFinite(value) || value < min || value > max) return { ok: false, error: `${style}.${snake} out of range` };
      if (snake === "holding_period" && !Number.isInteger(value)) return { ok: false, error: `${style}.holding_period must be an integer` };
      if (row.enabled && ["stop_atr", "target_r", "risk_pct"].includes(snake) && value === 0) {
        return { ok: false, error: `${style}.${snake} must be positive when enabled` };
      }
    }
  }

  const overrides = pack.symbol_overrides ?? pack.symbolOverrides ?? {};
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) return { ok: false, error: "symbol_overrides must be an object" };
  for (const [symbol, override] of Object.entries(overrides)) {
    if (!/^[A-Z0-9.-]{1,12}$/.test(symbol) || !override || typeof override !== "object" || Array.isArray(override)) {
      return { ok: false, error: `invalid symbol override: ${symbol}` };
    }
    const weight = override.maxPositionWeight ?? override.max_position_weight;
    if (weight !== undefined && (!Number.isFinite(Number(weight)) || Number(weight) < 0 || Number(weight) > MAX_POSITION_WEIGHT)) {
      return { ok: false, error: `${symbol}.max_position_weight out of range` };
    }
    for (const flag of ["blocked", "enabled"]) {
      if (override[flag] !== undefined && typeof override[flag] !== "boolean") return { ok: false, error: `${symbol}.${flag} must be boolean` };
    }
  }
  return { ok: true };
}

function validateResearchAgent(result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return { ok: false, error: "research agent object required" };
  if (Number(result.schema_version ?? result.schemaVersion) !== 1) return { ok: false, error: "unsupported research agent schema" };
  const createdAt = Date.parse(result.created_at || result.createdAt || "");
  if (!Number.isFinite(createdAt) || createdAt > Date.now() + 300000) return { ok: false, error: "valid created_at required" };
  if (!Array.isArray(result.entries)) return { ok: false, error: "entries array required" };
  for (const [index, entry] of result.entries.entries()) {
    const label = `entry ${index + 1}`;
    if (!/^[A-Z0-9.-]{1,12}$/.test(String(entry.symbol || ""))) return { ok: false, error: `${label}: invalid symbol` };
    if (entry.side !== "LONG") return { ok: false, error: `${label}: only LONG is supported` };
    if (!MODEL_PACK_STYLES.has(entry.style)) return { ok: false, error: `${label}: unsupported style` };
    if (!Number.isFinite(Date.parse(entry.signal_date || entry.signalDate || ""))) return { ok: false, error: `${label}: valid signal_date required` };
    const price = Number(entry.entry);
    const stop = Number(entry.stop);
    const target = Number(entry.target);
    const riskPct = Number(entry.risk_pct ?? entry.riskPct);
    if (![price, stop, target].every(Number.isFinite) || stop <= 0 || stop >= price || target <= price) {
      return { ok: false, error: `${label}: invalid bracket prices` };
    }
    if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct > MAX_RESEARCH_RISK_PCT) return { ok: false, error: `${label}: invalid risk_pct` };
  }
  return { ok: true };
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/health") {
    return send(res, 200, { ok: true, openAiEnabled: Boolean(OPENAI_API_KEY), openAiModel: OPENAI_MODEL, stateStore: "data/app_state.json", auditLog: "data/audit.jsonl", modelPack: "data/bot_model_pack.json", researchAgent: "data/research_agent.json", researchSnapshot: "data/market_research_snapshot.json" });
  }
  if (url.pathname === "/api/state" && req.method === "GET") {
    return send(res, 200, { ok: true, state: readState(), audit: readAudit(200) });
  }
  if (url.pathname === "/api/state" && req.method === "POST") {
    const body = await readJson(req);
    writeState(body);
    appendAudit({ type: "state_save", source: "dashboard", summary: "state persisted" });
    return send(res, 200, { ok: true });
  }
  if (url.pathname === "/api/audit" && req.method === "GET") {
    return send(res, 200, { ok: true, audit: readAudit(Number(url.searchParams.get("limit") || 500)) });
  }
  if (url.pathname === "/api/audit" && req.method === "POST") {
    const body = await readJson(req);
    return send(res, 200, { ok: true, event: appendAudit(body) });
  }
  if (url.pathname === "/api/model-pack" && req.method === "GET") {
    const stored = readJsonFile(MODEL_PACK_FILE, null);
    const validation = stored ? validateModelPack(stored) : { ok: false, error: "model pack not found" };
    return send(res, 200, { ok: true, exists: validation.ok, modelPack: validation.ok ? stored : null, error: stored && !validation.ok ? validation.error : undefined });
  }
  if (url.pathname === "/api/model-pack" && req.method === "POST") {
    const body = await readJson(req);
    const modelPack = body.modelPack || body;
    const validation = validateModelPack(modelPack);
    if (!validation.ok) return send(res, 400, validation);
    writeJsonFile(MODEL_PACK_FILE, modelPack);
    appendAudit({ type: "model_pack_write", source: "dashboard", modelVersion: modelPack.model_version || modelPack.modelVersion || "" });
    return send(res, 200, { ok: true, modelPack });
  }
  if (url.pathname === "/api/research-agent" && req.method === "GET") {
    const stored = readJsonFile(RESEARCH_AGENT_FILE, null);
    const validation = stored ? validateResearchAgent(stored) : { ok: false, error: "research agent result not found" };
    return send(res, 200, { ok: true, exists: validation.ok, result: validation.ok ? stored : null, error: stored && !validation.ok ? validation.error : undefined });
  }
  if (url.pathname === "/api/market-bars" && req.method === "GET") {
    const market = validMarketBars(readJsonFile(MARKET_BARS_FILE, null));
    return send(res, 200, { ok: true, exists: Boolean(market), market });
  }
  if (url.pathname === "/api/execution-history" && req.method === "GET") {
    return send(res, 200, { ok: true, ...executionHistory() });
  }
  if (url.pathname === "/api/research-snapshot" && req.method === "GET") {
    const snapshot = readJsonFile(RESEARCH_FILE, null);
    return send(res, 200, { ok: true, exists: Boolean(snapshot), snapshot });
  }
  if (url.pathname === "/api/research-snapshot" && req.method === "POST") {
    const body = await readJson(req);
    const snapshot = body.snapshot || body;
    writeJsonFile(RESEARCH_FILE, snapshot);
    appendAudit({ type: "research_snapshot_write", source: "dashboard", researchVersion: snapshot.research_version || "" });
    return send(res, 200, { ok: true, snapshot });
  }
  if (url.pathname === "/api/research-refresh" && req.method === "POST") {
    const body = await readJson(req);
    const base = body.snapshot || readJsonFile(RESEARCH_FILE, { schema_version: 1, created_at: new Date().toISOString(), research_version: "ai-research-v1", symbols: {} });
    const withNews = await attachNews(base, body.symbols);
    const snapshot = await attachAiResearch(withNews, body.symbols);
    writeJsonFile(RESEARCH_FILE, snapshot);
    appendAudit({ type: "research_refresh", source: "dashboard", symbols: Object.keys(snapshot.symbols || {}).length });
    return send(res, 200, { ok: true, snapshot });
  }
  if (url.pathname === "/api/ai-research" && req.method === "POST") {
    const body = await readJson(req);
    const base = body.snapshot || readJsonFile(RESEARCH_FILE, { schema_version: 1, created_at: new Date().toISOString(), research_version: "ai-research-v1", symbols: {} });
    const snapshot = await attachAiResearch(base, body.symbols);
    writeJsonFile(RESEARCH_FILE, snapshot);
    appendAudit({ type: "ai_research", source: "dashboard", enabled: Boolean(OPENAI_API_KEY), symbols: Object.keys(snapshot.symbols || {}).length });
    return send(res, 200, { ok: true, openAiEnabled: Boolean(OPENAI_API_KEY), snapshot });
  }
  return send(res, 404, { ok: false, error: "unknown api route" });
}

function serveStatic(req, res, url) {
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.resolve(ROOT, `.${requested}`);
  if (!filePath.startsWith(ROOT)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
  fs.readFile(filePath, (error, data) => {
    if (error) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    send(res, 200, data, MIME[path.extname(filePath)] || "application/octet-stream");
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const trust = validateLocalRequest(req);
    if (!trust.ok) return send(res, 403, trust);
    if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { ok: false, error: "method not allowed" });
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (error) {
    return send(res, 500, { ok: false, error: error.message });
  }
});

if (require.main === module) {
  if (process.argv.includes("--refresh-agent-news")) {
    refreshAgentNews()
      .then((result) => console.log(`News gate: ${result.symbols} candidate(s) ${JSON.stringify(result.actions)}`))
      .catch((error) => {
        console.error(`News gate unavailable: ${error.message}`);
        process.exitCode = 1;
      });
  } else {
    server.listen(PORT, HOST, () => {
      console.log(`Stock Performance Analyzer: http://${HOST}:${PORT}`);
    });
  }
}

module.exports = { NEWS_TERMS, validateLocalRequest, validateModelPack, validateResearchAgent, parseRssItems, filterRelevantNews, newsSentiment, mergeNews, conservativeAiAction, agentNewsSnapshot, executionHistory, validMarketBars };
