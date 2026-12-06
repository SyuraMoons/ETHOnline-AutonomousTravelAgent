// Books page — the supplier agent's P&L, read live from its HCS ledger and checked against
// Mirror Node transfers. Deliberately public (not in middleware.ts's matcher): it's the
// evidence page judges open, and it shows only on-chain data anyway.
import { BooksLedger } from "~~/components/autovoyage/books/BooksLedger";
import { formatSignedHbar } from "~~/components/autovoyage/books/format";
import { type Books, buildBooks } from "~~/services/hedera/books";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent books — AutoVoyage" };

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
    console.error("[books page]", e);
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  const color = tone === "good" ? "text-av-green" : tone === "bad" ? "text-av-amber" : "text-av-text";
  return (
    <div className="rounded border border-av-border bg-av-card px-5 py-4">
      <p className={`m-0 font-mono text-[20px] font-semibold ${color}`}>{value}</p>
      <p className="m-0 mt-0.5 text-[13px] text-av-text">{label}</p>
      {sub ? <p className="m-0 mt-0.5 text-[11px] text-av-muted">{sub}</p> : null}
    </div>
  );
}

const MODE_TONE: Record<string, string> = {
  active: "bg-av-green/10 text-av-green",
  frugal: "bg-av-amber/10 text-av-amber",
  dormant: "bg-av-border text-av-muted",
};

export default async function BooksPage() {
  const { books, error } = await load();
  const net = books ? BigInt(books.totals.net) : 0n;

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 px-6 py-6">
      <div>
        <h1 className="text-[22px] font-semibold text-av-text">Agent books</h1>
        <p className="m-0 mt-0.5 text-[13px] text-av-muted">
          One Hedera account earns from x402 sales and pays for its own inputs. Every row is read from the agent&apos;s
          public HCS ledger and checked against real Mirror Node transfers. Nothing is hand-entered.
        </p>
      </div>

      {error || !books ? (
        <p className="m-0 rounded border border-dashed border-av-border px-4 py-6 text-center text-[13px] text-av-muted">
          {error ?? "Unavailable."}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-av-border bg-av-card px-4 py-3 font-mono text-[12px] text-av-muted">
            <span
              className={`rounded px-2 py-0.5 font-sans text-[11px] font-medium ${MODE_TONE[books.mode] ?? "bg-av-blue-tint text-av-blue"}`}
            >
              {books.mode}
            </span>
            <span>
              account{" "}
              <a
                className="text-av-blue hover:underline"
                href={books.hashscan.account}
                target="_blank"
                rel="noreferrer"
              >
                {books.accountId}
              </a>
            </span>
            <span>
              ledger{" "}
              <a className="text-av-blue hover:underline" href={books.hashscan.topic} target="_blank" rel="noreferrer">
                {books.topicId}
              </a>
            </span>
            <span>{books.network}</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Balance" value={formatSignedHbar(books.balanceTinybar)} sub="live, from Mirror Node" />
            <Stat
              label="Operating net"
              value={formatSignedHbar(books.totals.net, { plus: true })}
              sub="revenue + costs + fees"
              tone={net > 0n ? "good" : net < 0n ? "bad" : undefined}
            />
            <Stat
              label="External revenue"
              value={formatSignedHbar(books.totals.externalRevenue)}
              sub="from non-builder payers"
            />
            <Stat
              label="Builder revenue"
              value={formatSignedHbar(books.totals.builderRevenue)}
              sub="own wallets, shown separately"
            />
            <Stat
              label="Costs paid"
              value={formatSignedHbar(books.totals.costs)}
              sub="inputs bought from other agents"
            />
            <Stat
              label="Network fees"
              value={formatSignedHbar(books.totals.networkFees)}
              sub="incl. its own HCS ledger fees"
            />
            <Stat
              label="Other inflows"
              value={formatSignedHbar(books.totals.otherInflows)}
              sub="top-ups, excluded from net"
            />
          </div>

          <BooksLedger rows={books.rows} />

          <p className="m-0 text-[11px] text-av-muted">
            Off-chain costs are not on this page: hosting and the planner&apos;s LLM calls are paid by the builders.
          </p>
        </>
      )}
    </div>
  );
}
