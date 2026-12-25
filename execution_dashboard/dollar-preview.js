"use strict";

function isPositiveFinite(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeFinite(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function priceEpsilon(value) {
  return Math.max(1e-12, Math.abs(value) * 1e-12);
}

function ceilToCent(price) {
  if (!Number.isFinite(price)) return NaN;
  const eps = priceEpsilon(price);
  return Math.ceil((price - eps) * 100) / 100;
}

function computeShares(budget, ask) {
  let shares = Math.floor((budget / ask) * 1e6) / 1e6;
  if (!Number.isFinite(shares) || shares <= 0) return 0;
  if (shares * ask > budget) {
    shares = Math.round(shares * 1e6 - 1) / 1e6;
    if (!Number.isFinite(shares) || shares <= 0) return 0;
  }
  return shares;
}

function dollarPreview(budget, bid, ask, fees) {
  if (!isPositiveFinite(budget) || !isPositiveFinite(bid) ||
      !isPositiveFinite(ask) || !isNonNegativeFinite(fees) || ask < bid) return null;
  const shares = computeShares(budget, ask);
  if (shares <= 0) return null;
  const value = shares * ask;
  const spread = shares * (ask - bid);
  const drag = spread + fees;
  const breakEven = ask + fees / shares;
  if (![value, spread, drag, breakEven].every(Number.isFinite) || value <= 0) return null;
  return { shares, value, spread, breakEven, drag };
}

function evaluateExit(basic, exitBid) {
  if (exitBid === undefined || exitBid === null ||
      (typeof exitBid === "string" && exitBid.trim() === "")) {
    return { status: "empty" };
  }
  if (!isPositiveFinite(exitBid)) {
    return { status: "invalid", error: "Hypothetical exit bid must be a positive number." };
  }
  if (!basic) {
    return { status: "ok", price: exitBid };
  }
  const netPnl = basic.shares * (exitBid - basic.ask) - basic.fees;
  const netPnlPct = (netPnl / basic.value) * 100;
  if (!Number.isFinite(netPnl) || !Number.isFinite(netPnlPct)) {
    return { status: "invalid", error: "Hypothetical exit bid is out of range." };
  }
  return { status: "ok", price: exitBid, netPnl, netPnlPct };
}

function evaluateDollarPreview(budget, bid, ask, fees, exitBid) {
  const exitCheck = evaluateExit(null, exitBid);
  const budgetMissing = budget === undefined || budget === null || budget === "";
  const bidMissing = bid === undefined || bid === null || bid === "";
  const askMissing = ask === undefined || ask === null || ask === "";
  const feesMissing = fees === undefined || fees === null || fees === "";

  if (!budgetMissing && !isPositiveFinite(budget)) {
    return {
      ok: false,
      errorCode: "invalid_input",
      errorMessage: "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.",
      exit: exitCheck
    };
  }
  if (!feesMissing && !isNonNegativeFinite(fees)) {
    return {
      ok: false,
      errorCode: "invalid_input",
      errorMessage: "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.",
      exit: exitCheck
    };
  }
  if ((!bidMissing && !isPositiveFinite(bid)) || (!askMissing && !isPositiveFinite(ask))) {
    return {
      ok: false,
      errorCode: "invalid_input",
      errorMessage: "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.",
      exit: exitCheck
    };
  }
  if (budgetMissing || feesMissing || bidMissing || askMissing) {
    return {
      ok: false,
      errorCode: bidMissing || askMissing ? "missing_quote" : "invalid_input",
      errorMessage: bidMissing || askMissing
        ? "Enter bid and ask quotes manually (Stock Lab does not infer current prices)."
        : "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.",
      exit: exitCheck
    };
  }
  if (ask < bid) {
    return {
      ok: false,
      errorCode: "crossed_quote",
      errorMessage: "Invalid quotes: ask must be at least bid.",
      exit: exitCheck
    };
  }

  const shares = computeShares(budget, ask);
  if (shares <= 0) {
    return {
      ok: false,
      errorCode: "below_min_share",
      errorMessage: "Budget is too small for at least 0.000001 shares at this ask price.",
      exit: exitCheck
    };
  }

  const value = shares * ask;
  const spread = shares * (ask - bid);
  const drag = spread + fees;
  const dragPctOfCost = (drag / value) * 100;
  const breakEven = ask + fees / shares;
  const breakEvenCeil = ceilToCent(breakEven);
  const breakEvenPctFromBid = ((breakEven - bid) / bid) * 100;
  const breakEvenPctFromAsk = ((breakEven - ask) / ask) * 100;
  const breakEvenCeilPctFromBid = ((breakEvenCeil - bid) / bid) * 100;

  if (![value, spread, drag, dragPctOfCost, breakEven, breakEvenCeil,
        breakEvenPctFromBid, breakEvenPctFromAsk, breakEvenCeilPctFromBid].every(Number.isFinite) ||
      value <= 0) {
    return {
      ok: false,
      errorCode: "invalid_input",
      errorMessage: "Enter a positive budget, bid and ask (ask at least bid), and nonnegative fees.",
      exit: exitCheck
    };
  }

  const basic = { shares, value, ask, fees };
  return {
    ok: true,
    shares,
    value,
    spread,
    fees,
    drag,
    dragPctOfCost,
    breakEven,
    breakEvenCeil,
    breakEvenPctFromBid,
    breakEvenPctFromAsk,
    breakEvenCeilPctFromBid,
    exit: evaluateExit(basic, exitBid)
  };
}

const money2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money4 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 4 });
const money6 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 6, maximumFractionDigits: 6 });

function formatUnsignedMoney(value, scale = 1) {
  if (!Number.isFinite(value)) return "—";
  const eps = 1e-10 * Math.max(1, Math.abs(scale));
  if (value <= eps) return "$0.00";
  if (value >= 0.005) return money2.format(value);
  if (value >= 0.00005) return money4.format(value);
  return "<$0.0001";
}

function formatSignedMoney(value, scale = 1) {
  if (!Number.isFinite(value)) return "—";
  const eps = 1e-10 * Math.max(1, Math.abs(scale));
  if (Math.abs(value) <= eps) return "$0.00";
  const sign = value < 0 ? "-" : "+";
  const abs = Math.abs(value);
  if (abs >= 0.005) return sign + money2.format(abs);
  if (abs >= 0.00005) return sign + money4.format(abs);
  return `${sign}<$0.0001`;
}

function formatExactPrice(value) {
  if (!Number.isFinite(value)) return "—";
  const eps = priceEpsilon(value);
  const floorCent = Math.floor((value + eps) * 100) / 100;
  const ceilCent = ceilToCent(value);
  if (Math.abs(value - floorCent) <= eps) return money2.format(floorCent);
  if (Math.abs(value - ceilCent) <= eps) return money2.format(ceilCent);
  const p4 = Math.round(value * 1e4) / 1e4;
  if (p4 > floorCent + eps && p4 < ceilCent - eps) return money4.format(value);
  const p6 = Math.round(value * 1e6) / 1e6;
  if (p6 > floorCent + eps && p6 < ceilCent - eps) return money6.format(value);
  if (value - floorCent <= ceilCent - value) return `>${money2.format(floorCent)}`;
  return `<${money2.format(ceilCent)}`;
}

function formatPercent(value, { signed = false, scale = 1 } = {}) {
  if (!Number.isFinite(value)) return "—";
  const eps = 1e-10 * Math.max(1, Math.abs(scale));
  if (Math.abs(value) <= eps) return "0.00%";
  const sign = value < 0 ? "-" : (signed ? "+" : "");
  const abs = Math.abs(value);
  if (abs >= 0.005) return `${sign}${abs.toFixed(2)}%`;
  if (abs >= 0.00005) return `${sign}${abs.toFixed(4)}%`;
  return `${sign}<0.0001%`;
}

dollarPreview.ceilToCent = ceilToCent;
dollarPreview.evaluate = evaluateDollarPreview;
dollarPreview.format = {
  unsignedMoney: formatUnsignedMoney,
  signedMoney: formatSignedMoney,
  exactPrice: formatExactPrice,
  percent: formatPercent
};

if (typeof module !== "undefined") module.exports = dollarPreview;

if (typeof document !== "undefined") {
  const preview = document.getElementById("dollar-preview");
  if (preview) {
    const field = (name) => preview.querySelector(`input[data-field="${name}"]`);
    const output = (name) => preview.querySelector(`output[data-output="${name}"]`);
    const budgetInput = field("budget");
    const bidInput = field("bid");
    const askInput = field("ask");
    const feesInput = field("fees");
    const exitInput = field("exitBid");
    const status = preview.querySelector("#dp-status");
    const exitStatus = preview.querySelector("#dp-exit-status");

    const out = {
      shares: output("shares"),
      value: output("value"),
      spread: output("spread"),
      drag: output("drag"),
      dragPct: output("dragPct"),
      breakEvenExact: output("breakEvenExact"),
      breakEvenPctBid: output("breakEvenPctBid"),
      breakEvenPctAsk: output("breakEvenPctAsk"),
      breakEvenCeil: output("breakEvenCeil"),
      breakEvenCeilPctBid: output("breakEvenCeilPctBid"),
      exitPnl: output("exitPnl"),
      exitPnlPct: output("exitPnlPct")
    };

    function readNumber(input) {
      if (input.validity && input.validity.badInput) return NaN;
      if (input.value.trim() === "") return null;
      return input.valueAsNumber;
    }

    function setInvalid(input, invalid) {
      if (!input) return;
      if (invalid) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }

    function setTone(el, value, scale = 1) {
      if (!el) return;
      el.classList.remove("positive", "negative");
      if (!Number.isFinite(value)) return;
      const eps = 1e-10 * Math.max(1, Math.abs(scale));
      if (value > eps) el.classList.add("positive");
      else if (value < -eps) el.classList.add("negative");
    }

    function clearOutputs(keys) {
      keys.forEach((key) => {
        if (!out[key]) return;
        out[key].textContent = "—";
        out[key].classList.remove("positive", "negative");
      });
    }

    function renderPreview() {
      const budget = readNumber(budgetInput);
      const bid = readNumber(bidInput);
      const ask = readNumber(askInput);
      const fees = readNumber(feesInput);
      const exitBid = readNumber(exitInput);
      const result = evaluateDollarPreview(budget, bid, ask, fees, exitBid);

      const crossed = isPositiveFinite(bid) && isPositiveFinite(ask) && ask < bid;
      setInvalid(budgetInput, budget === null ? false : !isPositiveFinite(budget));
      setInvalid(bidInput, (bid !== null && !isPositiveFinite(bid)) || crossed);
      setInvalid(askInput, (ask !== null && !isPositiveFinite(ask)) || crossed);
      setInvalid(feesInput, fees === null ? false : !isNonNegativeFinite(fees));
      setInvalid(exitInput, result.exit && result.exit.status === "invalid");

      if (!result.ok) {
        const isIncomplete = result.errorCode === "missing_quote";
        preview.dataset.state = isIncomplete ? "incomplete" : "invalid";
        status.textContent = result.errorMessage;
        status.classList.toggle("is-invalid", !isIncomplete);
        status.classList.toggle("is-incomplete", isIncomplete);
        clearOutputs(Object.keys(out));

        if (result.exit && result.exit.status === "invalid") {
          preview.dataset.exitState = "invalid";
          exitStatus.textContent = result.exit.error;
          exitStatus.classList.add("is-invalid");
        } else {
          preview.dataset.exitState = result.exit && result.exit.status === "ok" ? "waiting" : "empty";
          exitStatus.textContent = "";
          exitStatus.classList.remove("is-invalid");
        }
        return;
      }

      preview.dataset.state = "valid";
      status.textContent = "";
      status.classList.remove("is-invalid", "is-incomplete");

      out.shares.textContent = result.shares.toFixed(6);
      out.value.textContent = formatUnsignedMoney(result.value, result.value);
      out.spread.textContent = formatUnsignedMoney(result.spread, result.value);
      out.drag.textContent = formatUnsignedMoney(result.drag, result.value);
      out.dragPct.textContent = formatPercent(result.dragPctOfCost, { scale: result.value });
      out.breakEvenExact.textContent = formatExactPrice(result.breakEven);
      out.breakEvenPctBid.textContent = formatPercent(result.breakEvenPctFromBid, { signed: true });
      out.breakEvenPctAsk.textContent = formatPercent(result.breakEvenPctFromAsk, { signed: true });
      out.breakEvenCeil.textContent = money2.format(result.breakEvenCeil);
      out.breakEvenCeilPctBid.textContent = formatPercent(result.breakEvenCeilPctFromBid, { signed: true });

      if (result.exit.status === "ok") {
        preview.dataset.exitState = "valid";
        exitStatus.textContent = "";
        exitStatus.classList.remove("is-invalid");
        out.exitPnl.textContent = formatSignedMoney(result.exit.netPnl, result.value);
        out.exitPnlPct.textContent = formatPercent(result.exit.netPnlPct, { signed: true });
        setTone(out.exitPnl, result.exit.netPnl, result.value);
        setTone(out.exitPnlPct, result.exit.netPnlPct, result.value);
      } else if (result.exit.status === "invalid") {
        preview.dataset.exitState = "invalid";
        exitStatus.textContent = `${result.exit.error} Basic estimates above are unaffected.`;
        exitStatus.classList.add("is-invalid");
        clearOutputs(["exitPnl", "exitPnlPct"]);
      } else {
        preview.dataset.exitState = "empty";
        exitStatus.textContent = "";
        exitStatus.classList.remove("is-invalid");
        clearOutputs(["exitPnl", "exitPnlPct"]);
      }
    }

    preview.addEventListener("input", renderPreview);
    preview.addEventListener("change", renderPreview);
    renderPreview();
  }
}
