# PositionPulse — FX-Aware Trading Position Sizer, 0–100 Setup Scorer & Trade Journal

**Built for Global FinTech Innovation Challenge 2026 & ArgosX Most Secure Build**  
- **Live App (Vercel):** *(updated upon production deploy)*
- **Automated Test Suite:** `npm test` (**21 / 21 tests passing**, zero runtime dependencies)

## Problem
Non-USD traders trading US equities (e.g., HUF, EUR, GBP, or CHF-denominated Interactive Brokers accounts) face two blind spots:
1. **FX Translation & Fee Drag:** A green USD stock trade can lose money in home currency if USD weakens, while IBKR commissions and FX conversion spreads shift the true breakeven price.
2. **Unstructured Setup Screening:** Traders size positions without jointly evaluating analyst upside, distance from All-Time High, sector relative strength (leading vs. lagging the sector ETF), Beta/ATR stop-tightness, and earnings gap risk.

## Core Capabilities
- **Live ECB FX + Equity Proxy (`/api/market`):** Fetches real-time ECB FX rates (`USD/HUF`, `USD/EUR`, `USD/GBP`, `USD/CHF`) and 3M stock/sector ETF data with strict regex input validation, `Sec-Fetch-Site` resource isolation, and 3.5s automatic fallback to 12 verified US benchmarks (`NVDA`, `MSFT`, `AAPL`, `META`, `AMZN`, `TSLA`, `AMD`, `GOOGL`, `PLTR`, `VRT`, `ALAB`, `CLS`).
- **FX-Aware Position Sizer:** Computes integer shares (capped by both Risk % and buying power), USD & home-currency exposure, R:R ratio, Half-Kelly optimal size, round-trip IBKR + FX spread drag, True Breakeven Price, and Beta/ATR tight-stop + earnings trap warnings.
- **0–100 Multi-Factor & Sector-Relative Scorer:** Transparent 5-pillar weighted score (Analyst Consensus 20%, ATH Structure 15%, Sector Relative Strength vs. ETF 20%, R:R vs. Beta & Earnings 25%, News Sentiment 20%) with SVG Price Ladder and 1M/3M Sector Comparison charts.
- **FX-Decomposed Trade Journal:** Splits every trade's home-currency P&L into **Stock Alpha** vs. **FX Translation P&L** vs. **Fees**, renders a dual Stock-Only vs. FX-Adjusted equity curve, persists in `localStorage`, and supports formula-injection-safe CSV import/export.
- **Hardened Security Posture (ArgosX):** Enforces strict `Content-Security-Policy` (`script-src 'self'`, `style-src 'self'`, zero `'unsafe-inline'`), `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`, and zero `innerHTML` DOM sinks.

## Run Locally & Test
```bash
npm test
```
