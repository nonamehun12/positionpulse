import test from "node:test";
import assert from "node:assert/strict";
import { niceAxis, formatMoney, formatCompact } from "../public/engine/axis.js";
import { FALLBACK_FX, TICKER_CATALOG } from "../public/engine/catalog.js";
import { calculatePosition } from "../public/engine/sizer.js";
import { scoreSetup } from "../public/engine/scorer.js";
import { evaluateTrade, summarizeJournal, tradesToCsv, parseTradesCsv, SAMPLE_TRADES } from "../public/engine/journal.js";

test("niceAxis returns clean rounded ascending ticks covering [rawMin, rawMax]", () => {
  const ax = niceAxis(-14250, 287400, 4);
  assert.ok(ax.min <= -14250);
  assert.ok(ax.max >= 287400);
  assert.ok(ax.values.length >= 4 && ax.values.length <= 7);
  assert.equal(ax.step % 50000, 0, `Expected round step, got ${ax.step}`);
  for (let i = 1; i < ax.values.length; i++) {
    assert.ok(ax.values[i] > ax.values[i - 1]);
  }
});

test("niceAxis handles zero-span ranges without NaN or infinite loops", () => {
  const ax = niceAxis(100, 100, 4);
  assert.ok(ax.max > ax.min);
  assert.ok(ax.values.every(Number.isFinite));
});

test("formatMoney formats HUF with 0 decimals and USD/EUR/GBP/CHF with 2 decimals", () => {
  assert.equal(formatMoney(125432.8, "HUF"), "125,433 Ft");
  assert.equal(formatMoney(-4500, "HUF"), "-4,500 Ft");
  assert.equal(formatMoney(145.5, "USD"), "$145.50");
  assert.equal(formatMoney(-23.4, "EUR"), "-€23.40");
  assert.equal(formatMoney(99.1, "GBP"), "£99.10");
  assert.equal(formatMoney(10, "CHF"), "CHF 10.00");
});

test("formatCompact abbreviates millions and thousands cleanly", () => {
  assert.equal(formatCompact(2500000, "HUF"), "2.5M Ft");
  assert.equal(formatCompact(-150000, "HUF"), "-150k Ft");
  assert.equal(formatCompact(12500, "USD"), "$12.5k");
});

test("catalog provides all 5 FX currencies and 12 core US tickers with required metrics", () => {
  for (const c of ["USD", "HUF", "EUR", "GBP", "CHF"]) {
    assert.ok(FALLBACK_FX[c] > 0);
  }
  const keys = Object.keys(TICKER_CATALOG);
  assert.ok(keys.length >= 12);
  for (const sym of ["NVDA", "MSFT", "AAPL", "VRT", "ALAB", "CLS"]) {
    const t = TICKER_CATALOG[sym];
    assert.ok(t && t.price > 0 && t.ath >= t.price && t.sectorEtf);
  }
});

test("calculatePosition computes exact Long shares, HUF risk, R:R, Half-Kelly, and true breakeven", () => {
  const res = calculatePosition({
    side: "LONG",
    homeCurrency: "HUF",
    fxRate: 380,
    accountEquityHome: 10_000_000,
    riskPct: 1.0,
    entryUsd: 100,
    stopUsd: 92,
    targetUsd: 124,
    winRatePct: 52,
    commissionUsd: 2.0,
    fxSpreadBps: 20,
    beta: 1.4,
    atrPct: 3.2,
    daysToEarnings: 25,
  });
  assert.equal(res.valid, true);
  // Risk budget = 100,000 HUF / 380 = $263.16; risk/share = $8 -> 32 shares (accounting for fees)
  assert.ok(res.shares >= 31 && res.shares <= 33);
  assert.equal(Number(res.rrRatio.toFixed(2)), 3.0);
  assert.ok(res.trueBreakevenUsd > 100, "Breakeven must sit above entry due to commission + FX spread");
  assert.ok(res.kellyHalfPct > 0 && res.kellyHalfPct < res.kellyFullPct);
  assert.equal(res.stopTooTight, false);
  assert.equal(res.earningsTrap, false);
});

test("calculatePosition supports SHORT setups (stop > entry > target)", () => {
  const res = calculatePosition({
    side: "SHORT",
    homeCurrency: "EUR",
    fxRate: 0.92,
    accountEquityHome: 25_000,
    riskPct: 1.0,
    entryUsd: 200,
    stopUsd: 215,
    targetUsd: 155,
    winRatePct: 50,
    commissionUsd: 2.0,
    fxSpreadBps: 15,
    beta: 1.5,
    atrPct: 3.0,
    daysToEarnings: 30,
  });
  assert.equal(res.valid, true);
  assert.ok(res.shares > 0);
  assert.equal(Number(res.rrRatio.toFixed(2)), 3.0);
  assert.ok(res.trueBreakevenUsd < 200, "Short breakeven must sit below entry due to fees");
});

test("Review Focus #1: calculatePosition rejects degenerate stops/targets without NaN or Infinity", () => {
  const badLong = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 380, accountEquityHome: 5_000_000,
    riskPct: 1, entryUsd: 100, stopUsd: 100, targetUsd: 120, winRatePct: 50,
    commissionUsd: 2, fxSpreadBps: 20, beta: 1.2, atrPct: 3, daysToEarnings: 20,
  });
  assert.equal(badLong.valid, false);
  assert.ok(badLong.error && badLong.error.length > 5);
  assert.equal(badLong.shares, 0);

  const badShort = calculatePosition({
    side: "SHORT", homeCurrency: "USD", fxRate: 1, accountEquityHome: 10_000,
    riskPct: 1, entryUsd: 100, stopUsd: 95, targetUsd: 80, winRatePct: 50,
    commissionUsd: 1, fxSpreadBps: 0, beta: 1, atrPct: 2, daysToEarnings: 20,
  });
  assert.equal(badShort.valid, false);
});

test("Review Focus #5: calculatePosition flags tight stop on high-Beta stock and imminent earnings", () => {
  const res = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 380, accountEquityHome: 8_000_000,
    riskPct: 1, entryUsd: 150, stopUsd: 147.75, targetUsd: 165, winRatePct: 50,
    commissionUsd: 2, fxSpreadBps: 20, beta: 2.1, atrPct: 4.5, daysToEarnings: 3,
  });
  assert.equal(res.valid, true);
  assert.equal(res.stopTooTight, true);
  assert.equal(res.earningsTrap, true);
});

test("scoreSetup computes bounded 0-100 score, 5 pillars, and LEADING/LAGGING sector status", () => {
  const metaPos = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 342.5, accountEquityHome: 10_000_000,
    riskPct: 1, entryUsd: 736.89, stopUsd: 685.0, targetUsd: 880.0, winRatePct: 55,
    commissionUsd: 0.7, fxSpreadBps: 3, beta: 1.28, atrPct: 3.5, daysToEarnings: 34,
  });
  const metaScore = scoreSetup(TICKER_CATALOG.META, metaPos);
  assert.ok(metaScore.totalScore >= 0 && metaScore.totalScore <= 100);
  assert.equal(metaScore.pillars.length, 5);
  assert.equal(metaScore.sectorStatus, "LEADING SECTOR");
  assert.ok(metaScore.relativeStrength1m > 2);

  const nvdaPos = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 342.5, accountEquityHome: 10_000_000,
    riskPct: 1, entryUsd: 141.83, stopUsd: 127.0, targetUsd: 195.0, winRatePct: 50,
    commissionUsd: 0.7, fxSpreadBps: 3, beta: 1.72, atrPct: 5.3, daysToEarnings: 58,
  });
  const nvdaScore = scoreSetup(TICKER_CATALOG.NVDA, nvdaPos);
  assert.equal(nvdaScore.sectorStatus, "LAGGING SECTOR");
  assert.ok(nvdaScore.relativeStrength1m < -2);
});

test("Review Focus #5: scoreSetup heavily penalizes tight stop + imminent earnings trap", () => {
  const baseTicker = { ...TICKER_CATALOG.NVDA, daysToEarnings: 45 };
  const cleanPos = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 342.5, accountEquityHome: 10_000_000,
    riskPct: 1, entryUsd: 150, stopUsd: 138, targetUsd: 180, winRatePct: 55,
    commissionUsd: 2, fxSpreadBps: 20, beta: 1.72, atrPct: 3.4, daysToEarnings: 45,
  });
  const trapTicker = { ...TICKER_CATALOG.NVDA, daysToEarnings: 3 };
  const trapPos = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 342.5, accountEquityHome: 10_000_000,
    riskPct: 1, entryUsd: 150, stopUsd: 147.8, targetUsd: 156, winRatePct: 55,
    commissionUsd: 2, fxSpreadBps: 20, beta: 2.1, atrPct: 4.5, daysToEarnings: 3,
  });
  const sClean = scoreSetup(baseTicker, cleanPos);
  const sTrap = scoreSetup(trapTicker, trapPos);
  assert.ok(sClean.totalScore - sTrap.totalScore >= 12, `Expected >=12pt penalty, got ${sClean.totalScore} vs ${sTrap.totalScore}`);
  assert.ok(sTrap.warnings.length >= 2);
});

test("scoreSetup caps rating at PASS / POOR R:R when R:R < 1.0", () => {
  const badRrPos = calculatePosition({
    side: "LONG", homeCurrency: "USD", fxRate: 1, accountEquityHome: 20_000,
    riskPct: 1, entryUsd: 150, stopUsd: 130, targetUsd: 162, winRatePct: 55,
    commissionUsd: 2, fxSpreadBps: 0, beta: 1.2, atrPct: 2.5, daysToEarnings: 40,
  });
  const s = scoreSetup(TICKER_CATALOG.NVDA, badRrPos);
  assert.equal(s.rating, "PASS / POOR R:R");
});

test("Review Focus #2: evaluateTrade proves exact FX decomposition when USD crash wipes out stock gain", () => {
  const trade = {
    id: "t1", date: "2026-12-20", symbol: "NVDA", side: "LONG",
    shares: 50, entryUsd: 100, exitUsd: 105, // +5% stock gain ($250)
    entryFx: 400, exitFx: 368, // -8% USD/HUF crash
    commissionUsd: 2, fxSpreadBps: 20, notes: "Breakout trade",
  };
  const ev = evaluateTrade(trade);
  assert.ok(ev.stockPnlHome > 0, "Stock alpha in HUF should be positive");
  assert.ok(ev.fxPnlHome < 0, "FX translation should be strongly negative");
  assert.ok(ev.totalNetPnlHome < 0, "Net HUF P&L should be negative despite +5% stock gain");
  assert.ok(
    Math.abs((ev.stockPnlHome + ev.fxPnlHome - ev.feesHome) - ev.totalNetPnlHome) < 0.01,
    "Exact accounting identity must hold"
  );
});

test("summarizeJournal aggregates win rate, profit factor, FX drag, and cumulative equity curve", () => {
  const summary = summarizeJournal(SAMPLE_TRADES);
  assert.equal(summary.count, SAMPLE_TRADES.length);
  assert.ok(summary.winRatePct >= 0 && summary.winRatePct <= 100);
  assert.ok(Number.isFinite(summary.profitFactor) && summary.profitFactor > 0);
  assert.equal(summary.equityCurve.length, SAMPLE_TRADES.length + 1);
  assert.equal(summary.equityCurve[0].cumNetHome, 0);
});

test("tradesToCsv and parseTradesCsv round-trip safely and neutralize CSV formula injection", () => {
  const malicious = [{
    id: "m1", date: "2026-12-22", symbol: "MSFT", side: "LONG",
    shares: 10, entryUsd: 400, exitUsd: 420, entryFx: 345, exitFx: 342,
    commissionUsd: 2, fxSpreadBps: 15, notes: "=CMD|' /C calc'!A0",
  }];
  const csv = tradesToCsv(malicious);
  assert.ok(!csv.includes(",=CMD"), "Formula prefix must be neutralized on export");
  const parsed = parseTradesCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].symbol, "MSFT");
  assert.equal(parsed[0].shares, 10);
});

test("Review #1: summarizeJournal converts trade FX cleanly when switching homeCurrency from HUF to EUR or USD", () => {
  const eurSummary = summarizeJournal(SAMPLE_TRADES, "EUR", FALLBACK_FX);
  assert.ok(
    Math.abs(eurSummary.totalNetPnlHome) < 5000,
    `Expected realistic EUR net P&L (< €5,000), got ${eurSummary.totalNetPnlHome}`
  );
  const usdSummary = summarizeJournal(SAMPLE_TRADES, "USD", FALLBACK_FX);
  assert.equal(Number(usdSummary.totalFxPnlHome.toFixed(2)), 0, "USD home account should have 0 FX translation P&L");
  assert.ok(Math.abs(usdSummary.totalNetPnlHome) < 6000);
});

test("Review #4: scoreSetup inverts directional pillars and labels for SHORT setups", () => {
  const shortTslaPos = calculatePosition({
    side: "SHORT", homeCurrency: "USD", fxRate: 1, accountEquityHome: 25_000,
    riskPct: 1, entryUsd: 393.52, stopUsd: 425.0, targetUsd: 300.0, winRatePct: 54,
    commissionUsd: 0.7, fxSpreadBps: 0, beta: 2.24, atrPct: 4.7, daysToEarnings: 28,
  });
  const shortTslaScore = scoreSetup(TICKER_CATALOG.TSLA, shortTslaPos);
  assert.ok(shortTslaScore.rating !== "STRONG BUY SETUP", `SHORT setup must not say STRONG BUY SETUP, got ${shortTslaScore.rating}`);

  const shortAmznPos = calculatePosition({
    side: "SHORT", homeCurrency: "USD", fxRate: 1, accountEquityHome: 25_000,
    riskPct: 1, entryUsd: 274.21, stopUsd: 295.0, targetUsd: 210.0, winRatePct: 54,
    commissionUsd: 0.7, fxSpreadBps: 0, beta: 1.18, atrPct: 2.4, daysToEarnings: 39,
  });
  const shortAmznScore = scoreSetup(TICKER_CATALOG.AMZN, shortAmznPos);
  assert.ok(
    shortTslaScore.totalScore > shortAmznScore.totalScore,
    `Overvalued weak-consensus stock (TSLA ${shortTslaScore.totalScore}) should score higher as a SHORT than leading high-conviction stock (AMZN ${shortAmznScore.totalScore})`
  );
});

test("Review #8: parseTradesCsv rejects Infinity values and normalizes lowercase short side", () => {
  const csv = [
    "date,symbol,side,shares,entryUsd,exitUsd,entryFx,exitFx,commissionUsd,fxSpreadBps,notes,currency",
    "2026-12-26,NVDA,LONG,Infinity,150,160,342,340,2,20,bad inf,HUF",
    "2026-12-26,TSLA, short ,15,420,390,0.92,0.91,2,20,clean short,EUR",
  ].join("\n");
  const parsed = parseTradesCsv(csv);
  assert.equal(parsed.length, 1, "Infinity row must be rejected");
  assert.equal(parsed[0].symbol, "TSLA");
  assert.equal(parsed[0].side, "SHORT");
  assert.equal(parsed[0].currency, "EUR");
});
