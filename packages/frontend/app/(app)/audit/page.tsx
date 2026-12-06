// Audit page — the real HCS audit topic, read live from Mirror Node on every request.
import { AuditList } from "~~/components/autovoyage/audit/AuditList";
import { readAuditTrail } from "~~/services/hedera/auditTrail";
import type { AuditTrail } from "~~/types/autovoyage/plan";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  let trail: AuditTrail;
  try {
    trail = await readAuditTrail();
  } catch (err) {
    console.error("[audit page]", err);
    trail = { group: "Mirror Node is unreachable right now. Try again shortly.", rows: [] };
  }

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col px-6 py-6">
      <h1 className="text-[22px] font-semibold text-av-text">Audit trail</h1>
      <p className="m-0 mb-5 mt-0.5 text-[13px] text-av-muted">
        Every payment, approval, booking and refusal, written to a public Hedera topic. Click a row to see it on
        HashScan.
      </p>
      <AuditList trail={trail} />
    </div>
  );
}
