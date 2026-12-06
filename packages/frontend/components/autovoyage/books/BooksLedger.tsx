"use client";

// Books ledger — every row of the agent's HCS ledger joined to Mirror Node, filterable by kind.
// Same card-row recipe as AuditList so /books reads as part of the app, not a bolt-on.
import { useState } from "react";
import { formatConsensusTime, formatSignedHbar } from "./format";
import { Pagination, usePagination } from "~~/components/autovoyage/ui/Pagination";
import type { BookRow } from "~~/services/hedera/books";

type Tab = "all" | "revenue" | "cost" | "fee" | "other";

const TABS: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "revenue", label: "Revenue" },
  { key: "cost", label: "Costs" },
  { key: "fee", label: "Fees" },
  { key: "other", label: "Other" },
];

const KIND_LABEL: Record<BookRow["kind"], string> = {
  revenue: "Revenue",
  cost: "Cost",
  fee: "Network fee",
  other_inflow: "Other inflow",
  mode: "Mode change",
};

const matches = (row: BookRow, tab: Tab) =>
  tab === "all" || (tab === "other" ? row.kind === "other_inflow" || row.kind === "mode" : row.kind === tab);

function dotClass(row: BookRow) {
  if (row.kind === "revenue") return "bg-av-green";
  if (row.kind === "cost" || row.kind === "fee") return "bg-av-amber";
  return "bg-av-blue";
}

function meta(row: BookRow) {
  const parts = [KIND_LABEL[row.kind]];
  if (row.kind === "revenue") parts.push(row.external ? "external" : "builder");
  if (row.counterparty) parts.push(row.counterparty);
  return parts.join(" · ");
}

function Row({ row }: { row: BookRow }) {
  const amount = row.kind === "mode" ? null : formatSignedHbar(row.tinybar, { plus: true });
  const positive = BigInt(row.tinybar) > 0n;
  const body = (
    <>
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded bg-av-bg">
        <span className={`h-2 w-2 rounded-full ${dotClass(row)}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 flex items-center gap-2 text-[14px] font-semibold text-av-text">
          <span className="truncate">{row.label}</span>
          {!row.verified ? (
            <span className="flex-shrink-0 rounded bg-av-amber/10 px-2 py-0.5 text-[11px] font-medium text-av-amber">
              unverified
            </span>
          ) : null}
        </p>
        <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-av-muted">{meta(row)}</p>
      </div>
      <div className="flex-shrink-0 text-right">
        {amount ? (
          <p className={`m-0 font-mono text-[13px] font-medium ${positive ? "text-av-green" : "text-av-text"}`}>
            {amount}
          </p>
        ) : null}
        <p className="m-0 mt-0.5 font-mono text-[11px] text-av-muted">{formatConsensusTime(row.consensusTimestamp)}</p>
      </div>
    </>
  );

  const cls = "flex items-center gap-3 rounded border border-av-border bg-av-card px-4 py-3";
  return row.hashscanUrl ? (
    <a
      href={row.hashscanUrl}
      target="_blank"
      rel="noreferrer"
      className={`${cls} no-underline transition-colors hover:border-av-blue`}
    >
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function BooksLedger({ rows }: { rows: BookRow[] }) {
  const [tab, setTab] = useState<Tab>("all");
  // Newest first — the ledger is read oldest-first from Mirror Node.
  const filtered = [...rows].reverse().filter(r => matches(r, tab));
  const { page, pageCount, slice, setPage, total, pageSize } = usePagination(filtered);

  return (
    <div>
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
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.1em] text-av-muted">
          Ledger · {total} {total === 1 ? "entry" : "entries"}
        </p>
        <div className="flex flex-col gap-2">
          {slice.map((row, i) => (
            <Row key={`${row.txId ?? row.consensusTimestamp}-${i}`} row={row} />
          ))}
          {slice.length === 0 ? (
            <p className="m-0 rounded border border-dashed border-av-border px-4 py-6 text-center text-[13px] text-av-muted">
              Nothing in this category yet.
            </p>
          ) : null}
        </div>
        <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} onPage={setPage} />
      </div>
    </div>
  );
}
