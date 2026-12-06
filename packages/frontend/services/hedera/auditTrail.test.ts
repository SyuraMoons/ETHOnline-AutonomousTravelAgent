import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";

// services/hedera/* is `import "server-only"`; neuter it before the dynamic import (see registry.test.ts).
const nodeRequire = createRequire(import.meta.url);
const serverOnlyId = nodeRequire.resolve("server-only");
nodeRequire.cache[serverOnlyId] = {
  id: serverOnlyId,
  filename: serverOnlyId,
  loaded: true,
  exports: {},
  children: [],
  paths: [],
} as unknown as NodeJS.Module;

type Mod = typeof import("./auditTrail");
let readAuditTrail: Mod["readAuditTrail"];

const realFetch = globalThis.fetch;
const msg = (seq: number, body: unknown) => ({
  consensus_timestamp: `${1765000000 + seq}.000000000`,
  sequence_number: seq,
  message: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)).toString("base64"),
});
const base = { planId: "plan-1", v: 1, timestamp: "2026-12-06T10:00:00.000Z" };

before(async () => {
  process.env.HCS_AUDIT_TOPIC_ID = "0.0.999";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        messages: [
          msg(3, { ...base, eventId: "c", type: "ActionRefused", reason: "per_tx_ceiling_exceeded" }),
          msg(2, "not json"),
          msg(1, { ...base, eventId: "a", type: "DataPayment", amountHbar: 0.3, payTo: "0.0.5", txId: "0.0.7@1.2" }),
        ],
        links: { next: null },
      }),
    )) as typeof fetch;
  ({ readAuditTrail } = await import("./auditTrail"));
});
after(() => {
  globalThis.fetch = realFetch;
});

describe("readAuditTrail", () => {
  it("maps real topic events to rows, skipping malformed messages", async () => {
    const trail = await readAuditTrail();
    assert.equal(trail.topicId, "0.0.999");
    assert.deepEqual(
      trail.rows.map(r => [r.category, r.title, r.amount]),
      [
        ["refusal", "Agent refused · per tx ceiling exceeded", undefined],
        ["payment", "Agent bought data · x402", "−0.3 HBAR"],
      ],
    );
    assert.match(trail.rows[1]!.href!, /topic\/0\.0\.999\/message\//);
  });

  it("returns an empty trail when no topic is configured", async () => {
    delete process.env.HCS_AUDIT_TOPIC_ID;
    const trail = await readAuditTrail();
    assert.equal(trail.topicId, null);
    assert.equal(trail.rows.length, 0);
  });
});
