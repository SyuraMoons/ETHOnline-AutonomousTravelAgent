import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  modeForBalance,
  multiplierBps,
  observeBalance,
  currentMode,
  resetEconomy,
  mayBuyInputs,
  type Thresholds,
} from "./economy.js";
import { priceTinybars } from "./pricing.js";
import { checkSpend, createDailySpend } from "./spendGuard.js";
import { createQuoteCache } from "./quotes.js";

const T: Thresholds = { frugalBelow: 500n, dormantBelow: 100n };
beforeEach(resetEconomy);

test("mode follows the balance thresholds", () => {
  assert.equal(modeForBalance(1000n, T), "active");
  assert.equal(modeForBalance(499n, T), "frugal");
  assert.equal(modeForBalance(99n, T), "dormant");
  assert.equal(modeForBalance(100n, T), "frugal");
});

test("only dormant stops spending; frugal raises prices", () => {
  assert.equal(mayBuyInputs("active"), true);
  assert.equal(mayBuyInputs("frugal"), true);
  assert.equal(mayBuyInputs("dormant"), false);
  assert.ok(multiplierBps("frugal") > multiplierBps("active"));
});

test("observeBalance reports a transition once, then nothing", () => {
  assert.equal(observeBalance(1000n, T), undefined);
  const change = observeBalance(50n, T);
  assert.deepEqual(change && [change.from, change.to], ["active", "dormant"]);
  assert.equal(observeBalance(60n, T), undefined);
  assert.equal(currentMode(), "dormant");
});

test("multiplier scales the clamped price, including at the cap", () => {
  const base = priceTinybars("flights", 1_000);
  assert.equal(priceTinybars("flights", 1_000, 15_000), (base * 15_000n) / 10_000n);
  assert.equal(priceTinybars("flights", 3, 10_000), priceTinybars("flights", 3));
});

test("a quote keeps the multiplier it was created under", () => {
  const cache = createQuoteCache<{ a: number }, number>({
    namespace: "t",
    resolve: () => [1],
    identity: (q) => q,
  });
  const quote = cache.getOrCreate({ a: 1 });
  const frozen = quote.multiplierBps;
  observeBalance(1n, T); // drop into dormant: live multiplier moves
  assert.equal(cache.getOrCreate({ a: 1 }).multiplierBps, frozen);
  assert.notEqual(cache.getOrCreate({ a: 2 }).multiplierBps, frozen);
});

test("spend guard: mode, per-tx ceiling, daily budget", () => {
  const base = { mode: "active" as const, perTxMax: 100n, dailyBudget: 250n, spentToday: 0n };
  assert.deepEqual(checkSpend({ ...base, amount: 50n }), { ok: true });
  assert.deepEqual(checkSpend({ ...base, amount: 101n }), { ok: false, reason: "per_tx_ceiling_exceeded" });
  assert.deepEqual(checkSpend({ ...base, amount: 100n, spentToday: 200n }), { ok: false, reason: "daily_budget_exceeded" });
  assert.deepEqual(checkSpend({ ...base, mode: "dormant", amount: 1n }), { ok: false, reason: "dormant_mode" });
});

test("daily spend reserves, releases and rolls over at UTC midnight", () => {
  let now = Date.parse("2026-12-06T10:00:00Z");
  const d = createDailySpend(() => now);
  d.reserve(70n);
  d.reserve(30n);
  assert.equal(d.spent(), 100n);
  d.release(30n);
  assert.equal(d.spent(), 70n);
  now = Date.parse("2026-12-07T00:00:01Z");
  assert.equal(d.spent(), 0n);
});
