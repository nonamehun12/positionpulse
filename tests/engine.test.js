import test from "node:test";
import assert from "node:assert/strict";
import { niceAxis, formatMoney, formatCompact } from "../public/engine/axis.js";

test("niceAxis returns clean rounded ascending ticks covering [rawMin, rawMax]", () => {
  const ax = niceAxis(-14250, 287400, 4);
  assert.ok(ax.min <= -14250);
  assert.ok(ax.max >= 287400);
  assert.ok(ax.values.length >= 4 && ax.values.length <= 7);
  assert.equal(ax.step % 50000, 0, `Expected round step, got ${ax.step}`);
  for (let i = 1; i < ax.values.length; i++) {
    assert.ok(ax.values[i] > ax.values[i - 1]);
  }
});

test("niceAxis handles zero-span ranges without NaN or infinite loops", () => {
  const ax = niceAxis(100, 100, 4);
  assert.ok(ax.max > ax.min);
  assert.ok(ax.values.every(Number.isFinite));
});

test("formatMoney formats HUF with 0 decimals and USD/EUR/GBP/CHF with 2 decimals", () => {
  assert.equal(formatMoney(125432.8, "HUF"), "125,433 Ft");
  assert.equal(formatMoney(-4500, "HUF"), "-4,500 Ft");
  assert.equal(formatMoney(145.5, "USD"), "$145.50");
  assert.equal(formatMoney(-23.4, "EUR"), "-€23.40");
  assert.equal(formatMoney(99.1, "GBP"), "£99.10");
  assert.equal(formatMoney(10, "CHF"), "CHF 10.00");
});

test("formatCompact abbreviates millions and thousands cleanly", () => {
  assert.equal(formatCompact(2500000, "HUF"), "2.5M Ft");
  assert.equal(formatCompact(-150000, "HUF"), "-150k Ft");
  assert.equal(formatCompact(12500, "USD"), "$12.5k");
});
