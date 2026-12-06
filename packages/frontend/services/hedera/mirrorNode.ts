import "server-only";

/**
 * Shared Mirror Node base-URL lookup — the same map was copy-pasted across
 * app/api/hedera/{transaction,account,contract,allowance}/route.ts and
 * packages/hardhat/utils/resolveHederaContractId.ts. Centralized here for the audit reader;
 * those four routes are left as-is (out of scope for this change).
 */
const MIRROR_BASE: Record<string, string> = {
  testnet: process.env.HEDERA_MIRROR_TESTNET_URL ?? "https://testnet.mirrornode.hedera.com",
  mainnet: process.env.HEDERA_MIRROR_MAINNET_URL ?? "https://mainnet.mirrornode.hedera.com",
};

/** Reads the network out of X402_NETWORK (e.g. "hedera:testnet"), same var the x402 buyer/seller use. */
export function mirrorBaseUrl(): string {
  const network = (process.env.X402_NETWORK ?? "hedera:testnet").split(":")[1]?.toLowerCase() ?? "testnet";
  return MIRROR_BASE[network] ?? MIRROR_BASE.testnet;
}

export type MirrorTopicMessage = {
  consensus_timestamp: string;
  message: string; // base64
  sequence_number: number;
  chunk_info?: {
    initial_transaction_id: { account_id: string; transaction_valid_start: string; nonce?: number };
    number: number;
    total: number;
  } | null;
};

/**
 * HCS splits a message over 1024 bytes into chunks, each its own Mirror Node row (an agent card
 * in the registry is three). Joins them back into one message, carried at the last chunk's
 * position and timestamp; a message still missing a chunk is dropped rather than half-parsed.
 */
export function joinChunks(messages: MirrorTopicMessage[]): MirrorTopicMessage[] {
  const groups = new Map<string, MirrorTopicMessage[]>();
  for (const m of messages) {
    const info = m.chunk_info;
    if (!info || info.total <= 1) continue;
    const id = info.initial_transaction_id;
    const key = `${id.account_id}@${id.transaction_valid_start}#${id.nonce ?? 0}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }

  const out: MirrorTopicMessage[] = [];
  for (const m of messages) {
    const info = m.chunk_info;
    if (!info || info.total <= 1) {
      out.push(m);
      continue;
    }
    const id = info.initial_transaction_id;
    const parts = groups.get(`${id.account_id}@${id.transaction_valid_start}#${id.nonce ?? 0}`) ?? [];
    const last = parts.reduce((a, b) => (b.sequence_number > a.sequence_number ? b : a));
    // Emit once, at the last chunk's slot, and only when every chunk arrived.
    if (m !== last || parts.length !== info.total) continue;
    const ordered = [...parts].sort((a, b) => a.chunk_info!.number - b.chunk_info!.number);
    out.push({
      consensus_timestamp: last.consensus_timestamp,
      sequence_number: last.sequence_number,
      message: Buffer.concat(ordered.map(p => Buffer.from(p.message, "base64"))).toString("base64"),
      chunk_info: null,
    });
  }
  return out;
}

type TopicMessagesPage = {
  messages: MirrorTopicMessage[];
  links?: { next?: string | null };
};

const MAX_PAGES = 10;

/**
 * Reads every message on an HCS topic straight from Mirror Node, paginating via `links.next`
 * up to a sane cap. No local cache — the whole point of this reader is to reflect on-chain
 * consensus live, not an app-side copy that can drift or go stale.
 */
export async function fetchTopicMessages(
  topicId: string,
  opts: { order?: "asc" | "desc"; limit?: number } = {},
): Promise<MirrorTopicMessage[]> {
  const order = opts.order ?? "asc";
  const limit = opts.limit ?? 100;

  const base = mirrorBaseUrl();
  let path: string | null = `/api/v1/topics/${encodeURIComponent(topicId)}/messages?order=${order}&limit=${limit}`;
  const out: MirrorTopicMessage[] = [];

  for (let page = 0; page < MAX_PAGES && path; page++) {
    const res = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!res.ok) {
      if (res.status === 404) break; // topic has no messages yet
      throw new Error(`Mirror node topic messages request failed: ${res.status}`);
    }
    const data = (await res.json()) as TopicMessagesPage;
    out.push(...data.messages);
    path = data.links?.next ?? null;
  }

  return joinChunks(out);
}

export type MirrorTransfer = { account: string; amount: number };

export type MirrorTransaction = {
  transaction_id: string; // 0.0.x-<sec>-<nanos>
  consensus_timestamp: string;
  name: string;
  result: string;
  charged_tx_fee: number;
  transfers: MirrorTransfer[];
};

type TransactionsPage = {
  transactions: MirrorTransaction[];
  links?: { next?: string | null };
};

/** x402 settle responses use `0.0.x@sec.nanos`; Mirror Node wants `0.0.x-sec-nanos`. */
export function toMirrorTransactionId(txId: string): string {
  const [account, stamp] = txId.split("@");
  return stamp ? `${account}-${stamp.replace(".", "-")}` : txId;
}

/**
 * Every transaction touching an account (as payer, sender or receiver), oldest first.
 * Capped so a busy account cannot make the books page unbounded.
 */
export async function fetchAccountTransactions(
  accountId: string,
  opts: { fromTimestamp?: string; maxPages?: number } = {},
): Promise<MirrorTransaction[]> {
  const base = mirrorBaseUrl();
  const from = opts.fromTimestamp ? `&timestamp=gte:${encodeURIComponent(opts.fromTimestamp)}` : "";
  let path: string | null =
    `/api/v1/transactions?account.id=${encodeURIComponent(accountId)}&order=asc&limit=100${from}`;
  const out: MirrorTransaction[] = [];
  for (let page = 0; page < (opts.maxPages ?? 20) && path; page++) {
    const res = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Mirror node transactions request failed: ${res.status}`);
    const data = (await res.json()) as TransactionsPage;
    out.push(...data.transactions);
    path = data.links?.next ?? null;
  }
  return out;
}

/** Current HBAR balance of an account, in tinybars. */
export async function fetchAccountBalanceTinybar(accountId: string): Promise<bigint> {
  const res = await fetch(`${mirrorBaseUrl()}/api/v1/balances?account.id=${encodeURIComponent(accountId)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Mirror node balance request failed: ${res.status}`);
  const data = (await res.json()) as { balances: { balance: number }[] };
  return BigInt(data.balances[0]?.balance ?? 0);
}
