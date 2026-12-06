import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { canonicalJson } from "@sh/contracts";
import { createHash } from "node:crypto";
import { HBAR_ASSET } from "../config.js";
import { canSpend } from "../lib/hederaClient.js";
import { currentMode, currentMultiplierBps, mayBuyInputs } from "../lib/economy.js";
import { priceTinybars } from "../lib/pricing.js";
import { hbarToTinybar } from "../lib/tinybar.js";
import { checkSpend, createDailySpend } from "../lib/spendGuard.js";
import { vendors, extractText, type Vendor } from "../lib/vendors.js";
import { payVendor, quoteVendor, VendorError, type VendorQuote } from "../lib/buyer.js";
import { recordLedger, recordSale } from "../lib/ledger.js";
import { registerRoute, withPayment } from "../services/x402/server.js";
import { flightQuotes } from "./flights.js";

/**
 * GET /v1/trips/brief — the route where the agent is a middleman.
 *
 * It sells cached flight data plus a written summary it BUYS, per request, from
 * another agent's x402 service, paid from its own balance. The price a buyer
 * sees is the vendor's quote plus a margin plus the data price, so every sale
 * is margin-positive by construction and the cost is a real on-chain payment
 * to a third party. If the vendor fails, nothing is settled: the handler
 * returns an error before withPayment ever settles the buyer's payment.
 */

const QuerySchema = z.object({
  origin: z.string().min(1),
  destination: z.string().min(1),
  departDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "departDate must be YYYY-MM-DD"),
  paxCount: z.coerce.number().int().positive().default(1),
});
type BriefQuery = z.infer<typeof QuerySchema>;

const PARAMS = ["origin", "destination", "departDate", "paxCount"] as const;

export const BRIEF_MARGIN_BPS = process.env["BRIEF_MARGIN_BPS"]
  ? Number(process.env["BRIEF_MARGIN_BPS"])
  : 2_000;
/**
 * How far a vendor's fresh price may rise above the price the buyer was quoted.
 * USD-pegged vendors re-price in HBAR as the exchange rate moves. Capped at
 * the margin, so a sale can lose margin but never money.
 */
export const VENDOR_PRICE_TOLERANCE_BPS = Math.min(
  process.env["VENDOR_PRICE_TOLERANCE_BPS"] ? Number(process.env["VENDOR_PRICE_TOLERANCE_BPS"]) : 500,
  BRIEF_MARGIN_BPS,
);
const PER_TX_MAX =hbarToTinybar(process.env["VENDOR_PER_TX_MAX_HBAR"] ?? "1");
const DAILY_BUDGET = hbarToTinybar(process.env["VENDOR_DAILY_BUDGET_HBAR"] ?? "10");
const QUOTE_TTL_MS = 5 * 60_000;

const daily = createDailySpend();

interface BriefQuoteEntry {
  vendor: Vendor;
  vendorQuote: VendorQuote;
  totalTinybar: bigint;
  expiresAt: number;
}
const briefQuotes = new Map<string, BriefQuoteEntry>();

const keyFor = (q: BriefQuery) =>
  createHash("sha256")
    .update(
      canonicalJson({
        o: q.origin.trim().toUpperCase(),
        d: q.destination.trim().toUpperCase(),
        t: q.departDate,
        p: q.paxCount,
      }),
    )
    .digest("hex");

const promptFor = (q: BriefQuery) =>
  `Write a concise 3-sentence travel brief for ${q.paxCount} traveller(s) flying ${q.origin} to ${q.destination} on ${q.departDate}: what to expect and one practical tip.`;

function sweep(): void {
  const now = Date.now();
  for (const [k, v] of briefQuotes) if (v.expiresAt < now) briefQuotes.delete(k);
}

/** Pure: what a buyer pays for a brief. Exported for tests. */
export function briefPrice(
  vendorTinybar: bigint,
  dataTinybar: bigint,
  marginBps = BRIEF_MARGIN_BPS,
): bigint {
  return (vendorTinybar * BigInt(10_000 + marginBps)) / 10_000n + dataTinybar;
}

/** Pure: may the agent pay `fresh` when the buyer's price was built on `quoted`? Exported for tests. */
export function vendorPriceAcceptable(
  fresh: bigint,
  quoted: bigint,
  toleranceBps = VENDOR_PRICE_TOLERANCE_BPS,
): boolean {
  return fresh * 10_000n <= quoted * BigInt(10_000 + toleranceBps);
}

function parseQuery(raw: Record<string, unknown>) {
  const picked: Record<string, unknown> = {};
  for (const name of PARAMS) picked[name] = typeof raw[name] === "string" ? raw[name] : undefined;
  return QuerySchema.safeParse(picked);
}

/** Why the brief cannot be sold right now, or undefined when it can. */
export function briefUnavailable(): string | undefined {
  if (!canSpend()) return "agent_cannot_spend";
  if (vendors().length === 0) return "no_vendor_configured";
  if (!mayBuyInputs(currentMode())) return "dormant";
  return undefined;
}

async function ensureQuote(q: BriefQuery): Promise<BriefQuoteEntry> {
  sweep();
  const key = keyFor(q);
  const existing = briefQuotes.get(key);
  if (existing) return existing;

  // First vendor that quotes within its own ceiling and our guard wins.
  let lastError = "no vendor quoted";
  for (const vendor of vendors()) {
    try {
      const vendorQuote = await quoteVendor(vendor, promptFor(q));
      if (vendorQuote.amountTinybar > hbarToTinybar(vendor.maxPriceHbar)) {
        lastError = `${vendor.id} above its max price`;
        continue;
      }
      const verdict = checkSpend({
        amount: vendorQuote.amountTinybar,
        mode: currentMode(),
        perTxMax: PER_TX_MAX,
        dailyBudget: DAILY_BUDGET,
        spentToday: daily.spent(),
      });
      if (!verdict.ok) {
        lastError = verdict.reason;
        continue;
      }
      const data = priceTinybars("flights", flightQuotes.getOrCreate(q).results.length, currentMultiplierBps());
      const entry: BriefQuoteEntry = {
        vendor,
        vendorQuote,
        totalTinybar: briefPrice(vendorQuote.amountTinybar, data),
        expiresAt: Date.now() + QUOTE_TTL_MS,
      };
      briefQuotes.set(key, entry);
      return entry;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }
  throw new VendorError(lastError);
}

async function gate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = parseQuery(req.query as Record<string, unknown>);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    return;
  }
  const unavailable = briefUnavailable();
  if (unavailable) {
    res.status(503).json({ error: "brief_unavailable", reason: unavailable, mode: currentMode() });
    return;
  }
  try {
    await ensureQuote(parsed.data);
  } catch (error) {
    res.status(503).json({
      error: "brief_unavailable",
      reason: "vendor_unavailable",
      message: error instanceof Error ? error.message : String(error),
    });
    return;
  }
  next();
}

registerRoute("GET /v1/trips/brief", async (context) => {
  const raw: Record<string, unknown> = {};
  for (const name of PARAMS) raw[name] = context.adapter.getQueryParam?.(name);
  const parsed = parseQuery(raw);
  // gate() has already rejected malformed queries and cached a quote for valid
  // ones; a miss here means the quote expired mid-flight, which must fail
  // closed rather than invent a price.
  const entry = parsed.success ? briefQuotes.get(keyFor(parsed.data)) : undefined;
  if (!entry) throw new Error("no brief quote — retry");
  return { asset: HBAR_ASSET, amount: entry.totalTinybar.toString() };
});

export const briefRouter = Router();
briefRouter.get(
  "/v1/trips/brief",
  gate,
  withPayment(
    async (req) => {
      const parsed = parseQuery(req.query as Record<string, unknown>);
      if (!parsed.success) return { error: "invalid query", status: 400 };
      const q = parsed.data;
      const entry = briefQuotes.get(keyFor(q));
      if (!entry) return { error: "quote_expired", status: 409 };

      // Re-quote: the vendor's challenge is short-lived, and its price may have moved.
      let fresh: VendorQuote;
      try {
        fresh = await quoteVendor(entry.vendor, promptFor(q));
      } catch (error) {
        return { error: `vendor_unavailable: ${error instanceof Error ? error.message : error}`, status: 502 };
      }
      if (
        !vendorPriceAcceptable(fresh.amountTinybar, entry.vendorQuote.amountTinybar) ||
        fresh.amountTinybar > hbarToTinybar(entry.vendor.maxPriceHbar)
      ) {
        return { error: "vendor_price_changed", status: 409 };
      }
      const verdict = checkSpend({
        amount: fresh.amountTinybar,
        mode: currentMode(),
        perTxMax: PER_TX_MAX,
        dailyBudget: DAILY_BUDGET,
        spentToday: daily.spent(),
      });
      if (!verdict.ok) return { error: verdict.reason, status: 503 };

      daily.reserve(fresh.amountTinybar);
      let paid;
      try {
        paid = await payVendor(fresh);
      } catch (error) {
        daily.release(fresh.amountTinybar);
        return { error: `vendor_payment_failed: ${error instanceof Error ? error.message : error}`, status: 502 };
      }

      recordLedger({
        type: "CostPaid",
        txId: paid.transaction,
        vendorId: entry.vendor.id,
        vendorPayTo: paid.payTo,
        amountTinybar: paid.amountTinybar.toString(),
        category: entry.vendor.category,
        purpose: "trip brief",
      });

      const flights = [...flightQuotes.getOrCreate(q).results]
        .sort((a, b) => a.priceMinor - b.priceMinor)
        .slice(0, 5);
      return {
        body: {
          summary: extractText(paid.body),
          summarySource: { vendor: entry.vendor.name, transaction: paid.transaction },
          flights,
        },
      };
    },
    (sale) => recordSale(sale),
  ),
);
