import { NextResponse } from "next/server";
import { buildBooks } from "~~/services/hedera/books";

export const dynamic = "force-dynamic";

/** Public read: the agent's revenue/cost books, reconciled against Mirror Node. */
export async function GET() {
  const accountId = process.env.BOOKS_ACCOUNT_ID;
  const topicId = process.env.HCS_LEDGER_TOPIC_ID;
  if (!accountId || !topicId) {
    return NextResponse.json({ error: "books_not_configured" }, { status: 503 });
  }
  try {
    const books = await buildBooks({
      accountId,
      topicId,
      network: process.env.X402_NETWORK ?? "hedera:testnet",
      builderAccounts: (process.env.BUILDER_ACCOUNT_IDS ?? "").split(",").map(s => s.trim()).filter(Boolean),
      fromTimestamp: process.env.BOOKS_START_TIMESTAMP || undefined,
    });
    return NextResponse.json(books);
  } catch (error) {
    return NextResponse.json(
      { error: "mirror_unavailable", message: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
