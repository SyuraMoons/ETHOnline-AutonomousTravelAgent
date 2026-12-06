import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { before, describe, it } from "node:test";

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

type Mod = typeof import("./mirrorNode");
let joinChunks: Mod["joinChunks"];
before(async () => {
  ({ joinChunks } = await import("./mirrorNode"));
});

const b64 = (s: string) => Buffer.from(s).toString("base64");
const initial = { account_id: "0.0.1", transaction_valid_start: "1.000000001", nonce: 0 };
const chunk = (seq: number, number: number, total: number, text: string) => ({
  consensus_timestamp: `${seq}.0`,
  sequence_number: seq,
  message: b64(text),
  chunk_info: { initial_transaction_id: initial, number, total },
});
const single = (seq: number, text: string) => ({
  consensus_timestamp: `${seq}.0`,
  sequence_number: seq,
  message: b64(text),
});
const text = (m: { message: string }) => Buffer.from(m.message, "base64").toString("utf8");

describe("joinChunks", () => {
  it("joins a chunked message at its last chunk's position, keeping singles in order", () => {
    const out = joinChunks([
      single(1, "a"),
      chunk(2, 1, 3, '{"x":'),
      chunk(3, 2, 3, '"hel'),
      chunk(4, 3, 3, 'lo"}'),
      single(5, "b"),
    ]);
    assert.deepEqual(out.map(text), ["a", '{"x":"hello"}', "b"]);
    assert.equal(out[1]!.sequence_number, 4);
  });

  it("orders chunks by chunk number, not by arrival order", () => {
    const out = joinChunks([chunk(4, 2, 2, "lo"), chunk(3, 1, 2, "hel")]);
    assert.deepEqual(out.map(text), ["hello"]);
  });

  it("drops a message that is still missing a chunk", () => {
    const out = joinChunks([single(1, "a"), chunk(2, 1, 3, "x"), chunk(3, 2, 3, "y")]);
    assert.deepEqual(out.map(text), ["a"]);
  });

  it("passes a one-chunk message through unchanged", () => {
    const m = { ...single(1, "z"), chunk_info: { initial_transaction_id: initial, number: 1, total: 1 } };
    assert.deepEqual(joinChunks([m]), [m]);
  });
});
