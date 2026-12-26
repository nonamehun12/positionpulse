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
  const closes = (result?.indicators?.quote?.[0]?.close || []).filter((v) => typeof v === "number" && Number.isFinite(v));
  const meta = result?.meta || {};
  if (!closes.length) throw new Error("Empty chart closes");
  const last = Number(meta.regularMarketPrice || closes[closes.length - 1]);
  const idx1m = Math.max(0, closes.length - 22);
  const ret1m = ((last - closes[idx1m]) / closes[idx1m]) * 100;
  const ret3m = ((last - closes[0]) / closes[0]) * 100;
  const high52 = Number(meta.fiftyTwoWeekHigh || Math.max(...closes));
  return { last, ret1m, ret3m, high52 };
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
      if (!isCatalog) {
        baseSnap.analystTarget = Number((baseSnap.price * 1.18).toFixed(2));
      }
      quoteSource = "live";
    }
    if (sectorRes.status === "fulfilled") {
      const sectorData = sectorRes.value;
      baseSnap.sectorRet1m = Number(sectorData.ret1m.toFixed(2));
      baseSnap.sectorRet3m = Number(sectorData.ret3m.toFixed(2));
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
