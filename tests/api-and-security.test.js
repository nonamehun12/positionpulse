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
