import { TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { randomUUID } from "node:crypto";
import { LedgerEvent } from "@sh/contracts";
import { HCS_LEDGER_TOPIC_ID, PAY_TO } from "../config.js";
import { canSpend, getAgentClient } from "./hederaClient.js";
import type { SettledSale } from "../services/x402/server.js";

type Distribute<T> = T extends unknown ? Omit<T, "eventId" | "v" | "timestamp" | "agentId"> : never;
export type LedgerEntry = Distribute<LedgerEvent>;

let warned = false;
// Serialise submits: HCS accepts concurrent messages, but one queue keeps the
// ledger in the order the agent saw events and never fans out under load.
let chain: Promise<void> = Promise.resolve();

export function buildLedgerEvent(entry: LedgerEntry): LedgerEvent {
  return LedgerEvent.parse({
    ...entry,
    eventId: randomUUID(),
    v: 1,
    timestamp: new Date().toISOString(),
    agentId: PAY_TO,
  });
}

/**
 * Publishes one event to the ledger topic, paid for by the agent itself (the
 * HCS fee is one of its real costs). Best-effort and non-blocking: a ledger
 * failure is logged and dropped, never allowed to fail or slow a sale.
 */
export function recordLedger(entry: LedgerEntry): void {
  if (!HCS_LEDGER_TOPIC_ID || !canSpend()) {
    if (!warned) {
      warned = true;
      console.warn("[supplier] ledger disabled (needs HCS_LEDGER_TOPIC_ID and PAY_TO_PRIVATE_KEY)");
    }
    return;
  }
  let message: string;
  try {
    message = JSON.stringify(buildLedgerEvent(entry));
  } catch (error) {
    console.error("[supplier] ledger event invalid:", error instanceof Error ? error.message : error);
    return;
  }
  const topicId = HCS_LEDGER_TOPIC_ID;
  chain = chain
    .then(async () => {
      const response = await new TopicMessageSubmitTransaction()
        .setTopicId(topicId)
        .setMessage(message)
        .execute(getAgentClient());
      await response.getReceipt(getAgentClient());
    })
    .catch((error) => {
      console.error("[supplier] ledger submit failed:", error instanceof Error ? error.message : error);
    });
}

/** Turns a settled (or unconfirmed) sale into its ledger entry. */
export function recordSale(sale: SettledSale, resultCount?: number): void {
  if (!sale.confirmed) {
    recordLedger({
      type: "RevenueUnconfirmed",
      route: sale.route,
      amountTinybar: sale.amountTinybar,
    });
    return;
  }
  recordLedger({
    type: "RevenueReceived",
    txId: sale.transaction,
    payer: sale.payer,
    amountTinybar: sale.amountTinybar,
    route: sale.route,
    ...(resultCount !== undefined ? { resultCount } : {}),
  });
}
