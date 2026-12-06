// Signed tinybar formatting for /books. `formatTinybar` assumes a non-negative amount (bigint
// division truncates toward zero, so a negative fraction would print as "-0.-5"), and the books
// are signed from the agent's view: + earned, - spent.
import { formatTinybar } from "~~/utils/x402";

export function formatSignedHbar(tinybar: string, { plus = false } = {}): string {
  const n = BigInt(tinybar);
  const sign = n < 0n ? "−" : plus && n > 0n ? "+" : "";
  return `${sign}${formatTinybar(n < 0n ? -n : n)} ℏ`;
}

/** Mirror Node consensus timestamp ("1789314270.640883616") → "2026-09-13 14:24 UTC". */
export function formatConsensusTime(ts?: string): string {
  if (!ts) return "";
  const iso = new Date(Number(ts.split(".")[0]) * 1000).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}
