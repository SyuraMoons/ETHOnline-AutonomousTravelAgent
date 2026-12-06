import { PAY_TO } from "../config.js";
import { canSpend, mirrorBaseUrl } from "./hederaClient.js";
import { multiplierBps, observeBalance } from "./economy.js";
import { recordLedger } from "./ledger.js";

async function readBalance(): Promise<bigint> {
  const res = await fetch(
    `${mirrorBaseUrl()}/api/v1/balances?account.id=${encodeURIComponent(PAY_TO)}`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) throw new Error(`mirror balance ${res.status}`);
  const data = (await res.json()) as { balances: { balance: number }[] };
  return BigInt(data.balances[0]?.balance ?? 0);
}

async function tick(): Promise<void> {
  try {
    const change = observeBalance(await readBalance());
    if (!change) return;
    console.log(`[supplier] mode ${change.from} -> ${change.to} (balance ${change.balance} tinybar)`);
    recordLedger({
      type: "ModeChanged",
      from: change.from,
      to: change.to,
      balanceTinybar: change.balance.toString(),
      priceMultiplierBps: multiplierBps(change.to),
    });
  } catch (error) {
    // Never flip modes on a failed read: keep the last known mode.
    console.warn("[supplier] balance poll failed:", error instanceof Error ? error.message : error);
  }
}

/** Polls the agent's own balance and adapts. Only meaningful for a spending agent. */
export function startEconomyPoller(intervalMs = 60_000): void {
  if (!canSpend()) return;
  void tick();
  setInterval(() => void tick(), intervalMs).unref();
}
