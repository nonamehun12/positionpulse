import test from "node:test";
import assert from "node:assert/strict";
import { IBKR_FEE_TIERS, FALLBACK_FX, TICKER_CATALOG } from "../public/engine/catalog.js";
import { calculatePosition } from "../public/engine/sizer.js";
import { scoreSetup } from "../public/engine/scorer.js";
import {
  SAMPLE_TRADES,
  summarizeJournal,
  estimateWinRateFromJournal,
  summarizePortfolio,
} from "../public/engine/journal.js";
import { createMarketHandler } from "../api/market.js";
import { createBacktestHandler } from "../api/backtest.js";

function makeMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = null;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; },
  };
}

test("IBKR v2: catalog exposes realistic IBKR fee tiers and SAMPLE_TRADES use realistic IBKR fees", () => {
  assert.ok(IBKR_FEE_TIERS?.ibkr_tiered, "Missing ibkr_tiered preset");
  assert.ok(IBKR_FEE_TIERS.ibkr_tiered.commissionUsd <= 1.0, "IBKR Tiered RT fee should be <= $1.00");
  assert.ok(IBKR_FEE_TIERS.ibkr_tiered.fxSpreadBps <= 5, "IBKR Auto-FX spread should be <= 5 bps");
  assert.ok(IBKR_FEE_TIERS?.ibkr_fixed && IBKR_FEE_TIERS?.retail_bank);
  for (const t of SAMPLE_TRADES) {
    assert.ok(t.commissionUsd <= 1.0, `Sample trade ${t.symbol} commission too high: ${t.commissionUsd}`);
    assert.ok(t.fxSpreadBps <= 5, `Sample trade ${t.symbol} FX spread too high: ${t.fxSpreadBps}`);
  }
});

test("IBKR v2: estimateWinRateFromJournal smooths small samples and summarizePortfolio computes Net Liq & Total P&L", () => {
  const wr = estimateWinRateFromJournal(SAMPLE_TRADES, "HUF", FALLBACK_FX);
  assert.ok(wr.autoWinRatePct >= 50 && wr.autoWinRatePct <= 75, `Expected Bayesian-smoothed win rate (50-75%), got ${wr.autoWinRatePct}`);
  assert.equal(wr.sampleSize, SAMPLE_TRADES.length);

  const port = summarizePortfolio(8_000_000, SAMPLE_TRADES, "HUF", FALLBACK_FX);
  const j = summarizeJournal(SAMPLE_TRADES, "HUF", FALLBACK_FX);
  assert.equal(Math.round(port.totalNetPnlHome), Math.round(j.totalNetPnlHome));
  assert.equal(Math.round(port.netLiquidationHome), Math.round(8_000_000 + j.totalNetPnlHome));
  assert.ok(Number.isFinite(port.portfolioReturnPct));
});

test("IBKR v2: scoreSetup computes Catch-Up Potential Gain (rewarding ATH pullback + sector lag) and Target Hit Probability", () => {
  // Lagging quality stock with ATH pullback (AMD: -39% from ATH, -6.6% vs SMH, 81% Buy)
  const amdPos = calculatePosition({
    side: "LONG", homeCurrency: "HUF", fxRate: 342, accountEquityHome: 8_000_000,
    riskPct: 1, entryUsd: 138.2, stopUsd: 127.0, targetUsd: 176.0, winRatePct: 58,
    commissionUsd: 0.70, fxSpreadBps: 3, beta: 1.85, atrPct: 3.6, daysToEarnings: 35,
  });
  const amdScore = scoreSetup(TICKER_CATALOG.AMD, amdPos);
  assert.ok(amdScore.potential, "scoreSetup must return potential & probability object");
  assert.ok(amdScore.potential.athReclaimGainPct > 5, "ATH pullback should contribute positive catch-up gain");
  assert.ok(amdScore.potential.sectorCatchUpGainPct > 2, "Sector lag on quality stock should contribute positive catch-up gain");
  assert.ok(amdScore.potential.blendedPotentialGainPct > 15, `Expected strong blended potential gain for AMD, got ${amdScore.potential.blendedPotentialGainPct}`);
  assert.ok(amdScore.potential.targetHitChancePct >= 15 && amdScore.potential.targetHitChancePct <= 85);
  assert.ok(amdScore.potential.breakevenChancePct > 0 && amdScore.potential.breakevenChancePct < 60);
  assert.ok(Number.isFinite(amdScore.potential.expectedValueHome));
});

test("IBKR v2: /api/market computes live ATR% and Beta from 3M OHLC series for custom tickers", async () => {
  // Construct 30 synthetic daily bars for custom ticker MYSTK (higher vol, ~2x moves vs SPY)
  const spyCloses = [500];
  const stkCloses = [80];
  for (let i = 1; i < 30; i++) {
    const spyMove = i % 2 === 0 ? 1.007 : 0.995;
    const stkMove = i % 2 === 0 ? 1.015 : 0.988;
    spyCloses.push(Number((spyCloses[i - 1] * spyMove).toFixed(2)));
    stkCloses.push(Number((stkCloses[i - 1] * stkMove).toFixed(2)));
  }
  const stkHighs = stkCloses.map((c) => c * 1.022);
  const stkLows = stkCloses.map((c) => c * 0.978);

  const mockFetch = async (url) => {
    if (url.includes("frankfurter")) {
      return { ok: true, json: async () => ({ rates: { HUF: 342, EUR: 0.93, GBP: 0.78, CHF: 0.86 } }) };
    }
    if (url.includes("/MYSTK?")) {
      return {
        ok: true,
        json: async () => ({
          chart: {
            result: [{
              meta: { regularMarketPrice: stkCloses.at(-1), fiftyTwoWeekHigh: Math.max(...stkHighs) },
              indicators: { quote: [{ close: stkCloses, high: stkHighs, low: stkLows }] },
            }],
          },
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        chart: {
          result: [{
            meta: { regularMarketPrice: spyCloses.at(-1), fiftyTwoWeekHigh: Math.max(...spyCloses) },
            indicators: { quote: [{ close: spyCloses, high: spyCloses.map((c) => c * 1.006), low: spyCloses.map((c) => c * 0.994) }] },
          }],
        },
      }),
    };
  };

  const res = makeMockRes();
  await createMarketHandler({ fetchImpl: mockFetch })(
    { method: "GET", query: { ticker: "MYSTK", base: "HUF" }, headers: { "sec-fetch-site": "same-origin" } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.body.ticker.atrPct, 2.8, "Custom ticker ATR% should be computed from live OHLC, not hardcoded 2.8");
  assert.ok(res.body.ticker.atrPct > 3.5 && res.body.ticker.atrPct < 6.5, `Expected ~4.4% ATR, got ${res.body.ticker.atrPct}`);
  assert.notEqual(res.body.ticker.beta, 1.35, "Custom ticker Beta should be computed vs benchmark, not hardcoded 1.35");
});

test("IBKR v2: /api/backtest computes real historical backward trade with FX decomposition & validates inputs", async () => {
  const mockFetch = async (url) => {
    if (url.includes("frankfurter")) {
      return {
        ok: true,
        json: async () => ({
          rates: {
            "2026-10-01": { HUF: 360.0, EUR: 0.91, GBP: 0.77, CHF: 0.85 },
            "2026-12-24": { HUF: 342.0, EUR: 0.935, GBP: 0.783, CHF: 0.865 },
          },
        }),
      };
    }
    // Yahoo 1y chart mock
    const ts = [
      Math.floor(Date.parse("2026-10-01T14:30:00Z") / 1000),
      Math.floor(Date.parse("2026-11-01T14:30:00Z") / 1000),
      Math.floor(Date.parse("2026-12-24T14:30:00Z") / 1000),
    ];
    return {
      ok: true,
      json: async () => ({
        chart: {
          result: [{
            timestamp: ts,
            indicators: { quote: [{ close: [120.0, 110.0, 144.0] }] },
          }],
        },
      }),
    };
  };

  const handler = createBacktestHandler({ fetchImpl: mockFetch });

  // Reject XSS ticker or inverted dates
  const badRes = makeMockRes();
  await handler({ method: "GET", query: { ticker: "<svg>", start: "2026-10-01", end: "2026-12-24", base: "HUF" }, headers: {} }, badRes);
  assert.equal(badRes.statusCode, 400);

  const invertedRes = makeMockRes();
  await handler({ method: "GET", query: { ticker: "NVDA", start: "2026-12-24", end: "2026-10-01", base: "HUF" }, headers: {} }, invertedRes);
  assert.equal(invertedRes.statusCode, 400);

  // Valid backward backtest
  const okRes = makeMockRes();
  await handler({
    method: "GET",
    query: { ticker: "NVDA", start: "2026-10-01", end: "2026-12-24", base: "HUF", side: "LONG", shares: "30", commissionUsd: "0.70", fxSpreadBps: "3" },
    headers: { "sec-fetch-site": "same-origin" },
  }, okRes);
  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.body.ok, true);
  assert.equal(okRes.body.trade.entryUsd, 120);
  assert.equal(okRes.body.trade.exitUsd, 144);
  assert.equal(okRes.body.trade.entryFx, 360);
  assert.equal(okRes.body.trade.exitFx, 342);
  assert.ok(okRes.body.metrics.stockPnlHome > 0, "Stock alpha should be positive (+20%)");
  assert.ok(okRes.body.metrics.fxPnlHome < 0, "FX translation should be negative (USD/HUF fell 360 -> 342)");
  assert.ok(okRes.body.maxDrawdownPct < 0, "Should report intra-trade max drawdown (120 -> 110 = -8.3%)");
});
