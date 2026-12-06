import { x402Client, x402HTTPClient } from "@x402/core/client";
import type { PaymentRequired, SettleResponse } from "@x402/core/types";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { PAY_TO, X402_NETWORK } from "../config.js";
import { payToPrivateKey } from "./hederaClient.js";
import type { Vendor } from "./vendors.js";

/**
 * The agent as a BUYER: pays another agent's x402 service from PAY_TO's own
 * balance (treasury mode — nobody's allowance, nobody else's money).
 *
 * Split into quote() + pay() like the planner's buyer, so spendGuard checks the
 * REAL quoted price before a single tinybar moves.
 */
export class VendorError extends Error {}

export interface VendorQuote {
  paymentRequired: PaymentRequired;
  amountTinybar: bigint;
  payTo: string;
  init: RequestInit;
  url: string;
}

function httpClient(): x402HTTPClient {
  const signer = createClientHederaSigner(PAY_TO, payToPrivateKey(), {
    network: X402_NETWORK as `${string}:${string}`,
  });
  // @x402/core 2.25 ships spend controls that default to a USDC-only allowlist.
  // Native HBAR is the whole point here, so they are off — spendGuard is the
  // real brake and is stricter (per-vendor ceiling, daily budget, mode).
  const client = new x402Client()
    .register(X402_NETWORK as `${string}:${string}`, new ExactHederaScheme(signer))
    .setSpendControls(false);
  return new x402HTTPClient(client);
}

function request(vendor: Vendor, prompt: string): { url: string; init: RequestInit } {
  if (vendor.method === "GET") {
    const u = new URL(vendor.url);
    u.searchParams.set(vendor.promptField, prompt);
    return { url: u.toString(), init: { method: "GET" } };
  }
  return {
    url: vendor.url,
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [vendor.promptField]: prompt }),
    },
  };
}

export async function quoteVendor(vendor: Vendor, prompt: string): Promise<VendorQuote> {
  const { url, init } = request(vendor, prompt);
  let first: Response;
  try {
    first = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new VendorError(`vendor unreachable: ${error instanceof Error ? error.message : error}`);
  }
  if (first.status !== 402) {
    throw new VendorError(`vendor did not return a 402 challenge (got ${first.status})`);
  }
  const body = await first.clone().json().catch(() => undefined);
  const paymentRequired = httpClient().getPaymentRequiredResponse((n) => first.headers.get(n), body);
  const accepted = paymentRequired.accepts.find((a) => a.network === X402_NETWORK && a.asset === "0.0.0");
  if (!accepted) throw new VendorError("vendor does not accept HBAR on this network");
  if (vendor.expectedPayTo && accepted.payTo !== vendor.expectedPayTo) {
    throw new VendorError(`vendor payTo ${accepted.payTo} is not the allow-listed account`);
  }
  // Pay only the option we vetted.
  return {
    paymentRequired: { ...paymentRequired, accepts: [accepted] },
    amountTinybar: BigInt(accepted.amount),
    payTo: accepted.payTo,
    init,
    url,
  };
}

export interface VendorPaid {
  body: unknown;
  transaction: string;
  payer: string;
  payTo: string;
  amountTinybar: bigint;
}

export async function payVendor(quote: VendorQuote): Promise<VendorPaid> {
  const http = httpClient();
  const payload = await http.createPaymentPayload(quote.paymentRequired);
  const headers = http.encodePaymentSignatureHeader(payload);
  let paid: Response;
  try {
    paid = await fetch(quote.url, {
      ...quote.init,
      headers: { ...(quote.init.headers as Record<string, string> | undefined), ...headers },
      signal: AbortSignal.timeout(130_000),
    });
  } catch (error) {
    throw new VendorError(`vendor unreachable after payment: ${error instanceof Error ? error.message : error}`);
  }
  const result = await http.processResponse(paid);
  if (result.paymentStatus !== "settled") {
    throw new VendorError(`vendor payment not settled (${result.paymentStatus}, http ${result.status})`);
  }
  const settle = result.header as SettleResponse | undefined;
  if (!settle?.transaction) throw new VendorError("settled but no transaction id in the response");
  return {
    body: result.body,
    transaction: settle.transaction,
    payer: settle.payer ?? PAY_TO,
    payTo: quote.payTo,
    amountTinybar: quote.amountTinybar,
  };
}
