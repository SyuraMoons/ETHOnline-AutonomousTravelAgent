import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVendors, extractText } from "../lib/vendors.js";

// brief.ts imports config.ts, which hard-requires these; dummies are enough for the pure helpers.
process.env["PAY_TO"] ??= "0.0.1";
process.env["SUPPLIER_SIGNING_KEY"] ??= "dummy";
const { briefPrice, briefUnavailable } = await import("./brief.js");

test("brief price = vendor cost + margin + data, always above cost", () => {
  const vendor = 1_000_000n;
  const data = 500_000n;
  const total = briefPrice(vendor, data, 2_000);
  assert.equal(total, 1_700_000n);
  assert.ok(total > vendor + data);
  assert.equal(briefPrice(vendor, 0n, 0), vendor); // zero margin never undercuts cost
});

test("brief is unavailable without a spending key or vendors", () => {
  assert.equal(briefUnavailable(), "agent_cannot_spend");
});

test("vendors parse, reject duplicates, and default to POST", () => {
  const ok = parseVendors(JSON.stringify([{ id: "a", name: "A", category: "inference", url: "https://x.test/infer", maxPriceHbar: "0.5" }]));
  assert.equal(ok[0]?.method, "POST");
  assert.throws(() => parseVendors(JSON.stringify([
    { id: "a", name: "A", category: "inference", url: "https://x.test", maxPriceHbar: "1" },
    { id: "a", name: "B", category: "data", url: "https://y.test", maxPriceHbar: "1" },
  ])));
  assert.deepEqual(parseVendors(undefined), []);
});

test("vendor text extraction handles common shapes", () => {
  assert.equal(extractText({ text: "hi" }), "hi");
  assert.equal(extractText("plain"), "plain");
  assert.ok(extractText({ nested: { x: 1 } }).includes("nested"));
});
