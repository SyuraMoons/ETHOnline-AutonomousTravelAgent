import { z } from "zod";

// The agent's public revenue/cost ledger: one JSON message per event on a
// dedicated HCS topic, {type, v, ...}, under 1KB. Separate from the audit and
// registry topics. Amounts are tinybar STRINGS, never floats (1 HBAR = 1e8).
const LedgerEventBase = z.object({
  eventId: z.string(),
  v: z.literal(1),
  timestamp: z.string().datetime(),
  agentId: z.string(),
});

const Tinybar = z.string().regex(/^\d+$/);

export const RevenueReceived = LedgerEventBase.extend({
  type: z.literal("RevenueReceived"),
  txId: z.string(),
  payer: z.string(),
  amountTinybar: Tinybar,
  route: z.string(),
  resultCount: z.number().int().optional(),
});

// The settle call timed out, so the transfer may or may not have landed.
// Recorded so the books never silently drop a sale; /books reconciles it
// against Mirror Node.
export const RevenueUnconfirmed = LedgerEventBase.extend({
  type: z.literal("RevenueUnconfirmed"),
  route: z.string(),
  amountTinybar: Tinybar,
});

export const CostCategory = z.enum(["inference", "data", "compute"]);
export type CostCategory = z.infer<typeof CostCategory>;

export const CostPaid = LedgerEventBase.extend({
  type: z.literal("CostPaid"),
  txId: z.string(),
  vendorId: z.string(),
  vendorPayTo: z.string(),
  amountTinybar: Tinybar,
  category: CostCategory,
  purpose: z.string(),
});

export const AgentMode = z.enum(["active", "frugal", "dormant"]);
export type AgentMode = z.infer<typeof AgentMode>;

export const ModeChanged = LedgerEventBase.extend({
  type: z.literal("ModeChanged"),
  from: AgentMode,
  to: AgentMode,
  balanceTinybar: Tinybar,
  priceMultiplierBps: z.number().int(),
});

export const LedgerEvent = z.discriminatedUnion("type", [
  RevenueReceived,
  RevenueUnconfirmed,
  CostPaid,
  ModeChanged,
]);
export type LedgerEvent = z.infer<typeof LedgerEvent>;
