/**
 * One-time setup: creates the public HCS topic the supplier's revenue/cost
 * ledger is written to, and prints the id for HCS_LEDGER_TOPIC_ID.
 *
 * Submit key = the PAY_TO key, so only the agent can write; reads stay public.
 * Network follows X402_NETWORK, so run it once per network (testnet, mainnet).
 *
 * Usage: npm run ledger:create-topic   (reads packages/supplier/.env)
 */
import "dotenv/config";
import { TopicCreateTransaction } from "@hiero-ledger/sdk";
import { getAgentClient, hederaNetworkName, payToPrivateKey } from "../src/lib/hederaClient.js";
import { PAY_TO } from "../src/config.js";

async function main() {
  const key = payToPrivateKey();
  const client = getAgentClient();
  const receipt = await (
    await new TopicCreateTransaction()
      .setSubmitKey(key.publicKey)
      .setTopicMemo(`Meridian agent ledger (${PAY_TO})`)
      .execute(client)
  ).getReceipt(client);
  if (!receipt.topicId) throw new Error("receipt had no topicId");
  const network = hederaNetworkName();
  console.log(`Created ledger topic ${receipt.topicId.toString()} on ${network}`);
  console.log(`  HCS_LEDGER_TOPIC_ID=${receipt.topicId.toString()}`);
  console.log(`  https://hashscan.io/${network}/topic/${receipt.topicId.toString()}`);
  client.close();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
