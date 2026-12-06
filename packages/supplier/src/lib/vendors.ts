import { z } from "zod";
import { CostCategory } from "@sh/contracts";

/**
 * Other agents' x402 services this agent is willing to buy from. Configured,
 * never discovered at runtime: the agent only ever pays a vendor a human
 * allow-listed, and only up to that vendor's own ceiling.
 */
export const Vendor = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: CostCategory,
  url: z.string().url(),
  method: z.enum(["GET", "POST"]).default("POST"),
  /** Body field (POST) or query param (GET) the prompt is sent in. */
  promptField: z.string().default("prompt"),
  maxPriceHbar: z.string().regex(/^\d+(\.\d+)?$/),
  /** The vendor's expected payTo; a different one in the 402 is refused. Optional. */
  expectedPayTo: z.string().optional(),
});
export type Vendor = z.infer<typeof Vendor>;

export function parseVendors(raw: string | undefined): Vendor[] {
  if (!raw || raw.trim() === "") return [];
  const parsed = z.array(Vendor).parse(JSON.parse(raw));
  const seen = new Set<string>();
  for (const v of parsed) {
    if (seen.has(v.id)) throw new Error(`duplicate vendor id ${v.id}`);
    seen.add(v.id);
  }
  return parsed;
}

let cached: Vendor[] | undefined;
export function vendors(): Vendor[] {
  cached ??= parseVendors(process.env["VENDORS_JSON"]);
  return cached;
}

/** Pulls human text out of an unknown vendor response. */
export function extractText(body: unknown, max = 1200): string {
  if (typeof body === "string") return body.slice(0, max);
  if (body && typeof body === "object") {
    const o = body as Record<string, unknown>;
    for (const k of ["text", "output", "result", "content", "answer", "completion", "message"]) {
      if (typeof o[k] === "string") return (o[k] as string).slice(0, max);
    }
  }
  return JSON.stringify(body).slice(0, max);
}
