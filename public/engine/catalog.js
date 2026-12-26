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
    price: 150.4, ath: 162.8, analystTarget: 182.0, analystBuyPct: 91, beta: 1.72, atrPct: 3.4,
    stockRet1m: 6.4, sectorRet1m: 3.1, stockRet3m: 18.2, sectorRet3m: 11.4,
    daysToEarnings: 58, newsSentiment: 78,
    headline: "Hyperscaler Blackwell Ultra ramp keeps FY27 data-center backlog elevated",
  },
  MSFT: {
    symbol: "MSFT", name: "Microsoft Corp.", sector: "Cloud Software", sectorEtf: "XLK",
    price: 442.0, ath: 468.4, analystTarget: 510.0, analystBuyPct: 93, beta: 0.94, atrPct: 1.6,
    stockRet1m: 2.1, sectorRet1m: 2.8, stockRet3m: 7.5, sectorRet3m: 8.9,
    daysToEarnings: 31, newsSentiment: 72,
    headline: "Azure AI workloads drive steady commercial cloud margin resilience",
  },
  AAPL: {
    symbol: "AAPL", name: "Apple Inc.", sector: "Consumer Tech", sectorEtf: "XLK",
    price: 248.5, ath: 260.1, analystTarget: 268.0, analystBuyPct: 68, beta: 1.12, atrPct: 1.7,
    stockRet1m: 1.8, sectorRet1m: 2.8, stockRet3m: 6.1, sectorRet3m: 8.9,
    daysToEarnings: 33, newsSentiment: 62,
    headline: "Services gross margin offsets gradual hardware replacement cycle",
  },
  META: {
    symbol: "META", name: "Meta Platforms", sector: "Comm. Services", sectorEtf: "XLC",
    price: 622.0, ath: 654.0, analystTarget: 715.0, analystBuyPct: 89, beta: 1.28, atrPct: 2.4,
    stockRet1m: 4.9, sectorRet1m: 2.4, stockRet3m: 14.5, sectorRet3m: 9.2,
    daysToEarnings: 34, newsSentiment: 74,
    headline: "AI ad-ranking lifts impressions and average price per ad across Reels",
  },
  AMZN: {
    symbol: "AMZN", name: "Amazon.com Inc.", sector: "Cloud & Retail", sectorEtf: "XLY",
    price: 226.4, ath: 238.9, analystTarget: 262.0, analystBuyPct: 95, beta: 1.18, atrPct: 2.1,
    stockRet1m: 3.7, sectorRet1m: 2.2, stockRet3m: 12.8, sectorRet3m: 7.4,
    daysToEarnings: 39, newsSentiment: 76,
    headline: "AWS acceleration and regional fulfillment automation expand operating margin",
  },
  TSLA: {
    symbol: "TSLA", name: "Tesla Inc.", sector: "Auto & Autonomy", sectorEtf: "XLY",
    price: 418.0, ath: 488.5, analystTarget: 375.0, analystBuyPct: 48, beta: 2.24, atrPct: 4.8,
    stockRet1m: -4.2, sectorRet1m: 2.2, stockRet3m: 22.0, sectorRet3m: 7.4,
    daysToEarnings: 28, newsSentiment: 52,
    headline: "Energy storage beats estimates while auto gross margins remain closely watched",
  },
  AMD: {
    symbol: "AMD", name: "Advanced Micro Devices", sector: "Semiconductors", sectorEtf: "SMH",
    price: 138.2, ath: 227.3, analystTarget: 176.0, analystBuyPct: 81, beta: 1.85, atrPct: 3.6,
    stockRet1m: -3.5, sectorRet1m: 3.1, stockRet3m: -8.4, sectorRet3m: 11.4,
    daysToEarnings: 35, newsSentiment: 58,
    headline: "MI350 accelerator pipeline strengthens though near-term sector lag persists",
  },
  GOOGL: {
    symbol: "GOOGL", name: "Alphabet Inc.", sector: "Comm. Services", sectorEtf: "XLC",
    price: 196.8, ath: 204.5, analystTarget: 222.0, analystBuyPct: 86, beta: 1.06, atrPct: 1.9,
    stockRet1m: 3.9, sectorRet1m: 2.4, stockRet3m: 15.1, sectorRet3m: 9.2,
    daysToEarnings: 38, newsSentiment: 71,
    headline: "Google Cloud profitability surges alongside Gemini enterprise adoption",
  },
  PLTR: {
    symbol: "PLTR", name: "Palantir Technologies", sector: "AI Enterprise", sectorEtf: "IGV",
    price: 78.5, ath: 84.8, analystTarget: 64.0, analystBuyPct: 36, beta: 2.35, atrPct: 4.9,
    stockRet1m: 11.2, sectorRet1m: 3.4, stockRet3m: 44.0, sectorRet3m: 10.5,
    daysToEarnings: 40, newsSentiment: 69,
    headline: "US commercial AIP contracts surge; stretched valuation drives analyst caution",
  },
  VRT: {
    symbol: "VRT", name: "Vertiv Holdings", sector: "Data-Center Infra", sectorEtf: "XLI",
    price: 124.6, ath: 141.0, analystTarget: 152.0, analystBuyPct: 88, beta: 1.82, atrPct: 3.8,
    stockRet1m: 5.1, sectorRet1m: 1.6, stockRet3m: 19.4, sectorRet3m: 5.2,
    daysToEarnings: 46, newsSentiment: 80,
    headline: "Liquid cooling demand for AI server racks pushes book-to-bill above 1.3x",
  },
  ALAB: {
    symbol: "ALAB", name: "Astera Labs Inc.", sector: "AI Connectivity", sectorEtf: "SMH",
    price: 129.0, ath: 147.2, analystTarget: 154.0, analystBuyPct: 90, beta: 2.15, atrPct: 4.6,
    stockRet1m: 8.6, sectorRet1m: 3.1, stockRet3m: 31.2, sectorRet3m: 11.4,
    daysToEarnings: 44, newsSentiment: 79,
    headline: "PCIe 6 retimer & Scorpio fabric switch orders accelerate with hyperscalers",
  },
  CLS: {
    symbol: "CLS", name: "Celestica Inc.", sector: "AI Hardware EMS", sectorEtf: "XLK",
    price: 102.4, ath: 114.6, analystTarget: 124.0, analystBuyPct: 84, beta: 1.68, atrPct: 3.3,
    stockRet1m: 7.2, sectorRet1m: 2.8, stockRet3m: 26.8, sectorRet3m: 8.9,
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
