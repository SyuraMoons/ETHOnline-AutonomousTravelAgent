import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import {
  PAY_TO,
  PAY_TO_PRIVATE_KEY,
  PAY_TO_KEY_TYPE,
  X402_NETWORK,
} from "../config.js";

/** "testnet" | "mainnet" | "previewnet", from the CAIP-2 X402_NETWORK. */
export function hederaNetworkName(network: string = X402_NETWORK): string {
  return network.split(":")[1]?.toLowerCase() ?? "testnet";
}

export function mirrorBaseUrl(network: string = X402_NETWORK): string {
  const name = hederaNetworkName(network);
  if (name === "mainnet") {
    return process.env["HEDERA_MIRROR_MAINNET_URL"] ?? "https://mainnet.mirrornode.hedera.com";
  }
  return process.env["HEDERA_MIRROR_TESTNET_URL"] ?? "https://testnet.mirrornode.hedera.com";
}

/** True when this supplier holds PAY_TO's key and may therefore spend. */
export function canSpend(): boolean {
  return PAY_TO_PRIVATE_KEY !== undefined;
}

export function payToPrivateKey(): PrivateKey {
  if (!PAY_TO_PRIVATE_KEY) {
    throw new Error("[supplier] PAY_TO_PRIVATE_KEY is not configured");
  }
  return PAY_TO_KEY_TYPE === "ed25519"
    ? PrivateKey.fromStringED25519(PAY_TO_PRIVATE_KEY)
    : PrivateKey.fromStringECDSA(PAY_TO_PRIVATE_KEY);
}

let client: Client | undefined;

/** Client whose operator is the PAY_TO account — it pays every fee it incurs. */
export function getAgentClient(): Client {
  if (client) return client;
  const name = hederaNetworkName();
  const base =
    name === "mainnet"
      ? Client.forMainnet()
      : name === "previewnet"
        ? Client.forPreviewnet()
        : Client.forTestnet();
  client = base.setOperator(AccountId.fromString(PAY_TO), payToPrivateKey());
  return client;
}
