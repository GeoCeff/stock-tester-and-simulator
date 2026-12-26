const assert = require("node:assert/strict");
const { getWatchlistRows } = require("./app.js");

const symbols = (metrics, options) => getWatchlistRows(metrics, options).rows.map((m) => m.symbol);
const values = {
  ZERO: 0, POS: 1, NEG: -1, ALSO: "0",
  VOID: undefined, NULL: null, EMPTY: "", SPACE: "  ", BAD: "x",
  NAN: NaN, INF: Infinity, MINF: -Infinity
};
const missing = ["BAD", "EMPTY", "INF", "MINF", "NAN", "NULL", "SPACE", "VOID"];
for (const key of ["price", "ret1", "ret5", "ret20", "ret60", "relative20", "vol20", "liquidity", "trend", "score"]) {
  const metrics = Object.entries(values).map(([symbol, value]) => ({ symbol, [key]: value }));
  for (const dir of ["asc", "desc"]) {
    const valid = dir === "asc" ? ["NEG", "ALSO", "ZERO", "POS"] : ["POS", "ALSO", "ZERO", "NEG"];
    assert.deepEqual(symbols(metrics, { sort: { key, dir } }), [...valid, ...missing], key + " " + dir);
    assert.deepEqual(symbols(metrics, {
      view: "PINNED", pinnedSymbols: ["SPACE", "POS", "ZERO", "VOID"], query: "o", sort: { key, dir }
    }), dir === "asc" ? ["ZERO", "POS", "VOID"] : ["POS", "ZERO", "VOID"]);
  }
}

const rows = [{ symbol: "C" }, { symbol: "B" }, { symbol: "D" }, { symbol: "A" }];
const setupForSymbol = (symbol) => ({ A: { status: "PASS" }, B: { status: "REDUCE" }, C: { status: "REJECT" } })[symbol];
for (const dir of ["asc", "desc"]) {
  assert.deepEqual(symbols(rows, { sort: { key: "setup", dir }, setupForSymbol }),
    dir === "asc" ? ["C", "B", "A", "D"] : ["A", "B", "C", "D"]);
  assert.deepEqual(symbols(rows, { sort: { key: "myRank", dir }, rank: {} }), ["A", "B", "C", "D"]);
}
console.log("Watchlist sort checks passed.");
