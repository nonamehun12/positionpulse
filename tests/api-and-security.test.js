import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMarketHandler } from "../api/market.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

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
    send(payload) { body = payload; return this; },
  };
}

test("Review Focus #4: /api/market returns 200 with clean fallback when upstream fetch fails", async () => {
  const failingFetch = async () => { throw new Error("Simulated upstream timeout"); };
  const handler = createMarketHandler({ fetchImpl: failingFetch });
  const req = { method: "GET", query: { ticker: "NVDA", base: "HUF" }, headers: { "sec-fetch-site": "same-origin" } };
  const res = makeMockRes();
  await handler(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.fxSource, "fallback");
  assert.equal(res.body.quoteSource, "fallback");
  assert.equal(res.body.ticker.symbol, "NVDA");
  assert.ok(res.body.fxRates.HUF > 200);
  assert.equal(res.headers["x-content-type-options"], "nosniff");
  assert.ok(String(res.headers["vary"]).includes("Sec-Fetch-Site"));
});

test("Review Focus #3: /api/market rejects XSS or invalid ticker/base inputs with HTTP 400", async () => {
  const handler = createMarketHandler({ fetchImpl: async () => { throw new Error("unused"); } });
  for (const badTicker of ["<script>alert(1)</script>", "../../etc/passwd", "NVDA;DROP TABLE"]) {
    const req = { method: "GET", query: { ticker: badTicker, base: "HUF" }, headers: { "sec-fetch-site": "same-origin" } };
    const res = makeMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 400, `Expected 400 for ${badTicker}`);
    assert.equal(res.body.ok, false);
  }
  const badBaseReq = { method: "GET", query: { ticker: "NVDA", base: "BTC<img/>" }, headers: { "sec-fetch-site": "same-origin" } };
  const badBaseRes = makeMockRes();
  await handler(badBaseReq, badBaseRes);
  assert.equal(badBaseRes.statusCode, 400);
});

test("/api/market rejects non-GET methods with 405 and cross-site API requests with 403", async () => {
  const handler = createMarketHandler({ fetchImpl: async () => { throw new Error("unused"); } });
  const postRes = makeMockRes();
  await handler({ method: "POST", query: { ticker: "NVDA" }, headers: {} }, postRes);
  assert.equal(postRes.statusCode, 405);

  const crossRes = makeMockRes();
  await handler({ method: "GET", query: { ticker: "NVDA" }, headers: { "sec-fetch-site": "cross-site", "sec-fetch-mode": "cors" } }, crossRes);
  assert.equal(crossRes.statusCode, 403);
});

test("vercel.json enforces strict CSP, HSTS, XFO, nosniff, Referrer-Policy, Permissions-Policy, COOP, and CORP", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const globalRule = (cfg.headers || []).find((h) => h.source === "/(.*)");
  assert.ok(globalRule, "Missing global /(.*) security headers rule in vercel.json");
  const map = Object.fromEntries(globalRule.headers.map((h) => [h.key.toLowerCase(), h.value]));

  const csp = map["content-security-policy"] || "";
  assert.ok(csp.includes("script-src 'self'"), "CSP must enforce script-src 'self'");
  assert.ok(!csp.includes("'unsafe-inline'") || !csp.split(";").find((d) => d.trim().startsWith("script-src"))?.includes("'unsafe-inline'"), "script-src must not allow unsafe-inline");
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("base-uri 'none'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok((map["strict-transport-security"] || "").includes("max-age=31536000"));
  assert.equal(map["x-content-type-options"], "nosniff");
  assert.equal(map["x-frame-options"], "DENY");
  assert.equal(map["referrer-policy"], "strict-origin-when-cross-origin");
  assert.ok((map["permissions-policy"] || "").includes("camera=()"));
  assert.equal(map["cross-origin-opener-policy"], "same-origin");
  assert.equal(map["cross-origin-resource-policy"], "same-origin");
});

test("Review Focus #3 & Modern Web Guidance: public/index.html has zero inline scripts/styles and accessible landmarks", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "No inline <script> blocks allowed under strict CSP");
  assert.ok(!/\son[a-z]+=/i.test(html), "No inline on*= event handlers allowed");
  assert.ok(!/\sstyle=/i.test(html), "No inline style= attributes allowed under strict style-src 'self'");
  assert.ok(html.includes('role="tablist"'), "Accessible tablist required");
  assert.ok(html.includes('role="tabpanel"'), "Accessible tabpanel required");
  assert.ok(html.includes('role="region"') && html.includes('tabindex="0"'), "Accessible keyboard-scrollable table region required");
  assert.ok(css.includes("container-type: inline-size"), "Container-query responsive table required");
  assert.ok(css.includes(":user-invalid"), "Modern post-interaction form validation required");
  assert.ok(css.includes("color-scheme"), "Modern color-scheme declaration required");
  assert.ok(fs.existsSync(path.join(ROOT, "public/logo.svg")), "Custom SVG logo required");
});

test("DOM integrity & zero innerHTML XSS sink audit across public/app.js", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
  assert.ok(!/\.innerHTML\s*=/.test(js), "public/app.js must not use innerHTML (zero DOM XSS sinks)");
  assert.ok(!/\.outerHTML\s*=/.test(js), "public/app.js must not use outerHTML");
  assert.ok(!/\.style\./.test(js), "public/app.js must not set inline element.style under strict style-src 'self'");

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const jsIds = [...js.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1]);
  const missing = jsIds.filter((id) => !htmlIds.has(id));
  assert.deepEqual(missing, [], `Missing DOM IDs in public/index.html: ${missing.join(", ")}`);
});

test("Review #2 & #10: vercel.json allows api.frankfurter.dev, enforces style-src 'self', and bundles public/engine for api/market.js", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const globalRule = (cfg.headers || []).find((h) => h.source === "/(.*)");
  const map = Object.fromEntries(globalRule.headers.map((h) => [h.key.toLowerCase(), h.value]));
  const csp = map["content-security-policy"] || "";
  assert.ok(csp.includes("connect-src 'self' https://api.frankfurter.dev"), `Expected api.frankfurter.dev in connect-src, got: ${csp}`);
  assert.ok(csp.includes("style-src 'self'"), "CSP must enforce style-src 'self'");
  assert.ok(cfg.functions?.["api/market.js"]?.includeFiles?.includes("public/engine"), "vercel.json must include public/engine for api/market.js");

  const apiSrc = fs.readFileSync(path.join(ROOT, "api/market.js"), "utf8");
  const appSrc = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
  assert.ok(apiSrc.includes("https://api.frankfurter.dev/v1/latest"), "api/market.js should call api.frankfurter.dev directly");
  assert.ok(appSrc.includes("https://api.frankfurter.dev/v1/latest"), "public/app.js fallback should call api.frankfurter.dev directly");
});

test("Review #3 & #5: /api/market runs upstream fetches concurrently, sets no-store on fallback, and preserves custom ticker live ATH", async () => {
  // 1. Fallback must NOT be CDN-cached
  const failingFetch = async () => { throw new Error("down"); };
  const failRes = makeMockRes();
  await createMarketHandler({ fetchImpl: failingFetch })(
    { method: "GET", query: { ticker: "NVDA", base: "HUF" }, headers: { "sec-fetch-site": "same-origin" } },
    failRes
  );
  assert.equal(failRes.headers["cache-control"], "no-store", "Fallback responses must send Cache-Control: no-store");

  // 2. Concurrent live fetch for a low-priced custom ticker (< $112) with sector failure
  const delayedLiveFetch = async (url) => {
    await new Promise((r) => setTimeout(r, 120));
    if (url.includes("frankfurter")) {
      return { ok: true, json: async () => ({ rates: { HUF: 350, EUR: 0.91, GBP: 0.78, CHF: 0.87 } }) };
    }
    if (url.includes("/FOOBAR?")) {
      return {
        ok: true,
        json: async () => ({
          chart: {
            result: [{
              meta: { regularMarketPrice: 15.0, fiftyTwoWeekHigh: 18.0 },
              indicators: { quote: [{ close: [12, 13, 14, 15] }] },
            }],
          },
        }),
      };
    }
    throw new Error("sector failed");
  };
  const t0 = Date.now();
  const liveRes = makeMockRes();
  await createMarketHandler({ fetchImpl: delayedLiveFetch })(
    { method: "GET", query: { ticker: "FOOBAR", base: "HUF" }, headers: { "sec-fetch-site": "same-origin" } },
    liveRes
  );
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 220, `Expected concurrent upstream calls (<220ms), took ${elapsed}ms`);
  assert.equal(liveRes.statusCode, 200);
  assert.equal(liveRes.body.fxSource, "live");
  assert.equal(liveRes.body.quoteSource, "live");
  assert.equal(liveRes.body.sectorSource, "fallback");
  assert.equal(liveRes.body.isCustom, true);
  assert.equal(liveRes.body.ticker.ath, 18, `Custom ticker ATH must not be pinned to 112; got ${liveRes.body.ticker.ath}`);
});

test("Review #6, #7 & #9: HTML step/a11y attributes, zero fee/spread preservation, and responsive data-label CSS", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");
  const js = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");

  // #6: step="any" on equity and FX fields
  assert.ok(/id="accountEquity"[^>]*step="any"/.test(html), "accountEquity must use step='any'");
  assert.ok(/id="fxRateInput"[^>]*step="any"/.test(html), "fxRateInput must use step='any'");
  assert.ok(/id="trEntryFx"[^>]*step="any"/.test(html), "trEntryFx must use step='any'");
  assert.ok(/id="trExitFx"[^>]*step="any"/.test(html), "trExitFx must use step='any'");

  // #7: no `|| 2` / `|| 20` overwriting explicit 0 fees
  assert.ok(!/commissionUsd.*\|\|\s*2\b/.test(js), "Explicit 0 commissionUsd must not be overwritten by || 2");
  assert.ok(!/fxSpreadBps.*\|\|\s*20\b/.test(js), "Explicit 0 fxSpreadBps must not be overwritten by || 20");

  // #9: accessible file input, roving tab aria-controls, aria-invalid sync, container table labels
  assert.ok(/id="journalCsvImport"[^>]*class="visually-hidden"/.test(html), "File input must use visually-hidden instead of hidden");
  assert.ok(html.includes('aria-controls="panel-screener"'), "Tabs must declare aria-controls");
  assert.ok(html.includes('tabindex="-1"'), "Inactive tabs must use roving tabindex=-1");
  assert.ok(js.includes('setAttribute("aria-invalid"'), "app.js must sync aria-invalid on invalid sizer inputs");
  assert.ok(css.includes("attr(data-label)"), "Stacked responsive table must render data-label via ::before");
});

function hexToRelLum(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = hexToRelLum(hexA);
  const l2 = hexToRelLum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("ArgosX #1–#5: SHORT/LONG button contrast >= 4.5:1, Open Graph + canonical tags, robots.txt & sitemap.xml", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");

  // #1: WCAG AA contrast >= 4.5:1 for side-btn.short-active and side-btn.active in BOTH light & dark modes
  const shortFgMatch = css.match(/--short-active-fg:\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/);
  const longFgMatch = css.match(/--long-active-fg:\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/);
  const redMatch = css.match(/--red:\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/);
  const greenMatch = css.match(/--green:\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/);
  assert.ok(shortFgMatch && longFgMatch && redMatch && greenMatch, "Theme-aware LONG/SHORT button foreground variables required");
  assert.ok(contrastRatio(redMatch[1], shortFgMatch[1]) >= 4.5, "Light mode SHORT contrast must be >= 4.5:1");
  assert.ok(contrastRatio(redMatch[2], shortFgMatch[2]) >= 4.5, "Dark mode SHORT contrast must be >= 4.5:1");
  assert.ok(contrastRatio(greenMatch[1], longFgMatch[1]) >= 4.5, "Light mode LONG contrast must be >= 4.5:1");
  assert.ok(contrastRatio(greenMatch[2], longFgMatch[2]) >= 4.5, "Dark mode LONG contrast must be >= 4.5:1");
  assert.ok(css.includes("color: var(--short-active-fg)"), ".side-btn.short-active must use var(--short-active-fg)");

  // #2: Open Graph tags + og-image asset
  assert.ok(/property="og:title"/.test(html), "Missing og:title");
  assert.ok(/property="og:description"/.test(html), "Missing og:description");
  assert.ok(/property="og:image"/.test(html), "Missing og:image");
  assert.ok(fs.existsSync(path.join(ROOT, "public/og-image.png")), "Missing public/og-image.png");

  // #3: Canonical link
  assert.ok(/<link\s+rel="canonical"\s+href="https:\/\/positionpulse\.vercel\.app\/"\s*\/?>/.test(html), "Missing canonical link");

  // #4 & #5: robots.txt and sitemap.xml
  const robotsPath = path.join(ROOT, "public/robots.txt");
  const sitemapPath = path.join(ROOT, "public/sitemap.xml");
  assert.ok(fs.existsSync(robotsPath), "Missing public/robots.txt");
  assert.ok(fs.readFileSync(robotsPath, "utf8").includes("Sitemap: https://positionpulse.vercel.app/sitemap.xml"));
  assert.ok(fs.existsSync(sitemapPath), "Missing public/sitemap.xml");
  assert.ok(fs.readFileSync(sitemapPath, "utf8").includes("<loc>https://positionpulse.vercel.app/</loc>"));
});
