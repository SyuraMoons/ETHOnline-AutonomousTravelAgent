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
  /**
   * How the prompt is sent. "prompt": one flat field, `promptField`.
   * "openai-chat": an OpenAI-style chat-completions body (POST only), which
   * needs `model`.
   */
  format: z.enum(["prompt", "openai-chat"]).default("prompt"),
  /** Body field (POST) or query param (GET) the prompt is sent in ("prompt" format). */
  promptField: z.string().default("prompt"),
  /** Model name, for the "openai-chat" format. */
  model: z.string().min(1).optional(),
  /** max_tokens, for the "openai-chat" format. */
  maxTokens: z.number().int().positive().default(300),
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
    if (v.format === "openai-chat" && (v.method !== "POST" || !v.model)) {
      throw new Error(`vendor ${v.id}: openai-chat needs method POST and a model`);
    }
  }
  return parsed;
}

let cached: Vendor[] | undefined;
export function vendors(): Vendor[] {
  cached ??= parseVendors(process.env["VENDORS_JSON"]);
  return cached;
}

/** The exact request sent to a vendor; quote and pay must send the same one. */
export function vendorRequest(vendor: Vendor, prompt: string): { url: string; init: RequestInit } {
  if (vendor.method === "GET") {
    const u = new URL(vendor.url);
    u.searchParams.set(vendor.promptField, prompt);
    return { url: u.toString(), init: { method: "GET" } };
  }
  const body =
    vendor.format === "openai-chat"
      ? { model: vendor.model, max_tokens: vendor.maxTokens, messages: [{ role: "user", content: prompt }] }
      : { [vendor.promptField]: prompt };
  return {
    url: vendor.url,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  };
}

/** Pulls human text out of an unknown vendor response. */
export function extractText(body: unknown, max = 1200): string {
  if (typeof body === "string") return body.slice(0, max);
  if (body && typeof body === "object") {
    const o = body as Record<string, unknown>;
    // OpenAI-style chat completion: choices[0].message.content
    const choice = Array.isArray(o["choices"]) ? (o["choices"][0] as Record<string, unknown> | undefined) : undefined;
    const content = (choice?.["message"] as Record<string, unknown> | undefined)?.["content"];
    if (typeof content === "string") return content.trim().slice(0, max);
    for (const k of ["text", "output", "result", "content", "answer", "completion", "message"]) {
      if (typeof o[k] === "string") return (o[k] as string).slice(0, max);
    }
  }
  return JSON.stringify(body).slice(0, max);
}
