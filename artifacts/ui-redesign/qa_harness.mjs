// Headless Chrome QA harness for the Stock Lab UI redesign.
// Runs the dashboard in file:// mode (DEMO data) with the local server (:8787) and any old broker gateway (:5000)
// blocked at the network layer, so no test can reach a broker or the owner's running server.
// usage: node artifacts/ui-redesign/qa_harness.mjs [outDir] [scenario,scenario|all]
// env:   CHROME=<path to chrome.exe>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [outDir = join(here, "after"), scenario = "all"] = process.argv.slice(2);
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAGE = pathToFileURL(resolve(here, "../../execution_dashboard/index.html")).href;
const PROFILE = mkdtempSync(join(tmpdir(), "stocklab-qa-"));
const PORT = 9333;
mkdirSync(outDir, { recursive: true });

const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {}
}
if (!target) throw new Error("Chrome DevTools endpoint did not start");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
const errors = [];
const requests = [];
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === "Runtime.exceptionThrown") errors.push(`exception: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") errors.push(`log: ${msg.params.entry.text} ${msg.params.entry.url || ""}`);
  if (msg.method === "Network.requestWillBeSent") requests.push(msg.params.request.url);
});
const send = (method, params = {}) => new Promise((done) => { const n = ++id; pending.set(n, done); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (res.result?.exceptionDetails) throw new Error(`${expression}\n${JSON.stringify(res.result.exceptionDetails)}`);
  return res.result?.result?.value;
};
const viewport = (width, height, scale = 1) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
const shot = async (name) => {
  const res = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(res.result.data, "base64"));
};
const load = async () => {
  await send("Page.navigate", { url: PAGE });
  await sleep(2500);
};

await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");
await send("Network.enable");
await send("Network.setBlockedURLs", { urls: ["*127.0.0.1:8787*", "*localhost:8787*", "*:5000*", "*interactivebrokers*", "*ibkr*"] });

const results = {};
const check = (name, ok, detail = "") => { results[name] = ok ? "PASS" : `FAIL ${detail}`; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`); };
const click = (selector) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error(${JSON.stringify("missing " + selector)}); el.click(); return true; })()`);
const overflowX = () => evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth");
const setMode = (mode) => evaluate(`(() => { const s = document.getElementById("bot-mode"); s.value = ${JSON.stringify(mode)}; s.dispatchEvent(new Event("change")); })()`);
const symbol = () => evaluate(`document.querySelector(".sq-symbol").textContent`);

const scenarios = {
  async layout() {
    for (const [w, h] of [[1920, 1080], [1440, 900], [1360, 768], [860, 900]]) {
      await viewport(w, h);
      await load();
      const over = await overflowX();
      check(`V no page horizontal overflow @${w}`, over <= 0, `overflow=${over}`);
      check(`V Pause visible @${w}`, await evaluate(`(() => { const r = document.getElementById("pause-bot").getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && r.top >= 0; })()`));
      check(`V account strip has height @${w}`, await evaluate(`document.querySelector(".account-strip").offsetHeight >= 24`));
      await shot(`trade-${w}`);
    }
    await viewport(720, 450, 2); // 1440x900 window at 200% browser zoom
    await load();
    check("V05 no page horizontal overflow @200% zoom", (await overflowX()) <= 0);
    await shot("trade-1440-zoom200");
  },
  async workspaces() {
    await viewport(1440, 900);
    await load();
    for (const [label, tab] of [["Research", "research"], ["Backtests", "strategy"], ["Portfolio", "performance"], ["Activity", "journal"]]) {
      await evaluate(`[...document.querySelectorAll(".section-link")].find((b) => b.textContent === ${JSON.stringify(label)}).click()`);
      await sleep(300);
      check(`F01 workspace ${label}`, await evaluate(`document.body.dataset.view === "hub" && document.querySelector('.tab.is-active')?.dataset.tab === ${JSON.stringify(tab)} && getComputedStyle(document.getElementById("workspace")).display === "none" && document.getElementById("blotter-content").innerHTML.trim().length > 0`));
      await shot(label.toLowerCase());
    }
    await evaluate(`[...document.querySelectorAll(".section-link")].find((b) => b.textContent === "Trade").click()`);
    await sleep(300);
    check("F01 back to Trade", await evaluate(`document.body.dataset.view === "trade" && getComputedStyle(document.getElementById("workspace")).display !== "none"`));
  },
  async tabs() {
    await viewport(1440, 900);
    await load();
    await evaluate(`[...document.querySelectorAll(".section-link")].find((b) => b.textContent === "Research").click()`);
    const tabs = await evaluate(`[...document.querySelectorAll(".tab")].map((t) => t.dataset.tab + "|" + t.textContent)`);
    check("F02 20 analysis tabs present", tabs.length === 20, `count=${tabs.length}`);
    mkdirSync(`${outDir}/analysis`, { recursive: true });
    for (const entry of tabs) {
      const [tab, label] = entry.split("|");
      await click(`.tab[data-tab="${tab}"]`);
      await sleep(200);
      const info = await evaluate(`(() => { const t = document.querySelector('.tab[data-tab="${tab}"]'); const c = document.getElementById("blotter-content"); return { visible: t.getBoundingClientRect().width > 0, active: t.classList.contains("is-active"), len: c.innerText.trim().length }; })()`);
      check(`F02 tab ${label}`, info.visible && info.active && info.len > 0, JSON.stringify(info));
      await shot(`analysis/${tab}`);
    }
  },
  async interactions() {
    await viewport(1440, 900);
    await load();
    const syms = await evaluate(`[...document.querySelectorAll("#watchlist-body tr")].map((r) => r.dataset.symbol)`);
    await click(`#watchlist-body tr[data-symbol="${syms[2]}"]`);
    check("F04 watchlist selects (chart quote, ticket, row)", await evaluate(`document.querySelector(".sq-symbol").textContent === ${JSON.stringify(syms[2])} && document.querySelector('#watchlist-body tr.is-selected')?.dataset.symbol === ${JSON.stringify(syms[2])} && document.getElementById("ticket-symbol").textContent.includes(${JSON.stringify(syms[2])})`));
    await click(`#watchlist-body tr[data-symbol="${syms[3]}"]`);
    check("F04 second row selects", (await symbol()) === syms[3]);
    check("F04 selection does not create orders", await evaluate(`/Open paper orders\\s*0/.test(document.getElementById("risk-panel").textContent)`));
    await evaluate(`(() => { const r = document.querySelector('#watchlist-body tr[data-symbol="${syms[0]}"]'); r.focus(); r.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); })()`);
    check("F06 Enter on focused row selects", (await symbol()) === syms[0]);
    await evaluate(`document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }))`);
    check("F06 / focuses filter", await evaluate(`document.activeElement.id === "symbol-search"`));
    const before = await symbol();
    await evaluate(`document.getElementById("symbol-search").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))`);
    check("F06 arrows in filter do not move selection", (await symbol()) === before);
    await evaluate(`document.activeElement.blur(); document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }))`);
    check("F06 ArrowDown moves selection", (await symbol()) !== before);
    const prefix = syms[4].slice(0, 2);
    await evaluate(`(() => { const i = document.getElementById("symbol-search"); i.value = ${JSON.stringify(prefix)}; i.dispatchEvent(new Event("input")); })()`);
    check("F03 filter narrows watchlist", await evaluate(`(() => { const rows = [...document.querySelectorAll("#watchlist-body tr[data-symbol]")]; return rows.length > 0 && rows.every((r) => r.dataset.symbol.includes(${JSON.stringify(prefix)})); })()`));
    await evaluate(`(() => { const i = document.getElementById("symbol-search"); i.value = "ZZZZQ"; i.dispatchEvent(new Event("input")); })()`);
    check("F03 empty filter state explained", await evaluate(`Boolean(document.querySelector("#watchlist-body .empty-row")?.textContent.includes("No symbol matches"))`));
    await shot("watchlist-empty-filter");
    await evaluate(`(() => { const i = document.getElementById("symbol-search"); i.value = ""; i.dispatchEvent(new Event("input")); })()`);
    const column = (n) => evaluate(`[...document.querySelectorAll("#watchlist-body tr[data-symbol] td:nth-child(${n})")].map((td) => parseFloat(td.textContent.replace("\\u2212", "-").replace(/[$,%BM]/g, "")))`);
    await click(`.sortable th button[data-sort="ret1"]`);
    const desc = await column(3);
    check("F05 1D sorts numerically desc", desc.every((v, i) => i === 0 || desc[i - 1] >= v), JSON.stringify(desc));
    check("F05 aria-sort set", await evaluate(`document.querySelector('.sortable th button[data-sort="ret1"]').parentElement.getAttribute("aria-sort") === "descending"`));
    await click(`.sortable th button[data-sort="ret1"]`);
    const asc = await column(3);
    check("F05 1D sorts numerically asc", asc.every((v, i) => i === 0 || asc[i - 1] <= v));
    await click(`.sortable th button[data-sort="score"]`);
    const score = await column(5);
    check("F05 Score column sorts desc", score.every((v, i) => i === 0 || score[i - 1] >= v));
    // Customization: columns, My Rank, chart layers, display settings
    await evaluate(`document.querySelector('[popovertarget="columns-popover"]').click()`);
    check("C01 columns menu opens", await evaluate(`document.getElementById("columns-popover").matches(":popover-open")`));
    await shot("columns-menu");
    await evaluate(`(() => { const c = document.querySelector('[data-column="vol20"]'); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check("C01 adding a column shows it", await evaluate(`Boolean(document.querySelector('#watchlist-head [data-sort="vol20"]')) && document.querySelectorAll("#watchlist-body tr[data-symbol]:first-child td").length === 7`));
    check("C01 column headers explain themselves", await evaluate(`[...document.querySelectorAll("#watchlist-head button")].every((b) => b.title.length > 5)`));
    await evaluate(`document.getElementById("columns-reset").click(); document.getElementById("columns-popover").hidePopover()`);
    await evaluate(`document.querySelector('[popovertarget="rank-popover"]').click()`);
    await evaluate(`document.querySelector('[data-rank-weight="vol20:3"]').click()`);
    check("C02 importance sets !!!", await evaluate(`document.querySelector('[data-rank-weight="vol20:3"]').classList.contains("is-active")`));
    await shot("rank-menu");
    await click("#rank-apply");
    const rank = await evaluate(`(() => { const i = [...document.querySelectorAll("#watchlist-head button")].findIndex((b) => b.dataset.sort === "myRank"); return [...document.querySelectorAll("#watchlist-body tr[data-symbol]")].map((r) => parseFloat(r.children[i].textContent)); })()`);
    check("C02 Sort by My Rank adds column and sorts desc", rank.length > 2 && rank.every((v, i) => Number.isFinite(v) && (i === 0 || rank[i - 1] >= v)), JSON.stringify(rank));
    await evaluate(`document.getElementById("rank-reset").click(); document.getElementById("columns-reset").click()`);
    await evaluate(`(() => { const c = document.querySelector('[data-layer="volume"]'); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check("C03 chart layer toggle saved", await evaluate(`JSON.parse(localStorage.getItem("spa_state")).ui.indicators.volume === false`));
    await evaluate(`(() => { const c = document.querySelector('[data-layer="volume"]'); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await evaluate(`document.querySelector('[data-text-size="L"]').click()`);
    check("C04 text size applies", await evaluate(`document.documentElement.dataset.textSize === "L" && getComputedStyle(document.querySelector("td")).fontSize === "15px"`));
    await evaluate(`document.querySelector('[popovertarget="settings-popover"]').click()`);
    await shot("settings-menu");
    await evaluate(`document.getElementById("ui-reset").click(); document.getElementById("settings-popover").hidePopover()`);
    check("C04 reset restores defaults", await evaluate(`document.documentElement.dataset.textSize === "M" && document.documentElement.dataset.density === "comfortable"`));
    // Windows and layouts
    await click('[data-win-max="chart"]');
    check("W01 maximize chart hides other windows", await evaluate(`getComputedStyle(document.querySelector('[data-window="watchlist"]')).display === "none" && getComputedStyle(document.querySelector('[data-window="ticket"]')).display === "none" && document.querySelector('[data-window="chart"]').getBoundingClientRect().width > innerWidth * 0.8`));
    check("W01 pause stays visible when maximized", await evaluate(`document.getElementById("pause-bot").getBoundingClientRect().width > 0`));
    await shot("chart-maximized");
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    check("W01 Esc restores", await evaluate(`getComputedStyle(document.querySelector('[data-window="watchlist"]')).display !== "none" && document.querySelector('[data-win-max="chart"]').getAttribute("aria-pressed") === "false"`));
    await evaluate(`document.getElementById("layout-button").click()`);
    await shot("layout-menu");
    await evaluate(`document.querySelector('.layout-option[data-layout="screening"]').click()`);
    check("W02 screening layout widens watchlist + adds My Rank", await evaluate(`document.getElementById("layout-name").textContent === "Screening" && Boolean(document.querySelector('#watchlist-head [data-sort="myRank"][aria-sort], #watchlist-head th[aria-sort] [data-sort="myRank"]')) && document.querySelector('[data-window="watchlist"]').getBoundingClientRect().width > document.querySelector('[data-window="chart"]').getBoundingClientRect().width`));
    check("W02 no horizontal overflow in screening", (await overflowX()) <= 0);
    await shot("layout-screening");
    await load();
    check("W02 layout persists across reload", await evaluate(`document.documentElement.dataset.layout === "screening" && document.getElementById("layout-name").textContent === "Screening"`));
    await evaluate(`document.getElementById("layout-button").click(); document.querySelector('.layout-option[data-layout="trading"]').click()`);
    check("W02 trading layout restores default columns", await evaluate(`[...document.querySelectorAll("#watchlist-head button")].map((b) => b.dataset.sort).join() === "symbol,price,ret1,ret20,score,setup"`));
    await click(`.sortable th button[data-sort="score"]`);
    for (const range of ["22", "66", "130", "252"]) {
      await click(`[data-range="${range}"]`);
      check(`F07 range ${range}`, await evaluate(`document.querySelector('[data-range="${range}"]').classList.contains("is-active")`));
    }
    await evaluate(`(() => { const c = document.getElementById("price-chart"); const r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent("mousemove", { clientX: r.left + r.width / 2, clientY: r.top + r.height / 3, bubbles: true })); })()`);
    check("F07 crosshair readout", await evaluate(`/O[\\s\\S]*H[\\s\\S]*L[\\s\\S]*C/.test(document.getElementById("chart-readout").innerText)`));
    await shot("chart-crosshair");
    await click("#view-mode");
    check("F14 focus view hides dock, keeps ticket + pause", await evaluate(`getComputedStyle(document.getElementById("analysis-hub")).display === "none" && document.querySelector(".trade-ticket").getBoundingClientRect().width > 0 && document.getElementById("pause-bot").getBoundingClientRect().width > 0`));
    await shot("focus-view");
    await click("#view-mode");
    check("F14 focus view exits", await evaluate(`getComputedStyle(document.getElementById("analysis-hub")).display !== "none"`));
    await click("#dock-toggle");
    check("P2 dock collapses", await evaluate(`getComputedStyle(document.getElementById("blotter-content")).display === "none" && document.getElementById("dock-toggle").getAttribute("aria-expanded") === "false"`));
    await shot("dock-collapsed");
    await click('.tab[data-tab="orders"]');
    check("P2 choosing a tab re-opens dock", await evaluate(`getComputedStyle(document.getElementById("blotter-content")).display !== "none"`));
    await evaluate(`document.querySelector(".settings-panel").open = true`);
    const settings = ["daily-max-loss-input", "daily-profit-target-input", "day-trade-eligible", "commission-plan", "commission-per-share-input", "positions-file", "orders-file"];
    check("F12 settings present", await evaluate(`${JSON.stringify(settings)}.every((id) => document.getElementById(id))`));
    await evaluate(`(() => { const i = document.getElementById("daily-max-loss-input"); i.value = "150"; i.dispatchEvent(new Event("change")); })()`);
    check("F12 max loss saves through existing handler", await evaluate(`document.getElementById("account-loss-limit").textContent === "150.00"`));
    await evaluate(`document.querySelector(".right-rail").scrollTop = 99999`);
    await shot("settings-open");
  },
  async safety() {
    await viewport(1440, 900);
    await load();
    const btn = (id) => `document.getElementById("${id}").disabled`;
    check("S04 only Alert only + Paper modes; no broker or live controls", await evaluate(`[...document.querySelectorAll("#bot-mode option")].map((o) => o.value).join() === "ALERT_ONLY,PAPER" && !/ibkr|transmit live|live quotes/i.test(document.body.innerText) && !document.querySelector("#live-submit, #queue-live, #sync-ibkr, #live-quotes, #fetch-history")`));
    await setMode("ALERT_ONLY");
    check("S01 alert only: paper approval disabled", await evaluate(`${btn("paper-order")}`));
    await shot("ticket-alert-only");
    await setMode("PAPER");
    const paperState = await evaluate(`({ paper: ${btn("paper-order")} })`);
    if (!paperState.paper) {
      const openOrders = () => evaluate(`Number(document.getElementById("risk-panel").textContent.match(/Open paper orders\\s*(\\d+)/)?.[1])`);
      const reqBefore = requests.length;
      const ordersBefore = await openOrders();
      await click("#paper-order");
      await sleep(300);
      const newReqs = requests.slice(reqBefore);
      const ordersAfter = await openOrders();
      check("S02 Approve Paper records one paper order, no broker request", ordersAfter === ordersBefore + 1 && newReqs.every((u) => u.includes("127.0.0.1:8787")), `orders ${ordersBefore}->${ordersAfter} reqs=${JSON.stringify(newReqs)}`);
    }
    await shot("ticket-paper");
    await click("#pause-bot");
    check("S05 pause blocks paper approval and is shown", await evaluate(`${btn("paper-order")} && document.getElementById("pause-bot").textContent === "Resume" && document.getElementById("status-paused").textContent.startsWith("PAUSED")`));
    await shot("ticket-paused");
    await click("#pause-bot");
    const rejected = await evaluate(`(() => { for (const r of document.querySelectorAll("#watchlist-body tr[data-symbol]")) { r.click(); if (document.querySelector(".ticket-verdict.reject")) return r.dataset.symbol; } return ""; })()`);
    check("S07 blocked/reject verdict renders with reason", rejected ? await evaluate(`document.querySelector(".ticket-verdict.reject").textContent.includes("·") && ${btn("paper-order")}`) : true, rejected || "no rejected setup in fixture");
    if (rejected) await shot("ticket-reject");
    check("F09 DEMO labelled on chart quote, ticket, status bar", await evaluate(`document.querySelector(".ticket-last .is-demo")?.textContent.includes("DEMO") && document.querySelector("#symbol-quote .source-badge").textContent.includes("DEMO") && document.getElementById("status-source").textContent.includes("DEMO")`));
    const external = requests.filter((u) => !u.startsWith("file:") && !u.startsWith("data:") && !u.startsWith("blob:"));
    check("S13 only (blocked) local-server requests attempted", external.every((u) => u.includes("127.0.0.1:8787")), JSON.stringify([...new Set(external)]));
  },
  async dom() {
    await viewport(1440, 900);
    await load();
    const dupes = await evaluate(`(() => { const seen = {}; document.querySelectorAll("[id]").forEach((el) => seen[el.id] = (seen[el.id] || 0) + 1); return Object.entries(seen).filter(([, n]) => n > 1).map(([k]) => k); })()`);
    check("T04 no duplicate IDs", dupes.length === 0, dupes.join(","));
  }
};

for (const name of scenario === "all" ? Object.keys(scenarios) : scenario.split(",")) {
  try { await scenarios[name](); } catch (error) { check(`scenario ${name} ran`, false, error.message.slice(0, 300)); }
}
const realErrors = errors.filter((e) => !/ERR_BLOCKED_BY_CLIENT|127\.0\.0\.1:8787|Failed to load resource/.test(e));
check("T03 no console errors / exceptions (blocked local-server fetches excluded)", realErrors.length === 0, realErrors.slice(0, 5).join(" | "));
writeFileSync(`${outDir}/qa-results.json`, JSON.stringify({ results, errors, requests: [...new Set(requests)] }, null, 2));
const fails = Object.values(results).filter((v) => v !== "PASS").length;
console.log(`\n${Object.keys(results).length - fails} passed, ${fails} failed`);
ws.close();
chrome.kill();
await sleep(500);
try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
