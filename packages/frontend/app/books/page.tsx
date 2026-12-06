import { buildBooks, type BookRow, type Books } from "~~/services/hedera/books";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent books — Meridian" };

const hbar = (tinybar: string) => {
  const n = BigInt(tinybar);
  const sign = n < 0n ? "-" : "";
  const abs = n < 0n ? -n : n;
  const whole = abs / 100_000_000n;
  const frac = (abs % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return `${sign}${whole}${frac ? "." + frac : ""} ℏ`;
};

async function load(): Promise<{ books?: Books; error?: string }> {
  const accountId = process.env.BOOKS_ACCOUNT_ID;
  const topicId = process.env.HCS_LEDGER_TOPIC_ID;
  if (!accountId || !topicId) return { error: "Books are not configured (BOOKS_ACCOUNT_ID, HCS_LEDGER_TOPIC_ID)." };
  try {
    return {
      books: await buildBooks({
        accountId,
        topicId,
        network: process.env.X402_NETWORK ?? "hedera:testnet",
        builderAccounts: (process.env.BUILDER_ACCOUNT_IDS ?? "")
          .split(",")
          .map(s => s.trim())
          .filter(Boolean),
        fromTimestamp: process.env.BOOKS_START_TIMESTAMP || undefined,
      }),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

const KIND_LABEL: Record<BookRow["kind"], string> = {
  revenue: "Revenue",
  cost: "Cost",
  fee: "Network fee",
  other_inflow: "Other inflow",
  mode: "Mode",
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-base-300 bg-base-100 p-4">
      <div className="text-xs uppercase tracking-wide opacity-60">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub ? <div className="mt-1 text-xs opacity-60">{sub}</div> : null}
    </div>
  );
}

export default async function BooksPage() {
  const { books, error } = await load();
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Meridian — agent books</h1>
        <p className="mt-1 text-sm opacity-70">
          One Hedera account earns from x402 sales and pays for its own inputs. Every row below is read from the
          agent&apos;s public HCS ledger and checked against real Mirror Node transfers. Nothing is hand-entered.
        </p>
      </header>

      {error || !books ? (
        <p className="rounded-lg border border-base-300 p-4 text-sm">{error ?? "Unavailable."}</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Balance" value={hbar(books.balanceTinybar)} sub={`mode: ${books.mode}`} />
            <Stat label="External revenue" value={hbar(books.totals.externalRevenue)} sub="from non-builder payers" />
            <Stat label="Costs paid" value={hbar(books.totals.costs)} sub="inputs bought from other agents" />
            <Stat label="Network fees" value={hbar(books.totals.networkFees)} sub="incl. its own HCS ledger fees" />
          </section>
          <section className="grid gap-3 sm:grid-cols-3">
            <Stat label="Builder revenue" value={hbar(books.totals.builderRevenue)} sub="own wallets, not counted" />
            <Stat label="Other inflows" value={hbar(books.totals.otherInflows)} sub="top-ups / unannotated, shown not hidden" />
            <Stat label="Operating net" value={hbar(books.totals.net)} sub="revenue + costs + fees" />
          </section>

          <p className="text-sm">
            Account{" "}
            <a className="link" href={books.hashscan.account} target="_blank" rel="noreferrer">
              {books.accountId}
            </a>{" "}
            · Ledger topic{" "}
            <a className="link" href={books.hashscan.topic} target="_blank" rel="noreferrer">
              {books.topicId}
            </a>{" "}
            · {books.network}
          </p>

          <div className="overflow-x-auto rounded-lg border border-base-300">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Type</th>
                  <th>Detail</th>
                  <th>Counterparty</th>
                  <th className="text-right">Amount</th>
                  <th>Tx</th>
                </tr>
              </thead>
              <tbody>
                {[...books.rows].reverse().map((r, i) => (
                  <tr key={`${r.txId ?? r.consensusTimestamp}-${i}`}>
                    <td className="whitespace-nowrap text-xs">
                      {r.consensusTimestamp
                        ? new Date(Number(r.consensusTimestamp.split(".")[0]) * 1000).toISOString().replace("T", " ").slice(0, 19)
                        : ""}
                    </td>
                    <td>
                      {KIND_LABEL[r.kind]}
                      {r.kind === "revenue" ? (r.external ? " · external" : " · builder") : ""}
                      {!r.verified ? " · unverified" : ""}
                    </td>
                    <td>{r.label}</td>
                    <td className="font-mono text-xs">{r.counterparty ?? ""}</td>
                    <td className="text-right tabular-nums">{r.kind === "mode" ? "" : hbar(r.tinybar)}</td>
                    <td>
                      {r.hashscanUrl ? (
                        <a className="link" href={r.hashscanUrl} target="_blank" rel="noreferrer">
                          HashScan
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs opacity-60">
            Off-chain costs are not on this page: hosting and the planner&apos;s LLM calls are paid by the builders.
          </p>
        </>
      )}
    </main>
  );
}
