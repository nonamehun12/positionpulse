import test from "node:test";
import assert from "node:assert/strict";
import { niceAxis, formatMoney, formatCompact } from "../public/engine/axis.js";
import { FALLBACK_FX, TICKER_CATALOG } from "../public/engine/catalog.js";
import { calculatePosition } from "../public/engine/sizer.js";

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
