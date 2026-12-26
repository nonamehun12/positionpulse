import { niceAxis, formatMoney, formatCompact } from "/engine/axis.js";
import { FALLBACK_FX, IBKR_FEE_TIERS, TICKER_CATALOG, createCustomTicker } from "/engine/catalog.js";
import { calculatePosition } from "/engine/sizer.js";
import { scoreSetup } from "/engine/scorer.js";
import {
  SAMPLE_TRADES,
  summarizeJournal,
  estimateWinRateFromJournal,
  summarizePortfolio,
  tradesToCsv,
  parseTradesCsv,
} from "/engine/journal.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const STORAGE_KEY = "positionpulse_trades_v3";
const TODAY_ISO = new Date().toISOString().slice(0, 10);

const state = {
  homeCurrency: "HUF",
  fxRates: { ...FALLBACK_FX },
  fxSource: "fallback",
  quoteSource: "fallback",
  sectorSource: "fallback",
  isCustom: false,
  ticker: { ...TICKER_CATALOG.NVDA },
  watchlistCatalog: Object.fromEntries(Object.entries(TICKER_CATALOG).map(([k, v]) => [k, { ...v }])),
  side: "LONG",
  simEarningsTrap: false,
  lastBacktest: null,
  trades: loadTrades(),
};

function parseNonNeg(raw, fallback) {
  if (raw === "" || raw === null || raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function themeColors() {
  const cs = getComputedStyle(document.documentElement);
  const g = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  return {
    rail: g("--svg-rail", "#1e293b"),
    grid: g("--svg-grid", "#22324d"),
    axis: g("--svg-axis", "#94a3b8"),
    zero: g("--svg-zero", "#64748b"),
    dotStroke: g("--svg-dot-stroke", "#0b1220"),
    purple: g("--svg-purple", "#a78bfa"),
    accent: g("--accent", "#38bdf8"),
    green: g("--green", "#10b981"),
    amber: g("--amber", "#f59e0b"),
    red: g("--red", "#fb7185"),
  };
}

function loadTrades() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // storage disabled — fall back to sample trades
  }
  return SAMPLE_TRADES.map((t) => ({ ...t }));
}

function saveTrades() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.trades));
  } catch {
    // ignore quota/private-mode errors
  }
}

function clearNode(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== undefined) node.textContent = String(text);
  return node;
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

function readSizerInputs() {
  return {
    side: state.side,
    homeCurrency: state.homeCurrency,
    fxRate: Number(document.getElementById("fxRateInput").value),
    accountEquityHome: Number(document.getElementById("accountEquity").value),
    riskPct: Number(document.getElementById("riskPct").value),
    entryUsd: Number(document.getElementById("entryUsd").value),
    stopUsd: Number(document.getElementById("stopUsd").value),
    targetUsd: Number(document.getElementById("targetUsd").value),
    commissionUsd: Number(document.getElementById("commissionUsd").value),
    fxSpreadBps: Number(document.getElementById("fxSpreadBps").value),
    winRatePct: Number(document.getElementById("winRatePct").value),
    beta: state.ticker.beta,
    atrPct: state.ticker.atrPct,
    daysToEarnings: Number(document.getElementById("daysToEarningsInput").value),
  };
}

function applyAutoLevels(ticker) {
  const p = ticker.price;
  const stopDist = Math.max(0.03, (ticker.atrPct * 1.9) / 100);
  document.getElementById("entryUsd").value = p.toFixed(2);
  if (state.side === "LONG") {
    document.getElementById("stopUsd").value = (p * (1 - stopDist)).toFixed(2);
    const tgt = Math.max(ticker.analystTarget, p * (1 + stopDist * 2.5));
    document.getElementById("targetUsd").value = tgt.toFixed(2);
  } else {
    document.getElementById("stopUsd").value = (p * (1 + stopDist)).toFixed(2);
    document.getElementById("targetUsd").value = (p * (1 - stopDist * 2.5)).toFixed(2);
  }
  document.getElementById("daysToEarningsInput").value = String(state.simEarningsTrap ? 3 : ticker.daysToEarnings);
  document.getElementById("autoEarningsTag").textContent = state.simEarningsTrap ? "Stress: 3d" : `Auto: ${ticker.daysToEarnings}d`;
  document.getElementById("btTicker").value = ticker.symbol;
}

function syncAutoWinRate() {
  const autoBox = document.getElementById("winRateAutoToggle");
  if (!autoBox.checked) return;
  const est = estimateWinRateFromJournal(state.trades, state.homeCurrency, state.fxRates);
  document.getElementById("winRatePct").value = String(est.autoWinRatePct);
}

function renderPortfolioBar(inputs) {
  const curr = state.homeCurrency;
  const port = summarizePortfolio(inputs.accountEquityHome, state.trades, curr, state.fxRates);
  const fx = Math.max(0.0001, inputs.fxRate || 1);
  document.getElementById("portNetLiqVal").textContent = formatMoney(port.netLiquidationHome, curr);
  const usdEq = formatMoney(port.netLiquidationHome / fx, "USD");
  if (port.count === 0) {
    document.getElementById("portNetLiqUsd").textContent =
      curr === "USD" ? "100% Cash · 0 logged trades" : `100% Cash (${usdEq} USD equiv. · edit Starting Cash left)`;
  } else {
    document.getElementById("portNetLiqUsd").textContent =
      curr === "USD"
        ? `Cash ${formatMoney(port.startingEquityHome, "USD")} + Realized P&L`
        : `≈ ${usdEq} USD equiv. · Start Cash ${formatCompact(port.startingEquityHome, curr)}`;
  }

  const pnlNode = document.getElementById("portTotalPnlVal");
  pnlNode.textContent = `${port.totalNetPnlHome >= 0 ? "+" : ""}${formatMoney(port.totalNetPnlHome, curr)}`;
  pnlNode.className = port.totalNetPnlHome >= 0 ? "pbar-val pos" : "pbar-val neg";
  document.getElementById("portReturnPct").textContent =
    `${port.portfolioReturnPct >= 0 ? "+" : ""}${port.portfolioReturnPct.toFixed(2)}% realized on ${port.count} trade(s)`;

  document.getElementById("portDecompVal").textContent =
    `Stock ${port.totalStockPnlHome >= 0 ? "+" : ""}${formatCompact(port.totalStockPnlHome, curr)} · FX ${port.totalFxPnlHome >= 0 ? "+" : ""}${formatCompact(port.totalFxPnlHome, curr)} · Fees -${formatCompact(port.totalFeesHome, curr)}`;
  document.getElementById("portWinPfVal").textContent =
    `Journal Win Rate ${port.winRatePct.toFixed(0)}% · Profit Factor ${port.profitFactor.toFixed(2)}`;
}

async function refreshWatchlistLive() {
  try {
    const res = await fetch("/api/market?watchlist=1");
    if (!res.ok) return;
    const data = await res.json();
    if (data?.ok && data.tickers) {
      state.watchlistCatalog = data.tickers;
      renderWatchlist(readSizerInputs());
    }
  } catch {
    // keep verified Dec 2026 baseline catalog
  }
}

async function fetchHistoricalFxForDate(dateStr, curr) {
  if (curr === "USD") return 1.0;
  const safeDate = dateStr && dateStr <= TODAY_ISO ? dateStr : TODAY_ISO;
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${encodeURIComponent(safeDate)}?from=USD&to=${encodeURIComponent(curr)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rate = Number(data?.rates?.[curr]);
    if (Number.isFinite(rate) && rate > 0) return rate;
  } catch {
    // fall back to current live/cached rate
  }
  return state.fxRates[curr] || 1;
}

async function fetchMarketData(symbol, base) {
  const fxBadge = document.getElementById("fxSourceBadge");
  const qBadge = document.getElementById("quoteSourceBadge");
  fxBadge.textContent = "FX: Syncing…";
  fxBadge.className = "status-pill";

  try {
    const res = await fetch(`/api/market?ticker=${encodeURIComponent(symbol)}&base=${encodeURIComponent(base)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "API error");
    state.fxRates = data.fxRates;
    state.fxSource = data.fxSource;
    state.quoteSource = data.quoteSource;
    state.sectorSource = data.sectorSource || "fallback";
    state.isCustom = Boolean(data.isCustom);
    state.ticker = data.ticker;
  } catch {
    // Direct ECB Frankfurter browser fallback (works in local static preview too)
    try {
      const fxRes = await fetch("https://api.frankfurter.dev/v1/latest?from=USD&to=HUF,EUR,GBP,CHF");
      if (fxRes.ok) {
        const fxJson = await fxRes.json();
        state.fxRates = { USD: 1.0, ...FALLBACK_FX, ...(fxJson.rates || {}) };
        state.fxSource = "live";
      }
    } catch {
      state.fxSource = "fallback";
    }
    state.quoteSource = "fallback";
    state.sectorSource = "fallback";
    state.isCustom = !Object.hasOwn(TICKER_CATALOG, symbol);
    state.ticker = Object.hasOwn(TICKER_CATALOG, symbol) ? { ...TICKER_CATALOG[symbol] } : createCustomTicker(symbol);
  }

  fxBadge.textContent = state.fxSource === "live" ? "FX: Live ECB" : "FX: Cached Ref";
  fxBadge.className = state.fxSource === "live" ? "status-pill live" : "status-pill";
  if (state.quoteSource === "live" && state.sectorSource === "live") {
    qBadge.textContent = "Live Quote + Live Sector";
  } else if (state.quoteSource === "live") {
    qBadge.textContent = "Live Quote + Ref Sector";
  } else if (state.isCustom) {
    qBadge.textContent = "Custom Placeholder (Offline)";
  } else {
    qBadge.textContent = "FY26 Verified Snapshot";
  }

  const rate = state.fxRates[state.homeCurrency] || 1;
  document.getElementById("fxRateInput").value = state.homeCurrency === "HUF" ? rate.toFixed(2) : rate.toFixed(4);
  applyAutoLevels(state.ticker);
  renderAll();
}

function renderAll() {
  syncAutoWinRate();
  const inputs = readSizerInputs();
  const activeTicker = { ...state.ticker, price: inputs.entryUsd > 0 ? inputs.entryUsd : state.ticker.price, daysToEarnings: inputs.daysToEarnings };
  const pos = calculatePosition(inputs);
  const score = scoreSetup(activeTicker, pos);

  renderPortfolioBar(inputs);

  document.getElementById("eqCurrLabel").textContent = state.homeCurrency;
  document.getElementById("fxCurrLabel").textContent = state.homeCurrency;
  document.getElementById("jChartCurr").textContent = state.homeCurrency;

  // Error banner + aria-invalid sync
  const errEl = document.getElementById("sizerError");
  const invalidFlag = pos.valid ? "false" : "true";
  for (const id of ["entryUsd", "stopUsd", "targetUsd"]) {
    document.getElementById(id).setAttribute("aria-invalid", invalidFlag);
  }
  if (!pos.valid) {
    errEl.textContent = pos.error;
    errEl.hidden = false;
  } else {
    errEl.hidden = true;
  }

  // Top KPI strip
  document.getElementById("kpiScoreVal").textContent = `${score.totalScore} / 100`;
  const ratingBadge = document.getElementById("kpiRatingBadge");
  ratingBadge.textContent = score.rating;
  ratingBadge.className = score.totalScore >= 75 && score.warnings.length === 0
    ? "badge badge-good"
    : score.totalScore >= 60 ? "badge badge-warn" : "badge badge-bad";
  document.getElementById("kpiSectorStatus").textContent =
    `${score.sectorStatus} (${score.relativeStrength1m >= 0 ? "+" : ""}${score.relativeStrength1m.toFixed(1)}% vs ${state.ticker.sectorEtf} 1M)`;

  document.getElementById("kpiSharesVal").textContent = pos.valid ? `${pos.shares} shares` : "Invalid";
  document.getElementById("kpiKellyTag").textContent = `Half-Kelly: ${pos.kellyHalfPct.toFixed(1)}% (${pos.kellyShares} sh)`;
  document.getElementById("kpiPositionValue").textContent =
    `${formatMoney(pos.positionUsd, "USD")} · ${formatMoney(pos.positionHome, state.homeCurrency)}`;

  document.getElementById("kpiBreakevenVal").textContent = formatMoney(pos.trueBreakevenUsd, "USD");
  document.getElementById("kpiRrTag").textContent = `${pos.rrRatio.toFixed(2)}R`;
  document.getElementById("kpiFeeDrag").textContent =
    `Total Fee+FX Drag: ${formatMoney(pos.feeDragUsd, "USD")} (${formatMoney(pos.feeDragUsd * inputs.fxRate, state.homeCurrency)})`;

  document.getElementById("kpiRiskHomeVal").textContent = formatMoney(pos.riskHome, state.homeCurrency);
  document.getElementById("kpiFxRateTag").textContent = `1 USD = ${inputs.fxRate.toFixed(state.homeCurrency === "HUF" ? 1 : 3)} ${state.homeCurrency}`;
  document.getElementById("kpiRewardHomeSub").textContent =
    `Target Gain: +${formatMoney(pos.rewardHome, state.homeCurrency)} (${formatMoney(pos.rewardUsd, "USD")})`;

  // Warnings list
  document.getElementById("betaAtrTag").textContent = `β ${state.ticker.beta.toFixed(2)} · ATR ${state.ticker.atrPct.toFixed(1)}%`;
  const warnUl = document.getElementById("warningList");
  clearNode(warnUl);
  if (!score.warnings.length) {
    warnUl.appendChild(el("li", "warn-item ok", "All Risk Gates Clear — stop distance exceeds Beta/ATR daily noise and no earnings within 7 days."));
  } else {
    for (const w of score.warnings) {
      warnUl.appendChild(el("li", "warn-item", w));
    }
  }

  // Ticker banner
  document.getElementById("tickerTitle").textContent = `${state.ticker.symbol} — ${state.ticker.name}`;
  document.getElementById("tickerSectorChip").textContent = `${state.ticker.sector} · vs. ${state.ticker.sectorEtf}`;
  document.getElementById("tickerHeadline").textContent = state.ticker.headline;
  document.getElementById("spotSummary").textContent =
    `$${activeTicker.price.toFixed(2)}  /  ATH $${state.ticker.ath.toFixed(2)}  /  Target $${state.ticker.analystTarget.toFixed(2)}`;

  renderLadderSvg(inputs, pos, state.ticker);
  renderSectorSvg(state.ticker);
  renderProbabilityCard(score.potential, state.homeCurrency);
  renderPillars(score.pillars);
  renderJournal();
  renderWatchlist(inputs);
}

function renderProbabilityCard(pot, curr) {
  if (!pot) return;
  const edgeBadge = document.getElementById("probEdgeBadge");
  edgeBadge.textContent = `${pot.probabilityEdgePct >= 0 ? "+" : ""}${pot.probabilityEdgePct.toFixed(1)}% Edge vs. Breakeven`;
  edgeBadge.className = pot.probabilityEdgePct >= 5 ? "badge badge-good" : pot.probabilityEdgePct >= 0 ? "badge badge-warn" : "badge badge-bad";

  const potVal = document.getElementById("probPotentialVal");
  potVal.textContent = `${pot.blendedPotentialGainPct >= 0 ? "+" : ""}${pot.blendedPotentialGainPct.toFixed(1)}% ($${pot.impliedCatchUpTargetUsd.toFixed(2)})`;
  potVal.className = pot.blendedPotentialGainPct >= 0 ? "prob-big pos" : "prob-big neg";
  document.getElementById("probPotentialBreak").textContent =
    `Street ${pot.analystGainPct >= 0 ? "+" : ""}${pot.analystGainPct.toFixed(1)}% · ATH Reclaim +${pot.athReclaimGainPct.toFixed(1)}% · Sector Catch-Up +${pot.sectorCatchUpGainPct.toFixed(1)}%`;

  document.getElementById("probChanceVal").textContent = `${pot.targetHitChancePct.toFixed(1)}%`;
  document.getElementById("probBreakevenSub").textContent =
    `Breakeven Win Rate Needed: ${pot.breakevenChancePct.toFixed(1)}%`;

  const evVal = document.getElementById("probEvVal");
  evVal.textContent = `${pot.expectedValueHome >= 0 ? "+" : ""}${formatMoney(pot.expectedValueHome, curr)}`;
  evVal.className = pot.expectedValueHome >= 0 ? "prob-big pos" : "prob-big neg";
  document.getElementById("probEvSub").textContent =
    `Expected Value per Trade (${pot.expectedValueUsd >= 0 ? "+" : ""}${formatMoney(pot.expectedValueUsd, "USD")})`;
}

function renderLadderSvg(inputs, pos, ticker) {
  const svg = document.getElementById("ladderSvg");
  clearNode(svg);
  const c = themeColors();
  const W = 460, H = 155, padL = 22, padR = 22, barY = 76;
  const pts = [
    { label: "Stop", val: inputs.stopUsd, color: c.red, dy: -26 },
    { label: "Entry", val: inputs.entryUsd, color: c.accent, dy: 28 },
    { label: "Breakeven", val: pos.trueBreakevenUsd, color: c.amber, dy: -46 },
    { label: "Street", val: ticker.analystTarget, color: c.purple, dy: 46 },
    { label: "Target", val: inputs.targetUsd, color: c.green, dy: -26 },
  ].filter((p) => Number.isFinite(p.val) && p.val > 0);

  const lo = Math.min(...pts.map((p) => p.val)) * 0.96;
  const hi = Math.max(...pts.map((p) => p.val)) * 1.04;
  const span = Math.max(1, hi - lo);
  const xOf = (v) => padL + ((v - lo) / span) * (W - padL - padR);

  // Base rail
  svg.appendChild(svgEl("rect", { x: padL, y: barY - 4, width: W - padL - padR, height: 8, rx: 4, fill: c.rail }));

  // Risk zone (Stop to Entry) & Reward zone (Entry to Target)
  if (pos.valid) {
    const xE = xOf(inputs.entryUsd), xS = xOf(inputs.stopUsd), xT = xOf(inputs.targetUsd);
    svg.appendChild(svgEl("rect", { x: Math.min(xE, xS), y: barY - 4, width: Math.abs(xE - xS), height: 8, rx: 3, fill: c.red, opacity: "0.8" }));
    svg.appendChild(svgEl("rect", { x: Math.min(xE, xT), y: barY - 4, width: Math.abs(xT - xE), height: 8, rx: 3, fill: c.green, opacity: "0.8" }));
  }

  for (const p of pts) {
    const x = xOf(p.val);
    svg.appendChild(svgEl("line", { x1: x, y1: barY, x2: x, y2: barY + p.dy * 0.72, stroke: p.color, "stroke-width": 1.5, "stroke-dasharray": "2,2" }));
    svg.appendChild(svgEl("circle", { cx: x, cy: barY, r: 5.5, fill: p.color, stroke: c.dotStroke, "stroke-width": 1.5 }));
    const clampedX = Math.max(46, Math.min(W - 46, x));
    svg.appendChild(svgEl("text", { x: clampedX, y: barY + p.dy, "text-anchor": "middle", fill: p.color, "font-size": 10.5, "font-weight": 700 }, `${p.label} $${p.val.toFixed(1)}`));
  }
}

function renderSectorSvg(ticker) {
  const svg = document.getElementById("sectorSvg");
  clearNode(svg);
  const c = themeColors();
  const W = 460, H = 155, padL = 50, padR = 20, padT = 22, padB = 26;
  const plotH = H - padT - padB;
  const groups = [
    { label: "1-Month Return", stock: ticker.stockRet1m, sector: ticker.sectorRet1m },
    { label: "3-Month Return", stock: ticker.stockRet3m, sector: ticker.sectorRet3m },
  ];

  const vals = [0, ticker.stockRet1m, ticker.sectorRet1m, ticker.stockRet3m, ticker.sectorRet3m];
  const ax = niceAxis(Math.min(...vals) - 2, Math.max(...vals) + 2, 4);
  const range = Math.max(1, ax.max - ax.min);
  const yOf = (v) => padT + plotH - ((v - ax.min) / range) * plotH;
  const zeroY = yOf(0);

  for (const v of ax.values) {
    const y = yOf(v);
    svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: c.grid, "stroke-dasharray": "3,3" }));
    svg.appendChild(svgEl("text", { x: padL - 7, y: y + 3.5, "text-anchor": "end", fill: c.axis, "font-size": 10 }, `${v > 0 ? "+" : ""}${v}%`));
  }
  svg.appendChild(svgEl("line", { x1: padL, y1: zeroY, x2: W - padR, y2: zeroY, stroke: c.zero, "stroke-width": 1.2 }));

  // Compact legend
  svg.appendChild(svgEl("rect", { x: W - 185, y: 4, width: 9, height: 9, rx: 2, fill: c.green }));
  svg.appendChild(svgEl("text", { x: W - 172, y: 12, fill: c.axis, "font-size": 10, "font-weight": 600 }, ticker.symbol));
  svg.appendChild(svgEl("rect", { x: W - 108, y: 4, width: 9, height: 9, rx: 2, fill: c.accent }));
  svg.appendChild(svgEl("text", { x: W - 95, y: 12, fill: c.axis, "font-size": 10, "font-weight": 600 }, `${ticker.sectorEtf} Sector`));

  const slotW = (W - padL - padR) / 2;
  const barW = 40;
  groups.forEach((g, idx) => {
    const cx = padL + slotW * idx + slotW / 2;
    const drawBar = (x, val, fill) => {
      const yTop = val >= 0 ? yOf(val) : zeroY;
      const h = Math.max(3, Math.abs(yOf(val) - zeroY));
      svg.appendChild(svgEl("rect", { x, y: yTop, width: barW, height: h, rx: 4, fill, opacity: "0.9" }));
      const txtY = val >= 0 ? yTop - 4 : yTop + h + 11;
      svg.appendChild(svgEl("text", { x: x + barW / 2, y: txtY, "text-anchor": "middle", fill, "font-size": 10, "font-weight": 700 }, `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`));
    };
    drawBar(cx - barW - 5, g.stock, g.stock >= g.sector ? c.green : c.red);
    drawBar(cx + 5, g.sector, c.accent);
    svg.appendChild(svgEl("text", { x: cx, y: H - 6, "text-anchor": "middle", fill: c.axis, "font-size": 10.5, "font-weight": 600 }, g.label));
  });
}

function renderPillars(pillars) {
  const container = document.getElementById("pillarList");
  clearNode(container);
  for (const p of pillars) {
    const card = el("article", "pillar-card");
    const top = el("div", "pillar-top");
    top.appendChild(el("span", "", `${p.label} (${p.weight}%)`));
    top.appendChild(el("strong", p.score >= 70 ? "pos" : p.score < 50 ? "neg" : "", `${p.score}/100`));
    const meter = document.createElement("meter");
    meter.min = 0;
    meter.max = 100;
    meter.low = 48;
    meter.high = 72;
    meter.optimum = 90;
    meter.value = p.score;
    card.append(top, meter, el("span", "pillar-summary", p.summary));
    container.appendChild(card);
  }
}

function tdLabeled(label, className, text) {
  const cell = el("td", className, text);
  cell.dataset.label = label;
  return cell;
}

function renderJournal() {
  const curr = state.homeCurrency;
  const summary = summarizeJournal(state.trades, curr, state.fxRates);

  const setSigned = (id, val) => {
    const node = document.getElementById(id);
    node.textContent = `${val >= 0 ? "+" : ""}${formatMoney(val, curr)}`;
    node.className = val >= 0 ? "pos" : "neg";
  };
  setSigned("jNetPnl", summary.totalNetPnlHome);
  setSigned("jStockPnl", summary.totalStockPnlHome);
  setSigned("jFxPnl", summary.totalFxPnlHome);
  const feeNode = document.getElementById("jFeesPnl");
  feeNode.textContent = `-${formatMoney(summary.totalFeesHome, curr)}`;
  feeNode.className = "neg";
  document.getElementById("jWinPf").textContent = `${summary.winRatePct.toFixed(0)}% · PF ${summary.profitFactor.toFixed(2)}`;

  renderEquitySvg(summary.equityCurve, curr);

  const tbody = document.getElementById("journalTbody");
  clearNode(tbody);
  const fxDec = curr === "HUF" ? 1 : 3;
  for (const t of summary.evaluated) {
    const tr = document.createElement("tr");
    const th = el("th", "", `${t.symbol} · ${t.side} (${t.date})`);
    tr.appendChild(th);
    tr.appendChild(tdLabeled("Qty & USD", "", `${t.shares}sh · $${t.entryUsd.toFixed(2)}→$${t.exitUsd.toFixed(2)}`));
    tr.appendChild(tdLabeled("Entry→Exit FX", "", `${t.entryFx.toFixed(fxDec)}→${t.exitFx.toFixed(fxDec)} (${t.fxChangePct >= 0 ? "+" : ""}${t.fxChangePct.toFixed(1)}%)`));
    tr.appendChild(tdLabeled("Stock Alpha", t.stockPnlHome >= 0 ? "pos" : "neg", `${t.stockPnlHome >= 0 ? "+" : ""}${formatMoney(t.stockPnlHome, curr)}`));
    tr.appendChild(tdLabeled("FX P&L", t.fxPnlHome >= 0 ? "pos" : "neg", `${t.fxPnlHome >= 0 ? "+" : ""}${formatMoney(t.fxPnlHome, curr)}`));
    tr.appendChild(tdLabeled("Fees", "neg", `-${formatMoney(t.feesHome, curr)}`));
    tr.appendChild(tdLabeled("Net Home P&L", t.totalNetPnlHome >= 0 ? "pos" : "neg", `${t.totalNetPnlHome >= 0 ? "+" : ""}${formatMoney(t.totalNetPnlHome, curr)}`));
    const noteTd = tdLabeled("Notes", "muted-cell", t.notes || "—");
    noteTd.title = t.notes || "";
    tr.appendChild(noteTd);

    const actTd = tdLabeled("Action", "");
    const rmBtn = el("button", "btn-danger-ghost", "Delete");
    rmBtn.type = "button";
    rmBtn.addEventListener("click", () => {
      state.trades = state.trades.filter((x) => x.id !== t.id);
      saveTrades();
      renderAll();
      showToast(`Removed ${t.symbol} trade from journal`);
    });
    actTd.appendChild(rmBtn);
    tr.appendChild(actTd);
    tbody.appendChild(tr);
  }
}

function renderEquitySvg(curve, curr) {
  const svg = document.getElementById("equitySvg");
  clearNode(svg);
  const c = themeColors();
  const W = 820, H = 220, padL = 78, padR = 24, padT = 22, padB = 30;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  const vals = curve.flatMap((pt) => [pt.cumStockHome, pt.cumNetHome, 0]);
  const ax = niceAxis(Math.min(...vals), Math.max(...vals), 4);
  const range = Math.max(1, ax.max - ax.min);
  const denom = Math.max(1, curve.length - 1);
  const xOf = (i) => padL + (i / denom) * plotW;
  const yOf = (v) => padT + plotH - ((v - ax.min) / range) * plotH;

  for (const v of ax.values) {
    const y = yOf(v);
    svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: c.grid, "stroke-dasharray": "3,4" }));
    svg.appendChild(svgEl("text", { x: padL - 9, y: y + 4, "text-anchor": "end", fill: c.axis, "font-size": 10.5 }, formatCompact(v, curr)));
  }

  const zeroY = yOf(0);
  svg.appendChild(svgEl("line", { x1: padL, y1: zeroY, x2: W - padR, y2: zeroY, stroke: c.zero, "stroke-width": 1.1 }));

  const pathFor = (key) => curve.map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(pt[key]).toFixed(1)}`).join(" ");
  svg.appendChild(svgEl("path", { d: pathFor("cumStockHome"), fill: "none", stroke: c.accent, "stroke-width": 2.1, "stroke-dasharray": "5,4" }));
  svg.appendChild(svgEl("path", { d: pathFor("cumNetHome"), fill: "none", stroke: c.green, "stroke-width": 2.8 }));

  // Legend
  svg.appendChild(svgEl("line", { x1: W - 290, y1: 11, x2: W - 270, y2: 11, stroke: c.accent, "stroke-width": 2, "stroke-dasharray": "4,3" }));
  svg.appendChild(svgEl("text", { x: W - 264, y: 14, fill: c.axis, "font-size": 10.5, "font-weight": 600 }, "Stock Alpha Only"));
  svg.appendChild(svgEl("line", { x1: W - 154, y1: 11, x2: W - 134, y2: 11, stroke: c.green, "stroke-width": 2.8 }));
  svg.appendChild(svgEl("text", { x: W - 128, y: 14, fill: c.axis, "font-size": 10.5, "font-weight": 600 }, "FX-Adjusted Net"));

  curve.forEach((pt, i) => {
    const x = xOf(i);
    svg.appendChild(svgEl("circle", { cx: x, cy: yOf(pt.cumNetHome), r: 3.6, fill: c.green }));
    svg.appendChild(svgEl("text", { x, y: H - 9, "text-anchor": "middle", fill: c.axis, "font-size": 10 }, pt.label));
  });
}

function renderWatchlist(baseInputs) {
  const tbody = document.getElementById("watchlistTbody");
  clearNode(tbody);
  for (const t of Object.values(state.watchlistCatalog)) {
    const stopDist = Math.max(0.03, (t.atrPct * 1.9) / 100);
    const pos = calculatePosition({
      ...baseInputs,
      side: "LONG",
      entryUsd: t.price,
      stopUsd: t.price * (1 - stopDist),
      targetUsd: Math.max(t.analystTarget, t.price * (1 + stopDist * 2.5)),
      beta: t.beta,
      atrPct: t.atrPct,
      daysToEarnings: t.daysToEarnings,
    });
    const sc = scoreSetup(t, pos);

    const tr = document.createElement("tr");
    tr.appendChild(el("th", "", `${t.symbol} · ${t.sector}`));
    tr.appendChild(tdLabeled("Spot", "", `$${t.price.toFixed(2)}`));
    tr.appendChild(tdLabeled("From ATH", "", `${sc.distFromAthPct.toFixed(1)}%`));
    tr.appendChild(tdLabeled("Street Target", sc.analystUpsidePct >= 0 ? "pos" : "neg", `$${t.analystTarget.toFixed(0)} (${sc.analystUpsidePct >= 0 ? "+" : ""}${sc.analystUpsidePct.toFixed(1)}%)`));
    tr.appendChild(tdLabeled("Beta / ATR", "", `${t.beta.toFixed(2)} / ${t.atrPct.toFixed(1)}%`));
    tr.appendChild(tdLabeled("1M vs. Sector", sc.relativeStrength1m >= 0 ? "pos" : "neg", `${sc.relativeStrength1m >= 0 ? "+" : ""}${sc.relativeStrength1m.toFixed(1)}% vs ${t.sectorEtf}`));
    tr.appendChild(tdLabeled("Earnings", "", `${t.daysToEarnings}d`));

    const scoreTd = tdLabeled("Score", "");
    const badge = el("span", sc.totalScore >= 75 ? "badge badge-good" : sc.totalScore >= 60 ? "badge badge-warn" : "badge badge-bad", `${sc.totalScore}`);
    scoreTd.appendChild(badge);
    tr.appendChild(scoreTd);

    const btnTd = tdLabeled("Load", "");
    const loadBtn = el("button", "btn btn-secondary btn-sm", "Load");
    loadBtn.type = "button";
    loadBtn.addEventListener("click", () => {
      document.getElementById("tickerInput").value = t.symbol;
      selectTab("tab-btn-screener");
      fetchMarketData(t.symbol, state.homeCurrency);
    });
    btnTd.appendChild(loadBtn);
    tr.appendChild(btnTd);
    tbody.appendChild(tr);
  }
}

function selectTab(tabId) {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  for (const tab of tabs) {
    const isSel = tab.id === tabId;
    tab.setAttribute("aria-selected", isSel ? "true" : "false");
    tab.setAttribute("tabindex", isSel ? "0" : "-1");
    const panel = document.getElementById(tab.dataset.panel);
    if (panel) panel.hidden = !isSel;
  }
}

function bindEvents() {
  // Accessible tabs + arrow-key navigation
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => selectTab(tab.id));
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        const next = tabs[(idx + 1) % tabs.length];
        next.focus();
        selectTab(next.id);
      } else if (e.key === "ArrowLeft") {
        const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
        prev.focus();
        selectTab(prev.id);
      }
    });
  });

  // Theme toggle via Modern Web Guidance <meta name="color-scheme">
  document.getElementById("themeToggleBtn").addEventListener("click", (e) => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const isDark = meta.getAttribute("content") === "dark";
    const next = isDark ? "light" : "dark";
    meta.setAttribute("content", next);
    e.target.textContent = next === "dark" ? "Light Mode" : "Dark Mode";
    // Re-render SVG charts using updated theme CSS variables
    requestAnimationFrame(renderAll);
  });

  // Ticker search
  document.getElementById("tickerSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = document.getElementById("tickerInput").value.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,9}$/.test(raw)) {
      showToast("Enter a valid US ticker (e.g. NVDA, MSFT, VRT)");
      return;
    }
    fetchMarketData(raw, state.homeCurrency);
  });

  // Jump to Portfolio & Backtester from Top Bar
  document.getElementById("jumpJournalBtn").addEventListener("click", () => {
    selectTab("tab-btn-journal");
  });

  // Broker Fee & FX Preset selector
  document.getElementById("feeTierSelect").addEventListener("change", (e) => {
    const tier = IBKR_FEE_TIERS[e.target.value];
    if (!tier) return;
    document.getElementById("commissionUsd").value = tier.commissionUsd.toFixed(2);
    document.getElementById("fxSpreadBps").value = state.homeCurrency === "USD" ? "0" : String(tier.fxSpreadBps);
    renderAll();
    showToast(`Applied ${tier.label}`);
  });

  // Auto Win Rate toggle & manual override
  document.getElementById("winRateAutoToggle").addEventListener("change", () => {
    renderAll();
  });
  document.getElementById("winRatePct").addEventListener("input", () => {
    document.getElementById("winRateAutoToggle").checked = false;
  });

  // Simulate Earnings Trap (3d) stress toggle
  document.getElementById("simEarningsTrapBtn").addEventListener("click", (e) => {
    state.simEarningsTrap = !state.simEarningsTrap;
    e.currentTarget.className = state.simEarningsTrap ? "btn btn-secondary btn-xs trap-active" : "btn btn-secondary btn-xs";
    e.currentTarget.textContent = state.simEarningsTrap ? "Reset Auto" : "3d Stress";
    document.getElementById("daysToEarningsInput").value = String(state.simEarningsTrap ? 3 : state.ticker.daysToEarnings);
    document.getElementById("autoEarningsTag").textContent = state.simEarningsTrap ? "Stress: 3d" : `Auto: ${state.ticker.daysToEarnings}d`;
    renderAll();
  });

  // Historical Backward Trade Backtester
  document.getElementById("backtestForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const sym = document.getElementById("btTicker").value.trim().toUpperCase();
    const start = document.getElementById("btStart").value;
    const end = document.getElementById("btEnd").value;
    const side = document.getElementById("btSide").value === "SHORT" ? "SHORT" : "LONG";
    const shares = Math.max(1, Math.floor(Number(document.getElementById("btShares").value) || 25));
    if (!/^[A-Z0-9][A-Z0-9.-]{0,9}$/.test(sym)) {
      showToast("Enter a valid US ticker to backtest");
      return;
    }
    if (!start || !end || start >= end) {
      showToast("Start date must be strictly before End date");
      return;
    }
    if (start > TODAY_ISO || end > TODAY_ISO) {
      showToast("Dates cannot be in the future — backtest historical dates only");
      return;
    }

    const badge = document.getElementById("btSourceBadge");
    badge.textContent = "Running…";
    const comm = parseNonNeg(document.getElementById("commissionUsd").value, 0.7);
    const spread = state.homeCurrency === "USD" ? 0 : parseNonNeg(document.getElementById("fxSpreadBps").value, 3);

    try {
      const qs = new URLSearchParams({
        ticker: sym,
        start,
        end,
        base: state.homeCurrency,
        side,
        shares: String(shares),
        commissionUsd: String(comm),
        fxSpreadBps: String(spread),
      });
      const res = await fetch(`/api/backtest?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Backtest failed");
      state.lastBacktest = data;
      badge.textContent = data.priceSource === "live" && data.fxSource === "live" ? "Live Historical Data" : "Snapshot Backtest";
      renderBacktestResult(data, state.homeCurrency);
    } catch (err) {
      badge.textContent = "Error";
      showToast(err.message || "Could not run backtest");
    }
  });

  document.getElementById("commitBacktestBtn").addEventListener("click", () => {
    if (!state.lastBacktest?.trade) return;
    state.trades.push({ ...state.lastBacktest.trade, id: `bt-${Date.now()}` });
    saveTrades();
    renderAll();
    showToast(`Added backtested ${state.lastBacktest.trade.symbol} trade to portfolio journal`);
  });

  // Home currency switch
  document.getElementById("homeCurrency").addEventListener("change", (e) => {
    state.homeCurrency = e.target.value;
    const eqInput = document.getElementById("accountEquity");
    const defaultEq = { HUF: 8000000, EUR: 25000, GBP: 20000, CHF: 22000, USD: 25000 };
    eqInput.value = String(defaultEq[state.homeCurrency] || 25000);
    const rate = state.fxRates[state.homeCurrency] || 1;
    document.getElementById("fxRateInput").value = state.homeCurrency === "HUF" ? rate.toFixed(2) : rate.toFixed(4);
    const spreadInput = document.getElementById("fxSpreadBps");
    const activeTier = IBKR_FEE_TIERS[document.getElementById("feeTierSelect").value] || IBKR_FEE_TIERS.ibkr_tiered;
    if (state.homeCurrency === "USD") {
      spreadInput.value = "0";
    } else if (Number(spreadInput.value) === 0) {
      spreadInput.value = String(activeTier.fxSpreadBps);
    }
    renderAll();
  });

  // Side toggle
  const setSide = (next) => {
    state.side = next;
    const lBtn = document.getElementById("sideLongBtn");
    const sBtn = document.getElementById("sideShortBtn");
    lBtn.className = next === "LONG" ? "side-btn active" : "side-btn";
    sBtn.className = next === "SHORT" ? "side-btn short-active" : "side-btn";
    lBtn.setAttribute("aria-pressed", String(next === "LONG"));
    sBtn.setAttribute("aria-pressed", String(next === "SHORT"));
    applyAutoLevels(state.ticker);
    renderAll();
  };
  document.getElementById("sideLongBtn").addEventListener("click", () => setSide("LONG"));
  document.getElementById("sideShortBtn").addEventListener("click", () => setSide("SHORT"));

  // Sizer numeric inputs
  for (const id of ["accountEquity", "riskPct", "entryUsd", "stopUsd", "targetUsd", "fxRateInput", "commissionUsd", "fxSpreadBps", "winRatePct", "daysToEarningsInput"]) {
    document.getElementById(id).addEventListener("input", renderAll);
  }

  document.getElementById("autoLevelsBtn").addEventListener("click", () => {
    applyAutoLevels(state.ticker);
    renderAll();
    showToast(`Applied Beta/ATR-adjusted stop & target for ${state.ticker.symbol}`);
  });

  document.getElementById("sendToJournalBtn").addEventListener("click", () => {
    const inp = readSizerInputs();
    const pos = calculatePosition(inp);
    if (!pos.valid || pos.shares <= 0) {
      showToast("Fix invalid stop/target before logging to journal");
      return;
    }
    document.getElementById("trSymbol").value = state.ticker.symbol;
    document.getElementById("trSide").value = state.side;
    document.getElementById("trShares").value = String(pos.shares);
    document.getElementById("trEntryUsd").value = inp.entryUsd.toFixed(2);
    document.getElementById("trExitUsd").value = inp.targetUsd.toFixed(2);
    const fxDec = state.homeCurrency === "HUF" ? 2 : 4;
    document.getElementById("trDate").value = TODAY_ISO;
    document.getElementById("trEntryFx").value = inp.fxRate.toFixed(fxDec);
    document.getElementById("trExitFx").value = inp.fxRate.toFixed(fxDec);
    document.getElementById("trNotes").value = `Planned ${pos.rrRatio.toFixed(1)}R setup (edit exit & FX on close)`;
    selectTab("tab-btn-journal");
    const formEl = document.getElementById("tradeForm");
    formEl.scrollIntoView({ behavior: "smooth", block: "center" });
    formEl.querySelector('button[type="submit"]')?.focus();
    showToast(`Pre-filled ${state.ticker.symbol} (${pos.shares} sh) below — review & click Add Trade`);
  });

  // Enforce max=TODAY on all date pickers & auto-load historical ECB FX on past trade dates
  for (const id of ["trDate", "btStart", "btEnd"]) {
    document.getElementById(id).max = TODAY_ISO;
  }

  const populateHistoricalFx = async (silent = false) => {
    const dt = document.getElementById("trDate").value;
    if (!dt) return;
    if (dt > TODAY_ISO) {
      document.getElementById("trDate").value = TODAY_ISO;
      showToast("Future dates are not allowed — reset to today");
      return;
    }
    const rate = await fetchHistoricalFxForDate(dt, state.homeCurrency);
    const fxDec = state.homeCurrency === "HUF" ? 2 : 4;
    const liveRate = state.fxRates[state.homeCurrency] || rate;
    document.getElementById("trEntryFx").value = rate.toFixed(fxDec);
    document.getElementById("trExitFx").value = liveRate.toFixed(fxDec);
    if (!silent) {
      showToast(`Loaded historical ECB FX for ${dt}: 1 USD = ${rate.toFixed(fxDec)} ${state.homeCurrency}`);
    }
  };

  document.getElementById("trDate").addEventListener("change", () => populateHistoricalFx(false));
  document.getElementById("autoHistFxBtn").addEventListener("click", () => populateHistoricalFx(false));

  document.getElementById("loadSampleTradesBtn").addEventListener("click", () => {
    state.trades = SAMPLE_TRADES.map((t) => ({ ...t }));
    saveTrades();
    renderAll();
    showToast("Loaded 5 Dec 2026 IBKR sample trades");
  });

  // Add Trade form
  document.getElementById("tradeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    const trDate = document.getElementById("trDate").value || TODAY_ISO;
    if (trDate > TODAY_ISO) {
      showToast("Cannot log a trade in the future");
      return;
    }
    const sym = document.getElementById("trSymbol").value.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "").slice(0, 10);
    const trade = {
      id: `tr-${Date.now()}`,
      date: document.getElementById("trDate").value || "2026-12-26",
      symbol: sym,
      side: document.getElementById("trSide").value === "SHORT" ? "SHORT" : "LONG",
      currency: state.homeCurrency,
      shares: Number(document.getElementById("trShares").value),
      entryUsd: Number(document.getElementById("trEntryUsd").value),
      exitUsd: Number(document.getElementById("trExitUsd").value),
      entryFx: Number(document.getElementById("trEntryFx").value),
      exitFx: Number(document.getElementById("trExitFx").value),
      commissionUsd: parseNonNeg(document.getElementById("commissionUsd").value, 0),
      fxSpreadBps: parseNonNeg(document.getElementById("fxSpreadBps").value, 0),
      notes: document.getElementById("trNotes").value.trim().slice(0, 120),
    };
    state.trades.push(trade);
    saveTrades();
    renderAll();
    showToast(`Logged ${trade.symbol} (${trade.shares} sh) to FX Trade Journal`);
  });

  // CSV Export & Import
  document.getElementById("journalCsvExport").addEventListener("click", () => {
    const csv = tradesToCsv(state.trades);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "positionpulse-fx-journal.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${state.trades.length} trades to CSV`);
  });

  document.getElementById("journalCsvImport").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = parseTradesCsv(reader.result);
      if (imported.length > 0) {
        const keyOf = (t) => `${t.date}|${t.symbol}|${t.side}|${t.shares}|${t.entryUsd}|${t.exitUsd}`;
        const existingKeys = new Set(state.trades.map(keyOf));
        const fresh = imported.filter((t) => !existingKeys.has(keyOf(t)));
        state.trades = [...state.trades, ...fresh];
        saveTrades();
        renderAll();
        showToast(`Appended ${fresh.length} new trade(s) from ${file.name} (${state.trades.length} total)`);
      } else {
        showToast("No valid trade rows found in CSV");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });
}

function renderBacktestResult(data, curr) {
  const box = document.getElementById("btResultBox");
  const line = document.getElementById("btSummaryLine");
  clearNode(line);
  const m = data.metrics;
  const fxDec = curr === "HUF" ? 1 : 3;
  line.appendChild(el("span", "", `${data.trade.symbol} ${data.trade.side} (${data.startDate}→${data.endDate}): $${data.trade.entryUsd.toFixed(2)}→$${data.trade.exitUsd.toFixed(2)}`));
  line.appendChild(el("span", "", `FX ${data.trade.entryFx.toFixed(fxDec)}→${data.trade.exitFx.toFixed(fxDec)}`));
  line.appendChild(el("span", m.stockPnlHome >= 0 ? "pos" : "neg", `Stock ${m.stockPnlHome >= 0 ? "+" : ""}${formatMoney(m.stockPnlHome, curr)}`));
  line.appendChild(el("span", m.fxPnlHome >= 0 ? "pos" : "neg", `FX ${m.fxPnlHome >= 0 ? "+" : ""}${formatMoney(m.fxPnlHome, curr)}`));
  line.appendChild(el("span", "neg", `Fees -${formatMoney(m.feesHome, curr)}`));
  line.appendChild(el("span", m.totalNetPnlHome >= 0 ? "pos" : "neg", `Net ${m.totalNetPnlHome >= 0 ? "+" : ""}${formatMoney(m.totalNetPnlHome, curr)}`));
  line.appendChild(el("span", "muted-cell", `Peak +${data.peakGainPct.toFixed(1)}% · Max DD ${data.maxDrawdownPct.toFixed(1)}%`));
  box.hidden = false;
}

bindEvents();
fetchMarketData("NVDA", "HUF");
refreshWatchlistLive();
