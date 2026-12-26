# PositionPulse — Design Specification

**Date:** 2026-12-26  
**Target Event:** Global FinTech Innovation Challenge 2026 (closes 2026-12-27 @ 08:45 CET) + ArgosX Most Secure Build  
**Target User:** Non-USD active equity traders (e.g., HUF/EUR/GBP/CHF-based IBKR accounts trading USD-denominated US stocks)

## 1. Intent & Why
Non-USD traders trading US equities face two silent edge killers that mainstream brokers and generic calculators obscure:
1. **FX Translation & Fee Drag:** A green USD stock trade can lose money in HUF/EUR if the dollar weakens, and round-trip IBKR commissions + FX conversion spreads shift the true breakeven price.
2. **Unstructured Conviction & Sizing:** Traders enter setups without combining analyst targets, distance from All-Time High, Beta-adjusted volatility noise, sector-relative strength (leading vs. lagging the sector ETF), and earnings proximity into one disciplined `0–100` risk-adjusted conviction gate and position size.

## 2. Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Live ECB FX rates (`USD/HUF`, `USD/EUR`, `USD/GBP`, `USD/CHF`) via Frankfurter API + Vercel serverless `/api/market` endpoint with graceful fallback to a verified 12-ticker dataset (`NVDA`, `MSFT`, `AAPL`, `META`, `AMZN`, `TSLA`, `AMD`, `GOOGL`, `PLTR`, `VRT`, `ALAB`, `CLS`) and custom ticker override.
  - **FX-Aware Position Sizer & Fee Engine:** Account Equity (home currency), Risk %, Entry, Stop-Loss, Take-Profit, IBKR Commission + FX Spread → exact Shares, Position Value (USD & Home), Dollar/Home Risk, R:R Ratio, Half-Kelly optimal fraction, True Breakeven Price, and Beta/ATR Stop-Tightness + Earnings Proximity warnings.
  - **`0–100` Multi-Factor Trade Setup & Sector-Relative Strength Scorer:** Weighted transparent decomposition across Analyst Upside (20%), ATH Pullback Position (15%), Sector Relative Strength vs. Sector ETF over 1M/3M (20%), R:R vs. Beta & Earnings Risk (25%), and News/Earnings Sentiment (20%).
  - **FX-Decomposed Trade Journal:** Log/delete/edit trades with Entry FX & Exit FX, automatically split every trade's home-currency P&L into **Stock Alpha** vs. **FX Translation P&L** vs. **Fees**, render an interactive SVG cumulative equity curve (Stock-Only vs. FX-Adjusted Home Currency), persist in `localStorage`, and support CSV export/import.
  - **Hardened Vercel Security Posture (ArgosX Most Secure Build):** Strict HTTP security headers in `vercel.json` (strict `CSP` without `'unsafe-inline'` scripts, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`), zero `innerHTML` with user-supplied strings, strict query validation in `/api/market`.
- **Non-Goals:** No authentication wall, no brokerage order execution, no paid API keys.
- **Anti-Goals:** Zero crashes/NaNs when offline or rate-limited; zero unrounded chart axes; zero XSS sinks (`innerHTML` on user text); zero broken responsive tables on narrow viewports.

## 3. Approaches Considered
1. **Selected — Modular Static Frontend + Lightweight Vercel Serverless Proxy (`/api/market.js`) + Hardened `vercel.json`:** Zero frontend bundler complexity, live ECB FX + real-time Yahoo/sector enrichment when reachable, rock-solid curated fallback, strict HTTP security headers for ArgosX, full Node TDD coverage for every engine module.
2. **Rejected — GitHub Pages Only:** Cannot customize HTTP response headers (`CSP`, `HSTS`, `Permissions-Policy`, `COOP`), disqualifying the ArgosX Most Secure Build edge, and cannot proxy live stock/sector quotes without CORS failures.
3. **Rejected — Heavy Full-Stack DB Framework:** Unnecessary database/auth complexity that slows down verification before the 08:45 CET cutoff and adds a login barrier for hackathon judges.

## 4. Architecture & Decisions
- Pure ES modules / CommonJS-compatible zero-dependency engine under `src/engine/` (`fx.js`, `sizer.js`, `scorer.js`, `journal.js`, `axis.js`, `catalog.js`) tested via `node --test` BEFORE writing implementation (strict Red-Green-Refactor TDD).
- Serverless API at `api/market.js` with strict regex validation, `Sec-Fetch-Site` resource isolation, and 4s upstream timeout + fallback.
- Frontend under `public/` (`index.html`, `styles.css`, `app.js`, `logo.svg`) built with **Modern Web Guidance** (accessible tabs with shape underline, responsive sticky container-query table, `:user-invalid` form validation, zero unsafe DOM sinks, `tabular-nums`, crisp custom geometric SVG logo).
