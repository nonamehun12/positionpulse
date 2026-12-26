# PositionPulse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy **PositionPulse**, a hardened, non-USD FX-aware trading position sizer, `0–100` multi-factor/sector-relative stock setup scorer, and FX-decomposed trade journal on Vercel for **Global FinTech Innovation Challenge 2026** and the **ArgosX Most Secure Build** leaderboard.

**Architecture:** Modular zero-dependency financial engine (`public/engine/*.js`) shared by browser ES modules and Node's built-in `node:test` runner, paired with a hardened Vercel Serverless Function (`api/market.js`) that fetches live ECB FX rates and equity/sector quotes with guaranteed fallback to a verified 12-ticker catalog. Strict HTTP security headers in `vercel.json` and zero `innerHTML` sinks for untrusted input satisfy both Modern Web Guidance and ArgosX security audits.

**Tech Stack:** Vanilla ES Modules (Node 22+ & Modern Browsers), HTML5/CSS3 (Modern Web Guidance: container queries, `:user-invalid`, `tabular-nums`, accessible tabs), Custom SVG Charts, Vercel Serverless Functions (`api/market.js`), `vercel.json` security headers, `node:test` + Playwright headless verification.

**Spec:** `docs/superpowers/specs/2026-12-26-positionpulse-design.md`

## Global Constraints
- Zero runtime npm dependencies (`package.json` has `"type": "module"` and test script only).
- Strictly follow TDD (`RED -> verify fail -> GREEN -> verify pass -> commit`) for every engine and API task.
- Zero `innerHTML` with user-supplied text (use `textContent` / `document.createElement` for all journal rows, ticker inputs, and error banners).
- Zero inline `<script>` tags in `index.html` so `Content-Security-Policy: script-src 'self'` executes with 0 violations.
- All numeric charts must use clean rounded ticks (`niceAxis`) and `font-variant-numeric: tabular-nums`.
- All 4 home currencies (`HUF`, `EUR`, `GBP`, `CHF`) plus `USD` must work seamlessly with live ECB FX rates and deterministic offline fallback.

## Review Focus
1. **Degenerate stop-loss or inverted target (`stop >= entry` for Long, `stop <= entry` for Short, or `entry <= 0`):** Sizer must return a structured validation error (`valid: false`, clear message) and never return `Infinity`, `NaN`, or negative shares.
2. **FX crash during a winning USD trade (e.g., stock +5% in USD while USD/HUF drops -8%):** Journal FX decomposition must prove `stockPnlHome + fxPnlHome - feesHome === totalNetPnlHome` to within `0.01`, clearly surfacing a net home-currency loss despite positive stock alpha.
3. **XSS payload injected into Trade Journal ticker/notes or CSV import (e.g. `<img src=x onerror=alert(1)>`):** Must be rendered strictly via `textContent` (escaped/neutralized) and rejected by ticker sanitizer in `/api/market`.
4. **Upstream FX / Quote API timeout or HTTP 500 during judging:** `/api/market` and client FX fetcher must fall back cleanly within 3.5s to curated verified rates/snapshots with `source: "fallback"` badge and zero uncaught errors.
5. **High-Beta tight stop & Earnings Trap (e.g., 1.5% stop on a Beta 2.1 stock with earnings in 3 days):** Scorer and sizer must flag both warnings (`stopTooTight: true`, `earningsTrap: true`) and penalize the Risk/Volatility sub-score rather than silently issuing a 90+ score.

---

## File Structure
- `package.json` — ESM config (`"type": "module"`) & `"test": "node --test tests/*.test.js"`
- `vercel.json` — Strict security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`) + static output (`public`) + API routing
- `public/engine/axis.js` — Clean rounded axis scaling (`niceAxis`) and multi-currency formatting (`formatCurrency`, `formatCompact`)
- `public/engine/catalog.js` — Verified 12-ticker US equity + Sector ETF reference catalog (`NVDA`, `MSFT`, `AAPL`, `META`, `AMZN`, `TSLA`, `AMD`, `GOOGL`, `PLTR`, `VRT`, `ALAB`, `CLS`) + fallback ECB FX rates
- `public/engine/sizer.js` — FX-aware position sizing, IBKR tiered/fixed fees, FX conversion spread, true breakeven price, Half-Kelly optimal fraction, Beta/ATR stop-tightness check
- `public/engine/scorer.js` — Transparent 5-pillar `0–100` Trade Quality & Sector-Relative Strength scoring engine
- `public/engine/journal.js` — Trade P&L FX decomposition (`Stock Alpha` vs. `FX Translation` vs. `Fees`), portfolio statistics (Win Rate, Profit Factor, Expectancy, Cumulative Equity Series), and safe CSV import/export
- `api/market.js` — Vercel Serverless Function (`GET /api/market?ticker=NVDA&base=HUF`) with strict input validation, `Sec-Fetch-Site` check, live Frankfurter ECB FX + Yahoo chart/sector fetch with 3.5s timeout & catalog fallback
- `public/logo.svg` — Custom geometric SVG brand mark & favicon
- `public/index.html` — Semantic, accessible 3-tab trading workbench (zero inline scripts)
- `public/styles.css` — Institutional dark/light trading desk styling using Modern Web Guidance (`color-scheme`, container-query responsive table, `:user-invalid`, shape-underlined tabs, `tabular-nums`)
- `public/app.js` — Controller wiring live FX/API loading, Position Sizer, `0–100` Setup Screener, SVG Equity & Sector Relative charts, and safe DOM-built Trade Journal (`localStorage`)
- `tests/engine.test.js` — Comprehensive TDD unit suite covering `axis`, `sizer`, `scorer`, `journal`, and all 5 Review Focus edge cases
- `tests/api-and-security.test.js` — Automated tests for `/api/market` handler (validation, fallback, headers), `vercel.json` security header assertions, and DOM ID + zero-`innerHTML`-on-user-data static audit
- `README.md` — Concise architecture, financial formulas, test commands, and live Vercel URL

---

### Task 1: Project Scaffold, `niceAxis`, and Multi-Currency Formatter

**Files:**
- Create: `package.json`
- Create: `public/engine/axis.js`
- Test: `tests/engine.test.js`

**Interfaces:**
- Produces:
  - `niceAxis(rawMin: number, rawMax: number, ticks?: number) -> { min: number, max: number, step: number, values: number[] }`
  - `formatMoney(amount: number, currency: 'USD'|'HUF'|'EUR'|'GBP'|'CHF') -> string`
  - `formatCompact(amount: number, currency: string) -> string`

- [ ] **Step 1: Initialize `package.json` (`"type": "module"`, `"scripts": { "test": "node --test tests/*.test.js" }`) and write failing tests for `niceAxis`, `formatMoney`, and `formatCompact` in `tests/engine.test.js`**
- [ ] **Step 2: Run `npm test` and confirm RED failure (module not found)**
- [ ] **Step 3: Implement `public/engine/axis.js` with clean 1/2/2.5/5/10 tick stepping and currency-aware decimals (`0` decimals for HUF, `2` for USD/EUR/GBP/CHF)**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: scaffold PositionPulse and implement niceAxis & multi-currency formatters`)**

---

### Task 2: Verified 12-Ticker Equity Catalog & FX-Aware Position Sizer (`sizer.js`)

**Files:**
- Create: `public/engine/catalog.js`
- Create: `public/engine/sizer.js`
- Modify: `tests/engine.test.js`

**Interfaces:**
- Produces:
  - `FALLBACK_FX: Record<'USD'|'HUF'|'EUR'|'GBP'|'CHF', number>` (units of currency per 1 USD)
  - `TICKER_CATALOG: Record<string, TickerSnapshot>`
  - `calculatePosition(input: PositionInput) -> PositionResult`
    - Handles both `side: 'LONG' | 'SHORT'`, `homeCurrency`, `fxRate` (home per 1 USD), `accountEquityHome`, `riskPct`, `entryUsd`, `stopUsd`, `targetUsd`, `winRatePct`, `commissionUsd`, `fxSpreadBps`, `beta`, `atrPct`, `daysToEarnings`.
    - Returns `{ valid, error?, shares, positionUsd, positionHome, riskUsd, riskHome, rewardUsd, rewardHome, rrRatio, feeDragUsd, trueBreakevenUsd, kellyFullPct, kellyHalfPct, kellyShares, stopDistPct, expectedDailyNoisePct, stopTooTight, earningsTrap }`.

- [ ] **Step 1: Add failing tests to `tests/engine.test.js` covering:**
  - Exact Long sizing in HUF (e.g., 10,000,000 HUF account, 1% risk = 100,000 HUF at 380 HUF/USD → ~`$263.16` risk budget → exact integer shares, R:R, Half-Kelly, true breakeven above entry including commission + FX spread).
  - Exact Short sizing (`stop > entry > target`).
  - **Review Focus #1:** Rejects `stop >= entry` (Long), `stop <= entry` (Short), `entry <= 0`, or `fxRate <= 0` with `valid: false` and zero `NaN`/`Infinity`.
  - **Review Focus #5:** Flags `stopTooTight: true` when stop distance `< 0.85 * atrPct` and `earningsTrap: true` when `daysToEarnings <= 7`.
- [ ] **Step 2: Run `npm test` and confirm RED failure**
- [ ] **Step 3: Implement `public/engine/catalog.js` and `public/engine/sizer.js`**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: add 12-ticker catalog and FX-aware position sizer with IBKR fee & volatility guards`)**

---

### Task 3: `0–100` Multi-Factor Trade Setup & Sector-Relative Scorer (`scorer.js`)

**Files:**
- Create: `public/engine/scorer.js`
- Modify: `tests/engine.test.js`

**Interfaces:**
- Consumes: `TickerSnapshot` fields (`price`, `ath`, `analystTarget`, `analystBuyPct`, `beta`, `stockRet1m`, `sectorRet1m`, `stockRet3m`, `sectorRet3m`, `newsSentiment`, `daysToEarnings`, `atrPct`) + `PositionResult` (`rrRatio`, `stopTooTight`, `earningsTrap`)
- Produces:
  - `scoreSetup(ticker: TickerSnapshot, position: PositionResult) -> SetupScore`
    - Returns `{ totalScore, rating: 'STRONG BUY SETUP'|'CONSTRUCTIVE'|'NEUTRAL / SELECTIVE'|'PASS / POOR R:R', sectorStatus: 'LEADING SECTOR'|'IN LINE'|'LAGGING SECTOR', relativeStrength1m, relativeStrength3m, distFromAthPct, analystUpsidePct, pillars: Array<{ key, label, weight, score, summary }>, warnings: string[] }`.

- [ ] **Step 1: Add failing tests to `tests/engine.test.js` covering:**
  - Score stays strictly bounded in `[0, 100]` and weighted pillar sum matches `totalScore`.
  - Sector relative strength correctly classifies `stockRet1m - sectorRet1m > 2%` as `'LEADING SECTOR'` and `< -2%` as `'LAGGING SECTOR'`.
  - High-Beta tight stop + earnings within 5 days adds explicit warnings and lowers total score by ≥12 points vs. clean setup (**Review Focus #5**).
  - Poor R:R (`< 1.0`) caps rating at `'PASS / POOR R:R'`.
- [ ] **Step 2: Run `npm test` and confirm RED failure**
- [ ] **Step 3: Implement `public/engine/scorer.js`**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: add 0-100 multi-factor setup & sector-relative strength scorer`)**

---

### Task 4: FX-Decomposed Trade Journal & Safe CSV Engine (`journal.js`)

**Files:**
- Create: `public/engine/journal.js`
- Modify: `tests/engine.test.js`

**Interfaces:**
- Produces:
  - `evaluateTrade(trade: TradeRecord) -> EvaluatedTrade`
    - Exact FX decomposition identity:
      - `costHome = shares * entryUsd * entryFx`
      - `proceedsHome = shares * exitUsd * exitFx` (Long; inverted for Short)
      - `stockPnlUsd = (exitUsd - entryUsd) * shares * dir`
      - `stockPnlHome = stockPnlUsd * entryFx`
      - `fxPnlHome = proceedsHome - costHome - stockPnlHome` *(exact translation gain/loss on capital & profit)*
      - `feesHome = (commissionUsd + (shares * entryUsd + shares * exitUsd) * (fxSpreadBps / 10000)) * exitFx`
      - `totalNetPnlHome = stockPnlHome + fxPnlHome - feesHome`
  - `summarizeJournal(trades: TradeRecord[]) -> JournalStats` (`winRatePct`, `profitFactor`, `expectancyHome`, `totalStockPnlHome`, `totalFxPnlHome`, `totalFeesHome`, `totalNetPnlHome`, `equityCurve: Array<{ index, label, cumStockHome, cumNetHome }>`)
  - `tradesToCsv(trades: TradeRecord[]) -> string` & `parseTradesCsv(csv: string) -> TradeRecord[]` (sanitizes ticker/notes, strips formula injection prefixes `=+-@` on CSV export!)

- [ ] **Step 1: Add failing tests to `tests/engine.test.js` covering:**
  - **Review Focus #2:** Winning USD trade (`+5%` stock) where `USD/HUF` drops `-8%` produces positive `stockPnlHome`, negative `fxPnlHome`, negative `totalNetPnlHome`, and satisfies `Math.abs((stockPnlHome + fxPnlHome - feesHome) - totalNetPnlHome) < 0.01`.
  - Journal summary calculates exact win rate, profit factor, cumulative stock-only vs. FX-adjusted equity series.
  - CSV round-trip (`tradesToCsv` → `parseTradesCsv`) preserves trades and neutralizes CSV formula injection (`=CMD`).
- [ ] **Step 2: Run `npm test` and confirm RED failure**
- [ ] **Step 3: Implement `public/engine/journal.js`**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: add FX-decomposed trade journal engine and safe CSV import/export`)**

---

### Task 5: Hardened Vercel Serverless Market API (`api/market.js`) & `vercel.json` Security Headers

**Files:**
- Create: `api/market.js`
- Create: `vercel.json`
- Create: `tests/api-and-security.test.js`

**Interfaces:**
- Produces:
  - `GET /api/market?ticker=NVDA&base=HUF` → JSON `{ ok: true, fxSource: 'live'|'fallback', quoteSource: 'live'|'fallback', fxRates, ticker: TickerSnapshot, updatedAt }`
  - Rejects invalid ticker/currency with HTTP `400`, non-GET methods with `405`, and disallowed cross-site `Sec-Fetch-Site` API calls with `403`.
  - Sets `X-Content-Type-Options: nosniff`, `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`, `Vary: Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site`.

- [ ] **Step 1: Write failing tests in `tests/api-and-security.test.js` covering:**
  - Valid ticker (`NVDA`, `HUF`) returns `200` with finite FX rates and ticker snapshot (even when mock `fetch` rejects — **Review Focus #4**!).
  - XSS / injection ticker (`<script>alert(1)</script>`, `../../etc/passwd`) returns `400` (**Review Focus #3**).
  - Non-GET method returns `405`.
  - `vercel.json` contains strict `Content-Security-Policy` (no `'unsafe-inline'` in `script-src`, includes `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.
- [ ] **Step 2: Run `npm test` and confirm RED failure**
- [ ] **Step 3: Implement `api/market.js` and `vercel.json`**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: add hardened /api/market serverless proxy and strict vercel.json security headers`)**

---

### Task 6: Branded UI, Accessible Modern Web Components & Safe DOM Wiring (`public/*`)

**Files:**
- Create: `public/logo.svg`
- Create: `public/index.html`
- Create: `public/styles.css`
- Create: `public/app.js`
- Modify: `tests/api-and-security.test.js`

**Interfaces:**
- Consumes: `public/engine/{axis,catalog,sizer,scorer,journal}.js` + `GET /api/market`
- Modern Web Guidance checklist implemented:
  - Semantic tabs (`role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-selected`, shape underline `::after`, arrow-key navigation).
  - Responsive sticky container-query Trade Journal table (`tabindex="0"`, `role="region"`, `container-type: inline-size`, `@container (width < 640px)` stacked layout).
  - `:user-invalid` / `:user-valid` post-interaction validation + `aria-invalid` sync.
  - `color-scheme: dark light` + clean Dark/Light theme toggle without inline FOUC script (keeps `script-src 'self'` strict!).
  - **Zero `innerHTML` with user-controlled strings** — all journal rows, warnings, and custom ticker labels built via `document.createElement` + `textContent`.

- [ ] **Step 1: Add failing static security & DOM integrity tests to `tests/api-and-security.test.js`:**
  - Verify zero inline `<script>` blocks and zero `on*=` inline event attributes in `public/index.html`.
  - Verify every `getElementById(...)` in `public/app.js` exists in `public/index.html`.
  - Verify `public/app.js` does not assign untrusted journal/ticker text via `innerHTML`.
- [ ] **Step 2: Run `npm test` and confirm RED failure**
- [ ] **Step 3: Create `public/logo.svg`, `public/index.html`, `public/styles.css`, and `public/app.js`**
- [ ] **Step 4: Run `npm test` and confirm GREEN pass**
- [ ] **Step 5: Commit (`feat: build PositionPulse UI with Modern Web Guidance and zero-XSS DOM rendering`)**

---

### Task 7: GitHub Push, Vercel Production Deployment, Live Verification & Branded Demo Media

**Files:**
- Create: `README.md`
- Output: `/Users/lacus/Downloads/erasmus/devpost-media/positionpulse/{01..03}.png` + `positionpulse-demo.mp4` (`>= 48s`, branded logo intro/outro + step captions) + copy-paste submission sheet

- [ ] **Step 1: Write `README.md`, run full `npm test` (confirm 100% pass, 0 failures), push public repo `nonamehun12/positionpulse` to GitHub**
- [ ] **Step 2: Deploy `positionpulse` to Vercel production via Vercel MCP (`create_deployment`)**
- [ ] **Step 3: Run live verification against the deployed Vercel URL:**
  - Verify `HTTP 200` on `/` and `/api/market?ticker=NVDA&base=HUF`
  - Verify all 8 security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`) via `curl -sI`
  - Verify Playwright headless walkthrough across all 3 tabs + trade logging + XSS test input produces **0 console errors, 0 CSP violations, 0 page errors**
- [ ] **Step 4: Capture 3 Retina PNG screenshots + `>= 48s` branded, step-captioned MP4 demo video (`ffprobe` verified), visually inspect all 3 screenshots via `read_file`, and verify ArgosX scan URL readiness**
- [ ] **Step 5: Hand over live Vercel URL, ArgosX scan instructions (`GIL-FINTECH26`), YouTube + Devpost copy-paste pack, and GIL post-submission reply**

---

## Self-Review Check (Completed)
1. **Spec coverage:** Every requirement (live FX + fallback, IBKR fees, true breakeven, Kelly sizer, Beta/ATR & earnings guards, `0–100` 5-pillar score, sector relative performance vs. ETF, FX-decomposed trade journal, CSV export/import, Vercel security headers for ArgosX, tests, demo media) maps directly to Tasks 1–7.
2. **Step clarity:** Every task defines exact file paths, interfaces, TDD red-green-commit steps, and verification commands.
3. **Type consistency:** `TickerSnapshot`, `PositionInput`/`PositionResult`, `SetupScore`, and `TradeRecord`/`EvaluatedTrade` match cleanly across Tasks 2–6.
4. **Review Focus:** All 5 edge cases (degenerate stops, FX crash wiping USD gain, XSS in journal/API, API outage fallback, high-beta tight stop + earnings trap) have explicit tests in Tasks 2, 3, 4, 5, and 6.
