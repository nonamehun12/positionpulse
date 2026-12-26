import { FALLBACK_FX, TICKER_CATALOG, createCustomTicker } from "../public/engine/catalog.js";
import { evaluateTrade } from "../public/engine/journal.js";

const VALID_TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_BASES = new Set(["USD", "HUF", "EUR", "GBP", "CHF"]);

async function fetchWithTimeout(fetchImpl, url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "PositionPulse/2.0 (+https://positionpulse.vercel.app)" },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHistoricalStock(fetchImpl, symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  const res = await fetchWithTimeout(fetchImpl, url, 3400);
  if (!res.ok) throw new Error(`Chart HTTP ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  const timestamps = result?.timestamp || [];
  const closes = result?.indicators?.quote?.[0]?.close || [];
  const points = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) {
      const iso = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
      points.push({ date: iso, close: Number(c.toFixed(2)) });
    }
  }
  if (points.length < 2) throw new Error("Insufficient historical bars");
  return points;
}

async function fetchHistoricalFx(fetchImpl, start, end, base) {
  if (base === "USD") {
    return { entryFx: 1.0, exitFx: 1.0, fxSource: "live" };
  }
  const url = `https://api.frankfurter.dev/v1/${encodeURIComponent(start)}..${encodeURIComponent(end)}?from=USD&to=${encodeURIComponent(base)}`;
  const res = await fetchWithTimeout(fetchImpl, url, 3400);
  if (!res.ok) throw new Error(`FX HTTP ${res.status}`);
  const json = await res.json();
  const ratesObj = json?.rates || {};
  const dates = Object.keys(ratesObj).sort();
  if (!dates.length) throw new Error("Empty FX series");
  const entryFx = Number(ratesObj[dates[0]]?.[base]);
  const exitFx = Number(ratesObj[dates[dates.length - 1]]?.[base]);
  if (!Number.isFinite(entryFx) || entryFx <= 0 || !Number.isFinite(exitFx) || exitFx <= 0) {
    throw new Error("Invalid FX values");
  }
  return { entryFx: Number(entryFx.toFixed(4)), exitFx: Number(exitFx.toFixed(4)), fxSource: "live" };
}

export function createBacktestHandler({ fetchImpl = fetch } = {}) {
  return async function backtestHandler(req, res) {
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
    const start = String(req.query?.start || "").trim();
    const end = String(req.query?.end || "").trim();
    const base = String(req.query?.base || "HUF").trim().toUpperCase();
    const side = String(req.query?.side || "LONG").trim().toUpperCase() === "SHORT" ? "SHORT" : "LONG";
    const shares = Math.max(1, Math.min(100000, Math.floor(Number(req.query?.shares) || 20)));
    const commNum = Number(req.query?.commissionUsd);
    const commissionUsd = Number.isFinite(commNum) && commNum >= 0 ? commNum : 0.7;
    const spreadNum = Number(req.query?.fxSpreadBps);
    const fxSpreadBps = base === "USD" ? 0 : (Number.isFinite(spreadNum) && spreadNum >= 0 ? spreadNum : 3);

    if (!VALID_TICKER_RE.test(rawTicker)) {
      return res.status(400).json({ ok: false, error: "Invalid ticker symbol format" });
    }
    if (!ALLOWED_BASES.has(base)) {
      return res.status(400).json({ ok: false, error: "Unsupported base currency" });
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!VALID_DATE_RE.test(start) || !VALID_DATE_RE.test(end) || start >= end) {
      return res.status(400).json({ ok: false, error: "Start date must be strictly before End date (YYYY-MM-DD)" });
    }
    if (start > todayIso || end > todayIso) {
      return res.status(400).json({ ok: false, error: "Backtest dates cannot be in the future" });
    }

    const [stockRes, fxRes] = await Promise.allSettled([
      fetchHistoricalStock(fetchImpl, rawTicker),
      fetchHistoricalFx(fetchImpl, start, end, base),
    ]);

    let entryUsd;
    let exitUsd;
    let actualStart = start;
    let actualEnd = end;
    let maxDrawdownPct = 0;
    let peakGainPct = 0;
    let priceSource = "fallback";

    if (stockRes.status === "fulfilled") {
      const pts = stockRes.value;
      const inRange = pts.filter((p) => p.date >= start && p.date <= end);
      const slice = inRange.length >= 2 ? inRange : pts.slice(-Math.min(pts.length, 30));
      entryUsd = slice[0].close;
      exitUsd = slice[slice.length - 1].close;
      actualStart = slice[0].date;
      actualEnd = slice[slice.length - 1].date;
      const dir = side === "LONG" ? 1 : -1;
      for (const p of slice) {
        const ret = ((p.close - entryUsd) / entryUsd) * 100 * dir;
        if (ret < maxDrawdownPct) maxDrawdownPct = ret;
        if (ret > peakGainPct) peakGainPct = ret;
      }
      priceSource = "live";
    } else {
      const snap = Object.hasOwn(TICKER_CATALOG, rawTicker) ? TICKER_CATALOG[rawTicker] : createCustomTicker(rawTicker);
      exitUsd = snap.price;
      const impliedRet = (snap.stockRet1m || 3) / 100;
      entryUsd = Number((exitUsd / (1 + impliedRet)).toFixed(2));
      maxDrawdownPct = -Number((snap.atrPct * 1.8).toFixed(2));
      peakGainPct = Number(Math.max(0, ((exitUsd - entryUsd) / entryUsd) * 100 * (side === "LONG" ? 1 : -1) + 2.5).toFixed(2));
    }

    let entryFx = FALLBACK_FX[base] || 1;
    let exitFx = FALLBACK_FX[base] || 1;
    let fxSource = "fallback";
    if (fxRes.status === "fulfilled") {
      entryFx = fxRes.value.entryFx;
      exitFx = fxRes.value.exitFx;
      fxSource = fxRes.value.fxSource;
    } else if (base !== "USD") {
      entryFx = Number((exitFx * 1.018).toFixed(4));
    }

    const trade = {
      id: `bt-${Date.now()}`,
      date: actualEnd,
      symbol: rawTicker,
      side,
      currency: base,
      shares,
      entryUsd,
      exitUsd,
      entryFx,
      exitFx,
      commissionUsd,
      fxSpreadBps,
      notes: `Backtest ${actualStart}→${actualEnd}`,
    };
    const metrics = evaluateTrade(trade);

    const fullyLive = priceSource === "live" && fxSource === "live";
    res.setHeader("Cache-Control", fullyLive ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store");
    return res.status(200).json({
      ok: true,
      priceSource,
      fxSource,
      startDate: actualStart,
      endDate: actualEnd,
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      peakGainPct: Number(peakGainPct.toFixed(2)),
      trade,
      metrics,
    });
  };
}

export default createBacktestHandler();
