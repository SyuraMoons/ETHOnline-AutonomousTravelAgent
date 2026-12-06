import type { AgentMode } from "@sh/contracts";
import { mayBuyInputs } from "./economy.js";

/**
 * The one place that decides whether the agent may pay for something. Pure and
 * synchronous, modelled on the planner's checkMandate(): it is checked against
 * the vendor's QUOTED price before any HBAR moves, never after.
 */
export type SpendRefusal =
  | "dormant_mode"
  | "per_tx_ceiling_exceeded"
  | "daily_budget_exceeded"
  | "vendor_price_changed";

export interface SpendRequest {
  amount: bigint;
  mode: AgentMode;
  perTxMax: bigint;
  dailyBudget: bigint;
  spentToday: bigint;
}

export function checkSpend(
  r: SpendRequest,
): { ok: true } | { ok: false; reason: SpendRefusal } {
  if (!mayBuyInputs(r.mode)) return { ok: false, reason: "dormant_mode" };
  if (r.amount > r.perTxMax) return { ok: false, reason: "per_tx_ceiling_exceeded" };
  if (r.spentToday + r.amount > r.dailyBudget) {
    return { ok: false, reason: "daily_budget_exceeded" };
  }
  return { ok: true };
}

/** Per-UTC-day running total, with reserve/release so concurrent buys can't both squeeze under the cap. */
export function createDailySpend(now: () => number = Date.now) {
  let day = "";
  let total = 0n;
  const roll = () => {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      total = 0n;
    }
  };
  return {
    spent(): bigint {
      roll();
      return total;
    },
    reserve(amount: bigint): void {
      roll();
      total += amount;
    },
    release(amount: bigint): void {
      roll();
      total = total > amount ? total - amount : 0n;
    },
  };
}
