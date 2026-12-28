const assert = require("node:assert/strict");
const { getWatchlistRows } = require("./app.js");

const metrics = Object.freeze([
  { symbol: "AX", sector: " Tech ", price: null },
  { symbol: "BX", sector: "Tech", price: 0 },
  { symbol: "CX", sector: "Energy", price: 4 },
  { symbol: "BY", sector: "Tech", price: 7 },
  { symbol: "AA", sector: null },
  { symbol: "AB", sector: "  " },
  { symbol: "AC", sector: "Imported" },
  { symbol: "AD", sector: "Unknown" },
  { symbol: "AE" }
].map(Object.freeze));
const pinnedSymbols = new Set(["CX", "AX", "BY", "OUT"]);
const base = getWatchlistRows(metrics, { pinnedSymbols });
const options = { sector: "Tech", query: "x", pinnedSymbols };
const symbols = (result) => result.rows.map((m) => m.symbol);
for (const dir of ["asc", "desc"]) {
  const filtered = getWatchlistRows(metrics, { ...options, sort: { key: "price", dir } });
  assert.deepEqual(symbols(filtered), ["BX", "AX"]);
  assert.deepEqual(filtered.sectors, ["Energy", "Tech", "Unknown"]);
  assert.equal(filtered.allMatchCount, 2);
  assert.equal(filtered.pinnedMatchCount, 1);
  assert.equal(filtered.pinnedCount, 3);
  assert.equal(filtered.missingPinnedCount, 1);
  assert.deepEqual(filtered.ranks, base.ranks);
}
const pinned = { ...options, view: "PINNED" };
assert.deepEqual(symbols(getWatchlistRows(metrics, pinned)), ["AX"]);
const empty = getWatchlistRows(metrics, { ...pinned, query: "BX" });
assert.equal(empty.rows.length, 0);
assert.equal(empty.allMatchCount, 1);
assert.deepEqual(symbols(getWatchlistRows(metrics, { sector: "Unknown" })), ["AA", "AB", "AC", "AD", "AE"]);
assert.deepEqual(symbols(getWatchlistRows(metrics, { ...pinned, sector: "" })), ["AX", "CX"]);
const refreshed = getWatchlistRows([metrics[2]], pinned);
assert.equal(refreshed.sector, "");
assert.deepEqual(symbols(refreshed), ["CX"]);
assert.deepEqual(getWatchlistRows([], pinned).sectors, []);
assert.deepEqual([...pinnedSymbols], ["CX", "AX", "BY", "OUT"]);
console.log("Watchlist sector checks passed.");
