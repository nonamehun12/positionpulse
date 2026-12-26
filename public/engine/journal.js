export const SAMPLE_TRADES = [
  {
    id: "tr-1", date: "2026-11-18", symbol: "NVDA", side: "LONG", currency: "HUF",
    shares: 45, entryUsd: 138.5, exitUsd: 151.2, entryFx: 356.0, exitFx: 349.5,
    commissionUsd: 0.7, fxSpreadBps: 3, notes: "Blackwell earnings pullback reclaim",
  },
  {
    id: "tr-2", date: "2026-11-26", symbol: "VRT", side: "LONG", currency: "HUF",
    shares: 35, entryUsd: 115.0, exitUsd: 126.8, entryFx: 351.2, exitFx: 348.0,
    commissionUsd: 0.7, fxSpreadBps: 3, notes: "Leading XLI sector breakout",
  },
  {
    id: "tr-3", date: "2026-12-04", symbol: "AMD", side: "LONG", currency: "HUF",
    shares: 40, entryUsd: 145.0, exitUsd: 138.4, entryFx: 349.0, exitFx: 346.2,
    commissionUsd: 0.7, fxSpreadBps: 3, notes: "Stopped out — lagged SMH sector",
  },
  {
    id: "tr-4", date: "2026-12-12", symbol: "CLS", side: "LONG", currency: "HUF",
    shares: 55, entryUsd: 94.0, exitUsd: 103.5, entryFx: 346.8, exitFx: 341.2,
    commissionUsd: 0.7, fxSpreadBps: 3, notes: "800G switching momentum; HUF strengthened",
  },
  {
    id: "tr-5", date: "2026-12-19", symbol: "ALAB", side: "LONG", currency: "HUF",
    shares: 30, entryUsd: 121.0, exitUsd: 129.6, entryFx: 344.0, exitFx: 342.5,
    commissionUsd: 0.7, fxSpreadBps: 3, notes: "Clean 2.6R continuation setup",
  },
];

const ALLOWED_CURRENCIES = new Set(["USD", "HUF", "EUR", "GBP", "CHF"]);

export function convertTradeToCurrency(trade, targetCurrency, fxRates) {
  const srcCurr = ALLOWED_CURRENCIES.has(trade.currency) ? trade.currency : "HUF";
  if (!targetCurrency || !ALLOWED_CURRENCIES.has(targetCurrency) || srcCurr === targetCurrency) {
    return { ...trade, currency: srcCurr };
  }
  if (targetCurrency === "USD") {
    return {
      ...trade,
      currency: "USD",
      entryFx: 1.0,
      exitFx: 1.0,
      fxSpreadBps: 0,
    };
  }
  const srcRate = Number(fxRates?.[srcCurr]);
  const dstRate = Number(fxRates?.[targetCurrency]);
  if (!Number.isFinite(srcRate) || srcRate <= 0 || !Number.isFinite(dstRate) || dstRate <= 0) {
    return { ...trade, currency: srcCurr };
  }
  const scale = dstRate / srcRate;
  return {
    ...trade,
    currency: targetCurrency,
    entryFx: Number((Number(trade.entryFx) * scale).toFixed(4)),
    exitFx: Number((Number(trade.exitFx) * scale).toFixed(4)),
  };
}

export function evaluateTrade(trade) {
  const side = trade.side === "SHORT" ? "SHORT" : "LONG";
  const dir = side === "LONG" ? 1 : -1;
  const shares = Math.max(0, Number(trade.shares) || 0);
  const entryUsd = Math.max(0, Number(trade.entryUsd) || 0);
  const exitUsd = Math.max(0, Number(trade.exitUsd) || 0);
  const entryFx = Math.max(0.0001, Number(trade.entryFx) || 1);
  const exitFx = Math.max(0.0001, Number(trade.exitFx) || entryFx);
  const commissionUsd = Math.max(0, Number(trade.commissionUsd) || 0);
  const fxSpreadBps = Math.max(0, Number(trade.fxSpreadBps) || 0);

  const stockPnlUsd = (exitUsd - entryUsd) * shares * dir;
  const stockPnlHome = stockPnlUsd * entryFx;

  // For LONG: you convert entry capital into USD at entryFx and exit proceeds back at exitFx.
  // For SHORT: cash collateral stays in USD margin; FX translation applies to realized USD PnL + margin.
  let grossHomePnl;
  if (side === "LONG") {
    const costHome = shares * entryUsd * entryFx;
    const proceedsHome = shares * exitUsd * exitFx;
    grossHomePnl = proceedsHome - costHome;
  } else {
    grossHomePnl = stockPnlUsd * exitFx;
  }

  const rawFxPnl = grossHomePnl - stockPnlHome;
  const fxPnlHome = Math.abs(rawFxPnl) < 1e-9 ? 0 : rawFxPnl;
  const turnoverUsd = shares * (entryUsd + exitUsd);
  const feesUsd = commissionUsd + turnoverUsd * (fxSpreadBps / 10000);
  const feesHome = feesUsd * exitFx;
  const totalNetPnlHome = stockPnlHome + fxPnlHome - feesHome;
  const stockReturnPct = entryUsd > 0 ? ((exitUsd - entryUsd) / entryUsd) * 100 * dir : 0;
  const fxChangePct = ((exitFx - entryFx) / entryFx) * 100;

  return {
    ...trade,
    side,
    stockPnlUsd,
    stockPnlHome,
    fxPnlHome,
    feesUsd,
    feesHome,
    totalNetPnlHome,
    stockReturnPct,
    fxChangePct,
  };
}

export function summarizeJournal(trades, displayCurrency, fxRates) {
  const normalized = (trades || []).map((t) =>
    displayCurrency && fxRates ? convertTradeToCurrency(t, displayCurrency, fxRates) : t
  );
  const evaluated = normalized.map(evaluateTrade);
  let wins = 0;
  let grossWinHome = 0;
  let grossLossHome = 0;
  let totalStockPnlHome = 0;
  let totalFxPnlHome = 0;
  let totalFeesHome = 0;
  let totalNetPnlHome = 0;

  let cumStock = 0;
  let cumNet = 0;
  const equityCurve = [{ index: 0, label: "Start", cumStockHome: 0, cumNetHome: 0 }];

  evaluated.forEach((ev, idx) => {
    totalStockPnlHome += ev.stockPnlHome;
    totalFxPnlHome += ev.fxPnlHome;
    totalFeesHome += ev.feesHome;
    totalNetPnlHome += ev.totalNetPnlHome;
    if (ev.totalNetPnlHome > 0) {
      wins++;
      grossWinHome += ev.totalNetPnlHome;
    } else if (ev.totalNetPnlHome < 0) {
      grossLossHome += Math.abs(ev.totalNetPnlHome);
    }
    cumStock += ev.stockPnlHome;
    cumNet += ev.totalNetPnlHome;
    equityCurve.push({
      index: idx + 1,
      label: `${ev.symbol} #${idx + 1}`,
      cumStockHome: cumStock,
      cumNetHome: cumNet,
    });
  });

  const count = evaluated.length;
  const winRatePct = count > 0 ? (wins / count) * 100 : 0;
  const profitFactor = grossLossHome > 0 ? grossWinHome / grossLossHome : grossWinHome > 0 ? 9.99 : 0;
  const expectancyHome = count > 0 ? totalNetPnlHome / count : 0;

  return {
    count,
    wins,
    winRatePct,
    profitFactor,
    expectancyHome,
    totalStockPnlHome,
    totalFxPnlHome,
    totalFeesHome,
    totalNetPnlHome,
    evaluated,
    equityCurve,
  };
}

export function estimateWinRateFromJournal(trades, displayCurrency, fxRates) {
  const summary = summarizeJournal(trades, displayCurrency, fxRates);
  // Bayesian / Laplace smoothing against a 52% base rate (weight = 5 trades) so small samples stay realistic
  const priorCount = 5;
  const priorWins = 2.6;
  const smoothed = ((summary.wins + priorWins) / (summary.count + priorCount)) * 100;
  return {
    autoWinRatePct: Math.max(25, Math.min(80, Number(smoothed.toFixed(1)))),
    rawWinRatePct: Number(summary.winRatePct.toFixed(1)),
    sampleSize: summary.count,
  };
}

export function summarizePortfolio(accountEquityHome, trades, displayCurrency, fxRates) {
  const eq = Number.isFinite(Number(accountEquityHome)) && Number(accountEquityHome) > 0 ? Number(accountEquityHome) : 0;
  const summary = summarizeJournal(trades, displayCurrency, fxRates);
  const netLiquidationHome = eq + summary.totalNetPnlHome;
  const portfolioReturnPct = eq > 0 ? (summary.totalNetPnlHome / eq) * 100 : 0;
  return {
    startingEquityHome: eq,
    netLiquidationHome,
    portfolioReturnPct,
    totalNetPnlHome: summary.totalNetPnlHome,
    totalStockPnlHome: summary.totalStockPnlHome,
    totalFxPnlHome: summary.totalFxPnlHome,
    totalFeesHome: summary.totalFeesHome,
    winRatePct: summary.winRatePct,
    profitFactor: summary.profitFactor,
    count: summary.count,
  };
}

function escapeCsvCell(val) {
  let s = String(val ?? "").replace(/\r?\n/g, " ");
  // Prevent CSV formula injection in Excel/Sheets
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function tradesToCsv(trades) {
  const header = "date,symbol,side,shares,entryUsd,exitUsd,entryFx,exitFx,commissionUsd,fxSpreadBps,notes,currency";
  const rows = (trades || []).map((t) =>
    [
      escapeCsvCell(t.date),
      escapeCsvCell(t.symbol),
      escapeCsvCell(t.side),
      Number(t.shares) || 0,
      Number(t.entryUsd) || 0,
      Number(t.exitUsd) || 0,
      Number(t.entryFx) || 1,
      Number(t.exitFx) || 1,
      Number(t.commissionUsd) || 0,
      Number(t.fxSpreadBps) || 0,
      escapeCsvCell(t.notes || ""),
      escapeCsvCell(ALLOWED_CURRENCIES.has(t.currency) ? t.currency : "HUF"),
    ].join(",")
  );
  return `${header}\n${rows.join("\n")}\n`;
}

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseTradesCsv(csvText) {
  const lines = String(csvText || "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const parsed = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 8) continue;
    const symbol = String(cols[1] || "").trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "").slice(0, 10);
    const shares = Number(cols[3]);
    const entryUsd = Number(cols[4]);
    const exitUsd = Number(cols[5]);
    const entryFx = Number(cols[6]);
    const exitFx = Number(cols[7]);
    const validNums = [shares, entryUsd, exitUsd, entryFx, exitFx].every((n) => Number.isFinite(n) && n > 0);
    if (!symbol || !validNums) continue;
    const rawSide = String(cols[2] || "").trim().toUpperCase();
    const rawCurr = String(cols[11] || "").trim().toUpperCase();
    const comm = Number(cols[8]);
    const spread = Number(cols[9]);
    parsed.push({
      id: `imp-${Date.now()}-${i}`,
      date: String(cols[0] || "").slice(0, 16),
      symbol,
      side: rawSide === "SHORT" ? "SHORT" : "LONG",
      currency: ALLOWED_CURRENCIES.has(rawCurr) ? rawCurr : "HUF",
      shares,
      entryUsd,
      exitUsd,
      entryFx,
      exitFx,
      commissionUsd: Number.isFinite(comm) && comm >= 0 ? comm : 0,
      fxSpreadBps: Number.isFinite(spread) && spread >= 0 ? spread : 0,
      notes: String(cols[10] || "").replace(/^'/, "").slice(0, 140),
    });
  }
  return parsed;
}
