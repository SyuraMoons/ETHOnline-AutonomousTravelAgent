import { AuditEvent } from "@sh/contracts";
import "server-only";
import { fetchTopicMessages } from "~~/services/hedera/mirrorNode";
import type { AuditRow, AuditTrail } from "~~/types/autovoyage/plan";
import { hashscanTopicMessage } from "~~/utils/hashscan";

const short = (s: string) => (s.length > 14 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s);

/** Consensus seconds → "Dec 6, 14:32" in UTC, so server and reader agree on the clock. */
function formatTime(consensusTimestamp: string): string {
  const d = new Date(Number(consensusTimestamp.split(".")[0]) * 1000);
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, ${d.toLocaleTimeString(
    "en-GB",
    { hour: "2-digit", minute: "2-digit", timeZone: "UTC" },
  )}`;
}

function toRow(e: AuditEvent): Omit<AuditRow, "time" | "href"> {
  switch (e.type) {
    case "DataPayment":
      return {
        title: "Agent bought data · x402",
        ref: `${e.txId} → ${e.payTo}`,
        amount: `−${e.amountHbar} HBAR`,
        category: "payment",
      };
    case "HumanApproval":
      return {
        title: "You approved an itinerary",
        ref: `${short(e.itineraryHash)} · ${e.payerAccountId}`,
        category: "approval",
      };
    case "BookingExecuted":
      return {
        title: "Booking executed · simulated",
        ref: e.bookingId,
        amount: `${(e.fareTotalMinor / 100).toFixed(2)} ${e.currency}`,
        category: "approval",
      };
    case "ActionRefused":
      return {
        title: `Agent refused · ${e.reason.replaceAll("_", " ")}`,
        ref: `plan ${short(e.planId)}`,
        category: "refusal",
      };
  }
}

/**
 * The whole HCS audit topic, newest first, read live from Mirror Node — the same source as
 * GET /api/audit/[planId], across every plan. Malformed or pre-schema messages are skipped.
 */
export async function readAuditTrail(): Promise<AuditTrail & { topicId: string | null }> {
  const topicId = process.env.HCS_AUDIT_TOPIC_ID;
  if (!topicId) return { topicId: null, group: "Audit topic not configured", rows: [] };

  const messages = await fetchTopicMessages(topicId, { order: "desc", limit: 100 });
  const rows: AuditRow[] = [];
  for (const m of messages) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
    } catch {
      continue;
    }
    const result = AuditEvent.safeParse(parsed);
    if (!result.success) continue;
    rows.push({
      ...toRow(result.data),
      time: formatTime(m.consensus_timestamp),
      href: hashscanTopicMessage(topicId, m.consensus_timestamp),
    });
  }
  return { topicId, group: `HCS topic ${topicId} · live from Mirror Node`, rows };
}
