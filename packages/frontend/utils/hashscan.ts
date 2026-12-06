// Deep import: the package root re-exports helpers.ts, which pulls node:crypto into client bundles.
import { hashscanUrl } from "@sh/contracts/src/hashscan";

/**
 * The Hedera network the app runs on. NEXT_PUBLIC_ so client components agree with the server;
 * falls back to X402_NETWORK for server-only deployments, then testnet.
 */
export const hederaNetwork = (): string =>
  process.env.NEXT_PUBLIC_X402_NETWORK ?? process.env.X402_NETWORK ?? "hedera:testnet";

export const hashscanTx = (txId: string): string => hashscanUrl(hederaNetwork(), "transaction", txId);

export const hashscanTopicMessage = (topicId: string, consensusTimestamp: string): string =>
  `${hashscanUrl(hederaNetwork(), "topic", topicId)}/message/${consensusTimestamp}`;

export const hederaNetworkName = (): string => hederaNetwork().split(":")[1] ?? "testnet";
