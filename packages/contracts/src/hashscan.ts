// Kept free of Node imports (unlike helpers.ts, which uses node:crypto) so client
// components can import it directly via "@sh/contracts/src/hashscan".

/** HashScan deep link, network-aware (`hedera:mainnet` / `hedera:testnet` or a bare name). */
export function hashscanUrl(
  network: string,
  kind: "transaction" | "account" | "topic",
  id: string,
): string {
  const name = (network.split(":")[1] ?? network).toLowerCase() || "testnet";
  return `https://hashscan.io/${name}/${kind}/${id}`;
}
