import { FALLBACK_FX, TICKER_CATALOG, createCustomTicker } from "../public/engine/catalog.js";

const VALID_TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;
const ALLOWED_BASES = new Set(["USD", "HUF", "EUR", "GBP", "CHF"]);

async function fetchWithTimeout(fetchImpl, url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "PositionPulse/1.0 (+https://vercel.app)" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveFx(fetchImpl) {
  const res = await fetchWithTimeout(
    fetchImpl,
    "https://api.frankfurter.dev/v1/latest?from=USD&to=HUF,EUR,GBP,CHF",
    3200
  );
  if (!res.ok) throw new Error(`FX HTTP ${res.status}`);
  const data = await res.json();
  const rates = data?.rates || {};
  return {
    USD: 1.0,
    HUF: Number(rates.HUF) || FALLBACK_FX.HUF,
    EUR: Number(rates.EUR) || FALLBACK_FX.EUR,
    GBP: Number(rates.GBP) || FALLBACK_FX.GBP,
    CHF: Number(rates.CHF) || FALLBACK_FX.CHF,
  };
}

async function fetchChartSeries(fetchImpl, symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
  const res = await fetchWithTimeout(fetchImpl, url, 3200);
  if (!res.ok) throw new Error(`Chart HTTP ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0] || {};
  const rawCloses = quote.close || [];
  const rawHighs = quote.high || [];
  const rawLows = quote.low || [];
  const bars = [];
  for (let i = 0; i < rawCloses.length; i++) {
    const c = rawCloses[i];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) {
      const h = typeof rawHighs[i] === "number" && Number.isFinite(rawHighs[i]) ? rawHighs[i] : c;
      const l = typeof rawLows[i] === "number" && Number.isFinite(rawLows[i]) ? rawLows[i] : c;
      bars.push({ c, h, l });
    }
  }
  const meta = result?.meta || {};
  if (!bars.length) throw new Error("Empty chart closes");
  const closes = bars.map((b) => b.c);
  const last = Number(meta.regularMarketPrice || closes[closes.length - 1]);
  const idx1m = Math.max(0, closes.length - 22);
  const ret1m = closes[idx1m] > 0 ? ((last - closes[idx1m]) / closes[idx1m]) * 100 : 0;
  const ret3m = closes[0] > 0 ? ((last - closes[0]) / closes[0]) * 100 : 0;
  const high52 = Number(meta.fiftyTwoWeekHigh || Math.max(...closes));

  // Compute 14-day True Range % (ATR%) from live OHLC bars
  const atrWindow = bars.slice(-15);
  let trSum = 0;
  let trCount = 0;
  for (let i = 1; i < atrWindow.length; i++) {
    const prevC = atrWindow[i - 1].c;
    const { h, l, c } = atrWindow[i];
    const tr = Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC));
    if (c > 0 && tr > 0) {
      trSum += (tr / c) * 100;
      trCount++;
    }
  }
  const atrPct = trCount >= 5 ? Math.max(0.5, Math.min(12, Number((trSum / trCount).toFixed(2)))) : null;

  // Daily returns array for live Beta calculation
  const dailyReturns = [];
  for (let i = 1; i < closes.length; i++) {
    dailyReturns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }
  return { last, ret1m, ret3m, high52, atrPct, dailyReturns };
}

function computeBeta(stockRets, benchRets) {
  const n = Math.min(stockRets?.length || 0, benchRets?.length || 0);
  if (n < 10) return null;
  const xs = benchRets.slice(-n);
  const ys = stockRets.slice(-n);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let varX = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    cov += dx * (ys[i] - meanY);
    varX += dx * dx;
  }
  if (varX <= 1e-10) return null;
  const beta = cov / varX;
  if (!Number.isFinite(beta)) return null;
  return Math.max(0.35, Math.min(3.2, Number(beta.toFixed(2))));
}

export function createMarketHandler({ fetchImpl = fetch } = {}) {
  return async function marketHandler(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Vary", "Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site");

    if (req.method !== "GET") {
      return res.status(405).json({ ok: false, error: "Method not allowed" });
    }

    const fetchSite = String(req.headers?.["sec-fetch-site"] || "").toLowerCase();
    const fetchMode = String(req.headers?.["sec-fetch-mode"] || "").toLowerCase();
    if (fetchSite === "cross-site" && fetchMode !== "navigate") {
      return res.status(403).json({ ok: false, error: "Cross-site API access denied" });
    }

    // Batch live refresh for all 12 watchlist tickers + their sector ETFs
    if (String(req.query?.watchlist || "") === "1") {
      const syms = Object.keys(TICKER_CATALOG);
      const etfs = [...new Set(syms.map((s) => TICKER_CATALOG[s].sectorEtf))];
      const [stockResults, etfResults] = await Promise.all([
        Promise.allSettled(syms.map((s) => fetchChartSeries(fetchImpl, s))),
        Promise.allSettled(etfs.map((e) => fetchChartSeries(fetchImpl, e))),
      ]);
      const etfMap = {};
      etfs.forEach((e, i) => {
        if (etfResults[i].status === "fulfilled") etfMap[e] = etfResults[i].value;
      });
      const tickers = {};
      let liveCount = 0;
      syms.forEach((s, i) => {
        const snap = { ...TICKER_CATALOG[s] };
        if (stockResults[i].status === "fulfilled") {
          const d = stockResults[i].value;
          snap.price = Number(d.last.toFixed(2));
          snap.ath = Number(Math.max(snap.ath, d.high52, snap.price).toFixed(2));
          snap.stockRet1m = Number(d.ret1m.toFixed(1));
          snap.stockRet3m = Number(d.ret3m.toFixed(1));
          if (d.atrPct !== null) snap.atrPct = d.atrPct;
          liveCount++;
        }
        const sec = etfMap[snap.sectorEtf];
        if (sec) {
          snap.sectorRet1m = Number(sec.ret1m.toFixed(1));
          snap.sectorRet3m = Number(sec.ret3m.toFixed(1));
        }
        tickers[s] = snap;
      });
      res.setHeader(
        "Cache-Control",
        liveCount > 0 ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store"
      );
      return res.status(200).json({
        ok: true,
        liveCount,
        tickers,
        updatedAt: new Date().toISOString(),
      });
    }

    const rawTicker = String(req.query?.ticker || "NVDA").trim().toUpperCase();
    const rawBase = String(req.query?.base || "HUF").trim().toUpperCase();

    if (!VALID_TICKER_RE.test(rawTicker)) {
      return res.status(400).json({ ok: false, error: "Invalid ticker symbol format" });
    }
    if (!ALLOWED_BASES.has(rawBase)) {
      return res.status(400).json({ ok: false, error: "Unsupported base currency" });
    }

    const isCatalog = Object.hasOwn(TICKER_CATALOG, rawTicker);
    const baseSnap = isCatalog
      ? { ...TICKER_CATALOG[rawTicker] }
      : createCustomTicker(rawTicker);

    // Run FX, stock chart, and sector ETF chart concurrently within a single timeout window
    const [fxRes, stockRes, sectorRes] = await Promise.allSettled([
      fetchLiveFx(fetchImpl),
      fetchChartSeries(fetchImpl, rawTicker),
      fetchChartSeries(fetchImpl, baseSnap.sectorEtf || "SPY"),
    ]);

    let fxRates = { ...FALLBACK_FX };
    let fxSource = "fallback";
    if (fxRes.status === "fulfilled") {
      fxRates = fxRes.value;
      fxSource = "live";
    }

    let quoteSource = "fallback";
    let sectorSource = "fallback";
    if (stockRes.status === "fulfilled") {
      const stockData = stockRes.value;
      baseSnap.price = Number(stockData.last.toFixed(2));
      baseSnap.ath = isCatalog
        ? Number(Math.max(baseSnap.ath, stockData.high52, baseSnap.price).toFixed(2))
        : Number(Math.max(stockData.high52, baseSnap.price).toFixed(2));
      baseSnap.stockRet1m = Number(stockData.ret1m.toFixed(2));
      baseSnap.stockRet3m = Number(stockData.ret3m.toFixed(2));
      if (stockData.atrPct !== null) {
        baseSnap.atrPct = stockData.atrPct;
      }
      if (!isCatalog) {
        baseSnap.analystTarget = Number((baseSnap.price * 1.18).toFixed(2));
      }
      quoteSource = "live";
    }
    if (sectorRes.status === "fulfilled") {
      const sectorData = sectorRes.value;
      baseSnap.sectorRet1m = Number(sectorData.ret1m.toFixed(2));
      baseSnap.sectorRet3m = Number(sectorData.ret3m.toFixed(2));
      if (!isCatalog && stockRes.status === "fulfilled") {
        const liveBeta = computeBeta(stockRes.value.dailyReturns, sectorData.dailyReturns);
        if (liveBeta !== null) baseSnap.beta = liveBeta;
      }
      sectorSource = "live";
    }

    const fullyLive = fxSource === "live" && quoteSource === "live";
    res.setHeader(
      "Cache-Control",
      fullyLive ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store"
    );
    return res.status(200).json({
      ok: true,
      base: rawBase,
      isCustom: !isCatalog,
      fxSource,
      quoteSource,
      sectorSource,
      fxRates,
      ticker: baseSnap,
      updatedAt: new Date().toISOString(),
    });
  };
}

export default createMarketHandler();
