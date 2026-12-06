import { Router } from "express";
import { FACILITATOR_URL, HCS_LEDGER_TOPIC_ID, PAY_TO, X402_NETWORK } from "../config.js";
import { canSpend } from "../lib/hederaClient.js";
import { currentMode, currentMultiplierBps } from "../lib/economy.js";
import { cachedInventoryCount } from "../lib/inventory.js";

export const healthRouter = Router();

healthRouter.get("/health", async (_req, res) => {
  let facilitatorReachable = false;
  try {
    const response = await fetch(`${FACILITATOR_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    facilitatorReachable = response.ok;
  } catch {
    facilitatorReachable = false;
  }

  res.json({
    ok: facilitatorReachable,
    payTo: PAY_TO,
    network: X402_NETWORK,
    facilitatorUrl: FACILITATOR_URL,
    facilitatorReachable,
    inventoryRows: cachedInventoryCount(),
    agent: {
      canSpend: canSpend(),
      mode: currentMode(),
      priceMultiplierBps: currentMultiplierBps(),
      ledgerTopicId: HCS_LEDGER_TOPIC_ID ?? null,
    },
  });
});
