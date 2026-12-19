"use strict";

function dollarPreview(budget, bid, ask, fees) {
  if (![budget, bid, ask, fees].every(Number.isFinite) ||
      budget <= 0 || bid <= 0 || ask < bid || fees < 0) return null;
  const shares = Math.floor(budget / ask * 1e6) / 1e6;
  if (!Number.isFinite(shares) || shares <= 0) return null;
  const spread = shares * (ask - bid);
  const breakEven = ask + fees / shares;
  if (![spread, breakEven].every(Number.isFinite)) return null;
  return { shares, value: shares * ask, spread, breakEven, drag: spread + fees };
}

if (typeof module !== "undefined") module.exports = dollarPreview;

if (typeof document !== "undefined") {
  const preview = document.getElementById("dollar-preview");
  const inputs = [...preview.querySelectorAll("input")];
  const status = preview.querySelector("p[role=status]");
  const outputs = [...preview.querySelectorAll("output")];
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  function renderPreview() {
    const result = dollarPreview(...inputs.map(input => input.valueAsNumber));
    status.textContent = result ? "" : "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.";
    const values = result ? [
      result.shares.toFixed(6),
      money.format(result.value),
      money.format(result.spread),
      money.format(result.drag),
      money.format(Math.ceil((result.breakEven - 1e-10) * 100) / 100)
    ] : outputs.map(() => "—");
    outputs.forEach((output, index) => { output.textContent = values[index]; });
  }
  preview.addEventListener("input", renderPreview);
  renderPreview();
}
