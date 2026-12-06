"use client";

// Audit list
import { useState } from "react";
import { Pagination, usePagination } from "~~/components/autovoyage/ui/Pagination";
import type { AuditCategory, AuditTrail } from "~~/types/autovoyage/plan";

const TABS: { key: "all" | AuditCategory; label: string }[] = [
  { key: "all", label: "All" },
  { key: "payment", label: "Payments" },
  { key: "approval", label: "Approvals" },
  { key: "refusal", label: "Refusals" },
];

export function AuditList({ trail }: { trail: AuditTrail }) {
  const [tab, setTab] = useState<"all" | AuditCategory>("all");
  const filtered = tab === "all" ? trail.rows : trail.rows.filter(r => r.category === tab);
  const { page, pageCount, slice, setPage, total, pageSize } = usePagination(filtered);

  return (
    <>
      <div className="flex w-fit rounded border border-av-border p-0.5">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
            className={`rounded px-4 py-1.5 text-[13px] font-medium transition-colors ${
              tab === t.key ? "bg-av-blue-tint text-av-blue" : "text-av-muted hover:text-av-text"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.1em] text-av-muted">{trail.group}</p>
        <div className="flex flex-col gap-2">
          {slice.map((row, i) => (
            <a
              key={i}
              href={row.href}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-4 rounded border border-av-border bg-av-card px-4 py-3 transition-colors hover:border-av-blue"
            >
              <div className="min-w-0">
                <p className="m-0 text-[14px] font-semibold text-av-text">{row.title}</p>
                <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-av-muted">{row.ref}</p>
              </div>
              <div className="flex flex-shrink-0 items-center gap-4">
                {row.amount ? (
                  <span className="font-mono text-[13px] font-medium text-av-text">{row.amount}</span>
                ) : null}
                <span className="w-24 text-right font-mono text-[11px] text-av-muted">{row.time}</span>
              </div>
            </a>
          ))}
          {slice.length === 0 ? (
            <p className="m-0 rounded border border-dashed border-av-border px-4 py-6 text-center text-[13px] text-av-muted">
              No events yet. Plan a trip and every payment, approval and refusal lands here.
            </p>
          ) : null}
        </div>
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onPage={setPage} />
      </div>
    </>
  );
}
