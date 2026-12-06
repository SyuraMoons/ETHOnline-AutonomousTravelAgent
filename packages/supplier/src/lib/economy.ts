import { hbarToTinybar } from "./tinybar.js";
import type { AgentMode } from "@sh/contracts";

/**
 * The agent's reaction to its own balance. Pure apart from one module-level
 * state cell, and free of config.ts so it can be tested without credentials.
 *
 *   active  — normal prices, may buy inputs
 *   frugal  — balance is low: prices rise, optional purchases still allowed
 *   dormant — nearly broke: stop spending entirely; keep selling zero-cost
 *             cached data so the balance can recover on its own
 */
export interface Thresholds {
  frugalBelow: bigint;
  dormantBelow: bigint;
}

export const THRESHOLDS: Thresholds = {
  frugalBelow: hbarToTinybar(process.env["FRUGAL_FLOOR_HBAR"] ?? "5"),
  dormantBelow: hbarToTinybar(process.env["DORMANT_FLOOR_HBAR"] ?? "1"),
};

const FRUGAL_BPS = process.env["FRUGAL_MULTIPLIER_BPS"]
  ? Number(process.env["FRUGAL_MULTIPLIER_BPS"])
  : 15_000;

export const NORMAL_BPS = 10_000;

export function modeForBalance(
  balance: bigint,
  t: Thresholds = THRESHOLDS,
): AgentMode {
  if (balance < t.dormantBelow) return "dormant";
  if (balance < t.frugalBelow) return "frugal";
  return "active";
}

/** Price multiplier in basis points (10_000 = 1.00x). */
export function multiplierBps(mode: AgentMode): number {
  return mode === "active" ? NORMAL_BPS : FRUGAL_BPS;
}

/** Spending is allowed in every mode but dormant. */
export function mayBuyInputs(mode: AgentMode): boolean {
  return mode !== "dormant";
}

let mode: AgentMode = "active";
let lastBalance: bigint | undefined;

export const currentMode = (): AgentMode => mode;
export const currentMultiplierBps = (): number => multiplierBps(mode);
export const lastKnownBalance = (): bigint | undefined => lastBalance;

export interface ModeChange {
  from: AgentMode;
  to: AgentMode;
  balance: bigint;
}

/** Feeds a fresh balance in; returns the transition if the mode moved. */
export function observeBalance(
  balance: bigint,
  t: Thresholds = THRESHOLDS,
): ModeChange | undefined {
  lastBalance = balance;
  const next = modeForBalance(balance, t);
  if (next === mode) return undefined;
  const change = { from: mode, to: next, balance };
  mode = next;
  return change;
}

/** Test seam. */
export function resetEconomy(): void {
  mode = "active";
  lastBalance = undefined;
}
