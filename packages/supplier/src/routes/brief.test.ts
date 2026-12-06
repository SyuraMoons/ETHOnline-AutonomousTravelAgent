import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVendors, extractText, vendorRequest } from "../lib/vendors.js";

// brief.ts imports config.ts, which hard-requires these; dummies are enough for the pure helpers.
process.env["PAY_TO"] ??= "0.0.1";
process.env["SUPPLIER_SIGNING_KEY"] ??= "dummy";
// Blank, not unset: dotenv never overrides a set var, so a local .env key can't leak into the test.
process.env["PAY_TO_PRIVATE_KEY"] = "";
const { briefPrice, briefUnavailable, vendorPriceAcceptable, VENDOR_PRICE_TOLERANCE_BPS, BRIEF_MARGIN_BPS } =
  await import("./brief.js");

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
  assert.equal(
    extractText({ id: "c1", choices: [{ index: 0, message: { role: "assistant", content: "  Fly early.\n" } }] }),
    "Fly early.",
  );
});

const chatVendor = {
  id: "rhizo",
  name: "Rhizo",
  category: "inference",
  url: "https://llm.test/v1/chat/completions",
  format: "openai-chat",
  model: "m-1",
  maxPriceHbar: "0.15",
};

test("openai-chat vendors need POST and a model", () => {
  const [v] = parseVendors(JSON.stringify([chatVendor]));
  assert.equal(v?.format, "openai-chat");
  assert.equal(v?.maxTokens, 300);
  assert.throws(() => parseVendors(JSON.stringify([{ ...chatVendor, model: undefined }])));
  assert.throws(() => parseVendors(JSON.stringify([{ ...chatVendor, method: "GET" }])));
  // Existing configs without a format keep the flat prompt body.
  assert.equal(parseVendors(JSON.stringify([{ ...chatVendor, format: undefined }]))[0]?.format, "prompt");
});

test("vendor requests: flat prompt body vs chat-completions body", () => {
  const [chat] = parseVendors(JSON.stringify([chatVendor]));
  const r = vendorRequest(chat!, "brief please");
  assert.equal(r.url, chatVendor.url);
  assert.equal(r.init.method, "POST");
  assert.deepEqual(JSON.parse(r.init.body as string), {
    model: "m-1",
    max_tokens: 300,
    messages: [{ role: "user", content: "brief please" }],
  });

  const [flat] = parseVendors(JSON.stringify([{ ...chatVendor, format: "prompt", promptField: "q" }]));
  assert.deepEqual(JSON.parse(vendorRequest(flat!, "x").init.body as string), { q: "x" });

  const [get] = parseVendors(JSON.stringify([{ ...chatVendor, format: "prompt", method: "GET" }]));
  const g = vendorRequest(get!, "a b");
  assert.equal(g.init.method, "GET");
  assert.equal(new URL(g.url).searchParams.get("prompt"), "a b");
});

test("vendor price drift: tolerated up to the tolerance, never above", () => {
  const quoted = 6_134_191n;
  assert.ok(vendorPriceAcceptable(quoted, quoted, 500));
  assert.ok(vendorPriceAcceptable(quoted - 1n, quoted, 0));
  assert.ok(!vendorPriceAcceptable(quoted + 1n, quoted, 0));
  assert.ok(vendorPriceAcceptable((quoted * 105n) / 100n, quoted, 500));
  assert.ok(!vendorPriceAcceptable((quoted * 106n) / 100n, quoted, 500));
  // The default tolerance never exceeds the margin, so drift cannot make a sale lose money.
  assert.ok(VENDOR_PRICE_TOLERANCE_BPS <= BRIEF_MARGIN_BPS);
});
