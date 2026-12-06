import { test } from "node:test";
import assert from "node:assert/strict";
import { LedgerEvent } from "@sh/contracts";

const base = {
  eventId: "e1",
  v: 1,
  timestamp: "2026-12-06T00:00:00.000Z",
  agentId: "0.0.1",
};

test("RevenueReceived round-trips and stays well under 1KB", () => {
  const event = {
    ...base,
    type: "RevenueReceived",
    txId: "0.0.7162784@1789314270.640883616",
    payer: "0.0.10286792",
    amountTinybar: "30000000",
    route: "/v1/flights/search",
    resultCount: 6,
  };
  const parsed = LedgerEvent.parse(event);
  assert.equal(parsed.type, "RevenueReceived");
  assert.ok(JSON.stringify(parsed).length < 1024);
});

test("amounts must be integer tinybar strings, never floats", () => {
  for (const amountTinybar of ["0.3", "-5", "", "1e8"]) {
    assert.equal(
      LedgerEvent.safeParse({
        ...base,
        type: "RevenueUnconfirmed",
        route: "/v1/flights/search",
        amountTinybar,
      }).success,
      false,
      amountTinybar,
    );
  }
});

test("CostPaid needs a known category; unknown event types are rejected", () => {
  const cost = {
    ...base,
    type: "CostPaid",
    txId: "0.0.1@1.1",
    vendorId: "v",
    vendorPayTo: "0.0.2",
    amountTinybar: "1000",
    purpose: "trip brief",
  };
  assert.equal(LedgerEvent.safeParse({ ...cost, category: "inference" }).success, true);
  assert.equal(LedgerEvent.safeParse({ ...cost, category: "snacks" }).success, false);
  assert.equal(LedgerEvent.safeParse({ ...base, type: "Nope" }).success, false);
});
