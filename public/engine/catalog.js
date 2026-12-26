export const FALLBACK_FX = {
  USD: 1.0,
  HUF: 342.5,
  EUR: 0.92,
  GBP: 0.79,
  CHF: 0.88,
};

export const IBKR_FEE_TIERS = {
  ibkr_tiered: {
    id: "ibkr_tiered",
    label: "IBKR Tiered + Auto-FX ($0.70 RT · 3 bps)",
    commissionUsd: 0.7,
    fxSpreadBps: 3,
  },
  ibkr_fixed: {
    id: "ibkr_fixed",
    label: "IBKR Fixed + Spot FX ($2.00 RT · 2 bps)",
    commissionUsd: 2.0,
    fxSpreadBps: 2,
  },
  retail_bank: {
    id: "retail_bank",
    label: "Retail Broker / Bank ($2.00 RT · 20 bps)",
    commissionUsd: 2.0,
    fxSpreadBps: 20,
  },
};

export const TICKER_CATALOG = {
  NVDA: {
    symbol: "NVDA", name: "NVIDIA Corp.", sector: "Semiconductors", sectorEtf: "SMH",
    price: 141.83, ath: 243.37, analystTarget: 195.0, analystBuyPct: 91, beta: 1.72, atrPct: 5.3,
    stockRet1m: -8.7, sectorRet1m: 5.1, stockRet3m: -37.0, sectorRet3m: -26.0,
    daysToEarnings: 58, newsSentiment: 78,
    headline: "Hyperscaler Blackwell Ultra ramp keeps FY27 data-center backlog elevated",
  },
  MSFT: {
    symbol: "MSFT", name: "Microsoft Corp.", sector: "Cloud Software", sectorEtf: "XLK",
    price: 466.63, ath: 559.15, analystTarget: 545.0, analystBuyPct: 93, beta: 0.94, atrPct: 3.0,
    stockRet1m: -5.9, sectorRet1m: 6.7, stockRet3m: -9.6, sectorRet3m: -14.6,
    daysToEarnings: 31, newsSentiment: 72,
    headline: "Azure AI workloads drive steady commercial cloud margin resilience",
  },
  AAPL: {
    symbol: "AAPL", name: "Apple Inc.", sector: "Consumer Tech", sectorEtf: "XLK",
    price: 345.67, ath: 360.83, analystTarget: 365.0, analystBuyPct: 68, beta: 1.12, atrPct: 1.9,
    stockRet1m: -2.4, sectorRet1m: 6.7, stockRet3m: 1.3, sectorRet3m: -14.6,
    daysToEarnings: 33, newsSentiment: 62,
    headline: "Services gross margin offsets gradual hardware replacement cycle",
  },
  META: {
    symbol: "META", name: "Meta Platforms", sector: "Comm. Services", sectorEtf: "XLC",
    price: 736.89, ath: 779.82, analystTarget: 820.0, analystBuyPct: 89, beta: 1.28, atrPct: 3.5,
    stockRet1m: 24.9, sectorRet1m: 13.0, stockRet3m: -2.0, sectorRet3m: 4.5,
    daysToEarnings: 34, newsSentiment: 76,
    headline: "AI ad-ranking lifts impressions and average price per ad across Reels",
  },
  AMZN: {
    symbol: "AMZN", name: "Amazon.com Inc.", sector: "Cloud & Retail", sectorEtf: "XLY",
    price: 274.21, ath: 287.20, analystTarget: 315.0, analystBuyPct: 95, beta: 1.18, atrPct: 2.4,
    stockRet1m: 8.7, sectorRet1m: 1.1, stockRet3m: 9.8, sectorRet3m: 7.6,
    daysToEarnings: 39, newsSentiment: 78,
    headline: "AWS acceleration and regional fulfillment automation expand operating margin",
  },
  TSLA: {
    symbol: "TSLA", name: "Tesla Inc.", sector: "Auto & Autonomy", sectorEtf: "XLY",
    price: 393.52, ath: 469.40, analystTarget: 360.0, analystBuyPct: 48, beta: 2.24, atrPct: 4.7,
    stockRet1m: 2.3, sectorRet1m: 1.1, stockRet3m: 5.8, sectorRet3m: 7.6,
    daysToEarnings: 28, newsSentiment: 52,
    headline: "Energy storage beats estimates while auto gross margins remain closely watched",
  },
  AMD: {
    symbol: "AMD", name: "Advanced Micro Devices", sector: "Semiconductors", sectorEtf: "SMH",
    price: 481.10, ath: 658.52, analystTarget: 565.0, analystBuyPct: 83, beta: 1.85, atrPct: 6.6,
    stockRet1m: 16.4, sectorRet1m: 5.1, stockRet3m: -23.7, sectorRet3m: -26.0,
    daysToEarnings: 35, newsSentiment: 74,
    headline: "MI350 accelerator share gains drive sharp semiconductor sector outperformance",
  },
  GOOGL: {
    symbol: "GOOGL", name: "Alphabet Inc.", sector: "Comm. Services", sectorEtf: "XLC",
    price: 292.91, ath: 408.61, analystTarget: 355.0, analystBuyPct: 86, beta: 1.06, atrPct: 2.9,
    stockRet1m: 5.0, sectorRet1m: 13.0, stockRet3m: -14.8, sectorRet3m: 4.5,
    daysToEarnings: 38, newsSentiment: 71,
    headline: "Google Cloud profitability surges alongside Gemini enterprise adoption",
  },
  PLTR: {
    symbol: "PLTR", name: "Palantir Technologies", sector: "AI Enterprise", sectorEtf: "IGV",
    price: 208.16, ath: 212.94, analystTarget: 185.0, analystBuyPct: 38, beta: 2.35, atrPct: 4.1,
    stockRet1m: 29.1, sectorRet1m: 10.0, stockRet3m: 9.7, sectorRet3m: -1.1,
    daysToEarnings: 40, newsSentiment: 69,
    headline: "US commercial AIP contracts surge; stretched valuation drives analyst caution",
  },
  VRT: {
    symbol: "VRT", name: "Vertiv Holdings", sector: "Data-Center Infra", sectorEtf: "XLI",
    price: 185.55, ath: 379.94, analystTarget: 245.0, analystBuyPct: 88, beta: 1.82, atrPct: 5.6,
    stockRet1m: 6.7, sectorRet1m: 5.0, stockRet3m: -26.7, sectorRet3m: -0.5,
    daysToEarnings: 46, newsSentiment: 80,
    headline: "Liquid cooling demand for AI server racks pushes book-to-bill above 1.3x",
  },
  ALAB: {
    symbol: "ALAB", name: "Astera Labs Inc.", sector: "AI Connectivity", sectorEtf: "SMH",
    price: 207.05, ath: 499.48, analystTarget: 290.0, analystBuyPct: 90, beta: 2.15, atrPct: 8.5,
    stockRet1m: 8.2, sectorRet1m: 5.1, stockRet3m: -43.2, sectorRet3m: -26.0,
    daysToEarnings: 44, newsSentiment: 79,
    headline: "PCIe 6 retimer & Scorpio fabric switch orders accelerate with hyperscalers",
  },
  CLS: {
    symbol: "CLS", name: "Celestica Inc.", sector: "AI Hardware EMS", sectorEtf: "XLK",
    price: 228.99, ath: 474.03, analystTarget: 295.0, analystBuyPct: 84, beta: 1.68, atrPct: 6.6,
    stockRet1m: 16.5, sectorRet1m: 6.7, stockRet3m: -37.3, sectorRet3m: -14.6,
    daysToEarnings: 32, newsSentiment: 77,
    headline: "800G hyperscale switching demand lifts CCS segment guidance",
  },
};

export function createCustomTicker(symbol, price = 100) {
  const clean = String(symbol || "CUSTOM").toUpperCase().replace(/[^A-Z0-9.-]/g, "").slice(0, 10) || "CUSTOM";
  const p = Number.isFinite(price) && price > 0 ? price : 100;
  return {
    symbol: clean,
    name: `${clean} (Custom Equity)`,
    sector: "US Equities",
    sectorEtf: "SPY",
    price: p,
    ath: Number((p * 1.12).toFixed(2)),
    analystTarget: Number((p * 1.18).toFixed(2)),
    analystBuyPct: 72,
    beta: 1.35,
    atrPct: 2.8,
    stockRet1m: 3.0,
    sectorRet1m: 2.0,
    stockRet3m: 9.0,
    sectorRet3m: 6.5,
    daysToEarnings: 30,
    newsSentiment: 65,
    headline: "Custom ticker snapshot — adjust Entry, Stop, Target, and risk parameters below",
  };
}
