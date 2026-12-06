// Formatting/normalisation helpers shared by the real x402 supplier flow
// (see services/autovoyage/supplierClient.ts, buildOptions.ts) and the plan
// result components. The fake flight generator that used to live here has
// been replaced by real paid calls to packages/supplier.
import type { SearchResult } from "@sh/contracts";

export type OptionsTrip = {
  origin: string;
  destination: string;
  departDate: string; // ISO date, e.g. "2026-10-06"
  returnDate?: string;
  paxCount: number;
  cabin?: string;
};

// The model returns free text ("Jakarta", "Tokyo", sometimes already "CGK").
// SearchResult.origin/destination feed the itinerary hash, so they need to be
// stable — normalise to an IATA code rather than passing prose through. Must
// stay in sync with packages/supplier's own inventory codes.
const AIRPORT_CODES: Record<string, string> = {
  jakarta: "CGK",
  yogyakarta: "YIA",
  bali: "DPS",
  denpasar: "DPS",
  surabaya: "SUB",
  singapore: "SIN",
  tokyo: "NRT",
  narita: "NRT",
  "tokyo narita": "NRT",
  haneda: "HND",
  "tokyo haneda": "HND",
  osaka: "KIX",
  seoul: "ICN",
  bangkok: "BKK",
  "kuala lumpur": "KUL",
  "hong kong": "HKG",
  taipei: "TPE",
  manila: "MNL",
  hanoi: "HAN",
  "ho chi minh city": "SGN",
  sydney: "SYD",
  melbourne: "MEL",
  dubai: "DXB",
  london: "LHR",
  paris: "CDG",
  "new york": "JFK",
  "san francisco": "SFO",
  amsterdam: "AMS",
};

// Only these codes are trusted verbatim — anything else that merely looks like a 3-letter
// code (e.g. a model guessing "DEN" for Denpasar instead of "DPS") falls through to the
// dictionary/fallback below instead of silently being treated as valid.
const KNOWN_CODES = new Set(Object.values(AIRPORT_CODES));

function lookupPlace(candidate: string): string | undefined {
  const c = candidate.trim();
  if (/^[A-Za-z]{3}$/.test(c) && KNOWN_CODES.has(c.toUpperCase())) return c.toUpperCase();
  return AIRPORT_CODES[c.toLowerCase().replace(/\s+/g, " ")];
}

export function toAirportCode(place: string): string {
  const trimmed = place.trim();

  // The model writes places many ways: "Bali", "DPS", "Tokyo (NRT)", "Denpasar (Bali)",
  // "Bali, Indonesia". Try the whole string, then each parenthesised part, then the text
  // outside the parentheses, then each comma/slash piece. Without this, "Denpasar (Bali)"
  // fell through to the first-three-letters fallback as "DEN" (Denver), missed the cached
  // CGK–DPS inventory, and the trip came back unbookable.
  const inParens = [...trimmed.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);
  const outside = trimmed.replace(/\([^)]*\)/g, " ");
  const candidates = [trimmed, ...inParens, outside, ...[outside, ...inParens].flatMap(s => s.split(/[,/]/))];
  for (const candidate of candidates) {
    const code = lookupPlace(candidate);
    if (code) return code;
  }

  // Fall back to the first three letters of the first word, so an unknown city
  // still renders something route-shaped instead of an empty column.
  const word = trimmed.split(/[\s,]+/)[0] ?? trimmed;
  return word.slice(0, 3).toUpperCase().padEnd(3, "X");
}

function legDurationMinutes(leg: SearchResult): number {
  return Math.round((new Date(leg.arriveUtc).getTime() - new Date(leg.departUtc).getTime()) / 60_000);
}

/** Minutes in the air for one leg, as rendered on a result row ("2h 25m"). */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "10:30" from an ISO instant, read in UTC so it matches the generated schedule. */
export function formatLegTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export function legDuration(leg: SearchResult): string {
  return formatDuration(legDurationMinutes(leg));
}
