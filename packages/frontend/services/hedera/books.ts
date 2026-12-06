import "server-only";
import { LedgerEvent, hashscanUrl } from "@sh/contracts";
import {
  fetchAccountBalanceTinybar,
  fetchAccountTransactions,
  fetchTopicMessages,
  toMirrorTransactionId,
  type MirrorTransaction,
} from "./mirrorNode";

export type BooksConfig = {
  accountId: string;
  topicId: string;
  network: string; // hedera:testnet | hedera:mainnet
  builderAccounts: string[];
  fromTimestamp?: string; // consensus timestamp the demo period starts at
};

export type BookRow = {
  kind: "revenue" | "cost" | "fee" | "other_inflow" | "mode";
  label: string;
  counterparty?: string;
  tinybar: string; // signed from the agent's view: + earned, - spent
  txId?: string;
  hashscanUrl?: string;
  consensusTimestamp?: string;
  external?: boolean;
  verified: boolean;
};

export type Books = {
  accountId: string;
  network: string;
  topicId: string;
  balanceTinybar: string;
  mode: string;
  totals: {
    externalRevenue: string;
    builderRevenue: string;
    costs: string;
    networkFees: string;
    otherInflows: string;
    net: string;
  };
  rows: BookRow[];
  hashscan: { account: string; topic: string };
};

function netFor(tx: MirrorTransaction, accountId: string): bigint {
  return tx.transfers
    .filter((t) => t.account === accountId)
    .reduce((sum, t) => sum + BigInt(t.amount), 0n);
}

/**
 * The agent's books: its published HCS ledger, each entry verified against the
 * account's real Mirror Node transfers. HCS ledger fees, which cannot be
 * self-reported without recursing, are read straight off Mirror Node.
 */
export async function buildBooks(cfg: BooksConfig): Promise<Books> {
  const [messages, txs, balance] = await Promise.all([
    fetchTopicMessages(cfg.topicId),
    fetchAccountTransactions(cfg.accountId, { fromTimestamp: cfg.fromTimestamp }),
    fetchAccountBalanceTinybar(cfg.accountId),
  ]);

  const byMirrorId = new Map(txs.map((t) => [t.transaction_id, t]));
  const builders = new Set(cfg.builderAccounts);
  const rows: BookRow[] = [];
  const claimed = new Set<string>();
  let mode = "active";

  for (const m of messages) {
    let parsed;
    try {
      parsed = LedgerEvent.safeParse(JSON.parse(Buffer.from(m.message, "base64").toString("utf8")));
    } catch {
      continue;
    }
    if (!parsed.success) continue;
    const e = parsed.data;
    if (e.agentId !== cfg.accountId) continue; // a foreign writer cannot pollute our books

    if (e.type === "ModeChanged") {
      mode = e.to;
      rows.push({ kind: "mode", label: `${e.from} → ${e.to}`, tinybar: "0", verified: true, consensusTimestamp: m.consensus_timestamp });
      continue;
    }
    if (e.type === "RevenueUnconfirmed") continue; // surfaced via the inflow reconciliation below

    const tx = byMirrorId.get(toMirrorTransactionId(e.txId));
    const delta = tx ? netFor(tx, cfg.accountId) : 0n;
    const claimedAmount = BigInt(e.amountTinybar);
    // Verified = the tx exists, succeeded, and moved at least the claimed amount in the claimed direction.
    const verified =
      !!tx &&
      tx.result === "SUCCESS" &&
      (e.type === "RevenueReceived" ? delta >= claimedAmount : -delta >= claimedAmount);
    if (tx) claimed.add(tx.transaction_id);

    if (e.type === "RevenueReceived") {
      rows.push({
        kind: "revenue",
        label: e.route,
        counterparty: e.payer,
        tinybar: claimedAmount.toString(),
        txId: e.txId,
        hashscanUrl: hashscanUrl(cfg.network, "transaction", toMirrorTransactionId(e.txId)),
        consensusTimestamp: m.consensus_timestamp,
        external: !builders.has(e.payer),
        verified,
      });
    } else {
      rows.push({
        kind: "cost",
        label: `${e.category}: ${e.purpose}`,
        counterparty: e.vendorPayTo,
        tinybar: (-claimedAmount).toString(),
        txId: e.txId,
        hashscanUrl: hashscanUrl(cfg.network, "transaction", toMirrorTransactionId(e.txId)),
        consensusTimestamp: m.consensus_timestamp,
        verified,
      });
    }
  }

  // Everything else that moved the balance: the agent's own network fees, and
  // inflows nobody annotated (owner top-ups, unknown payers) — shown, never hidden.
  for (const tx of txs) {
    if (claimed.has(tx.transaction_id) || tx.result !== "SUCCESS") continue;
    const paidByAgent = tx.transaction_id.startsWith(`${cfg.accountId}-`);
    const delta = netFor(tx, cfg.accountId);
    if (paidByAgent && delta < 0n) {
      rows.push({
        kind: "fee",
        label: tx.name === "CONSENSUSSUBMITMESSAGE" ? "HCS ledger fee" : tx.name.toLowerCase(),
        tinybar: delta.toString(),
        txId: tx.transaction_id,
        hashscanUrl: hashscanUrl(cfg.network, "transaction", tx.transaction_id),
        consensusTimestamp: tx.consensus_timestamp,
        verified: true,
      });
    } else if (delta > 0n) {
      rows.push({
        kind: "other_inflow",
        label: "inflow not in ledger (top-up or unannotated sale)",
        tinybar: delta.toString(),
        txId: tx.transaction_id,
        hashscanUrl: hashscanUrl(cfg.network, "transaction", tx.transaction_id),
        consensusTimestamp: tx.consensus_timestamp,
        verified: true,
      });
    }
  }

  rows.sort((a, b) => (a.consensusTimestamp ?? "").localeCompare(b.consensusTimestamp ?? ""));

  const sum = (pred: (r: BookRow) => boolean) =>
    rows.filter(pred).reduce((s, r) => s + BigInt(r.tinybar), 0n);
  const externalRevenue = sum((r) => r.kind === "revenue" && !!r.external && r.verified);
  const builderRevenue = sum((r) => r.kind === "revenue" && !r.external && r.verified);
  const costs = sum((r) => r.kind === "cost" && r.verified);
  const networkFees = sum((r) => r.kind === "fee");
  const otherInflows = sum((r) => r.kind === "other_inflow");

  return {
    accountId: cfg.accountId,
    network: cfg.network,
    topicId: cfg.topicId,
    balanceTinybar: balance.toString(),
    mode,
    totals: {
      externalRevenue: externalRevenue.toString(),
      builderRevenue: builderRevenue.toString(),
      costs: costs.toString(),
      networkFees: networkFees.toString(),
      otherInflows: otherInflows.toString(),
      net: (externalRevenue + builderRevenue + costs + networkFees).toString(),
    },
    rows,
    hashscan: {
      account: hashscanUrl(cfg.network, "account", cfg.accountId),
      topic: hashscanUrl(cfg.network, "topic", cfg.topicId),
    },
  };
}
