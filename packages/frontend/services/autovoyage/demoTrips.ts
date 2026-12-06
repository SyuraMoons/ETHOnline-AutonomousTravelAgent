// The "Getting started" chat templates, as data rather than prose, so demoTrips.test.ts can
// prove every one of them lands on the supplier's real cached inventory
// (data/cache/{flights,hotels,activities}.json) — a template that misses it produces generated,
// unbookable fares, and a tester clicking it gets "can't be booked automatically" instead of a
// working trip.
//
// Covered today (seed 20260910): flights 2026-11-08 → 2026-11-21 on the SIN/CGK/DPS/SYD/BKK/
// KUL/HKG/NRT/HND routes listed in flights.json; hotels + activities in BKK, CGK, DPS, HKG, KUL,
// NRT, SIN, SYD. If the generator reruns with a new window, the test fails — update the dates here.
//
// City names are what the brief says. Use ones toAirportCode() resolves unambiguously
// ("Bali", not "Denpasar (Bali)"; "Tokyo" is NRT, which is the Tokyo airport that is cached
// from Singapore).

export type DemoTrip = {
  label: string;
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD, local to the origin
  returnDate?: string;
  paxCount: number;
  /** Ask for a hotel in the destination for the whole stay (round trips only). */
  stay?: boolean;
  /** Ask for one activity of this category in the destination. */
  activity?: "nature" | "food" | "culture" | "shopping" | "art" | "nightlife" | "wellness";
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-11-10" → "November 10 2026" — the wording the brief parser reliably reads. */
function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d} ${y}`;
}

/** The text a chip drops into the composer. */
export function demoBrief(trip: DemoTrip): string {
  const pax = `${trip.paxCount} traveller${trip.paxCount === 1 ? "" : "s"}`;
  if (!trip.returnDate) {
    return `Find me a one-way flight from ${trip.origin} to ${trip.destination} on ${longDate(trip.departDate)} for ${pax}.`;
  }
  const extras = [
    trip.stay ? `a hotel in ${trip.destination} for those dates` : null,
    trip.activity ? `a ${trip.activity} activity` : null,
  ].filter(Boolean);
  return (
    `Plan a round trip from ${trip.origin} to ${trip.destination}, departing ${longDate(trip.departDate)} ` +
    `and returning ${longDate(trip.returnDate)}, for ${pax}` +
    (extras.length ? `, with ${extras.join(" and ")}.` : ".")
  );
}

// Shown everywhere (hero + /plan rail in production).
export const DEMO_TRIPS: DemoTrip[] = [
  {
    label: "Jakarta ⇄ Bali + hotel + culture · Nov 10–14 · 2 pax",
    origin: "Jakarta",
    destination: "Bali",
    departDate: "2026-11-10",
    returnDate: "2026-11-14",
    paxCount: 2,
    stay: true,
    activity: "culture",
  },
  {
    label: "Singapore ⇄ Tokyo + hotel + food · Nov 12–16 · 2 pax",
    origin: "Singapore",
    destination: "Tokyo",
    departDate: "2026-11-12",
    returnDate: "2026-11-16",
    paxCount: 2,
    stay: true,
    activity: "food",
  },
  {
    label: "Bali ⇄ Sydney + hotel + nature · Nov 15–19 · 2 pax",
    origin: "Bali",
    destination: "Sydney",
    departDate: "2026-11-15",
    returnDate: "2026-11-19",
    paxCount: 2,
    stay: true,
    activity: "nature",
  },
  {
    label: "One-way Bangkok → Singapore · Nov 15 · 1 pax",
    origin: "Bangkok",
    destination: "Singapore",
    departDate: "2026-11-15",
    paxCount: 1,
  },
];

// Extra /plan-rail templates outside production: more full trips, a flights-only round trip,
// and an over-budget case for the refusal path.
export const DEV_DEMO_TRIPS: DemoTrip[] = [
  ...DEMO_TRIPS,
  {
    label: "Jakarta ⇄ Singapore, flights only · Nov 10–14 · 2 pax",
    origin: "Jakarta",
    destination: "Singapore",
    departDate: "2026-11-10",
    returnDate: "2026-11-14",
    paxCount: 2,
  },
  {
    label: "Singapore ⇄ Hong Kong + hotel + nightlife · Nov 17–20 · 2 pax",
    origin: "Singapore",
    destination: "Hong Kong",
    departDate: "2026-11-17",
    returnDate: "2026-11-20",
    paxCount: 2,
    stay: true,
    activity: "nightlife",
  },
  {
    // Largest pax count on a pricier cached route, meant to blow past the default mandate
    // ceilings (per_tx_ceiling_exceeded / total_ceiling_exceeded). Whether it actually
    // refuses depends on the local AGENT_MANDATE_* values and the budget you set.
    label: "Refusal test: Singapore ⇄ Tokyo · 12 pax (over budget)",
    origin: "Singapore",
    destination: "Tokyo",
    departDate: "2026-11-12",
    returnDate: "2026-11-16",
    paxCount: 12,
  },
];
