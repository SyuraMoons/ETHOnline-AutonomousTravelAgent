import { DEV_DEMO_TRIPS, demoBrief } from "./demoTrips";
import { toAirportCode } from "./flightOptions";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

/**
 * Every chat template must land on the supplier's real cached inventory. A template that
 * misses it still "works" — the supplier generates plausible fares — but those can never be
 * booked, which is exactly what a tester clicking a template should not run into.
 */

const CACHE = path.resolve(__dirname, "../../../../data/cache");
const read = <T>(file: string): T => JSON.parse(readFileSync(path.join(CACHE, file), "utf-8")) as T;

type FlightRow = { origin: string; destination: string; departUtc: string };
const flights = read<FlightRow[]>("flights.json");
const flightsMeta = read<{ startDate: string; description: string }>("flights.meta.json");
const hotels = read<{ city: string; maxGuests: number }[]>("hotels.json");
const activities = read<{ city: string; category: string }[]>("activities.json");

// The generator buckets departures by origin-local date over a 14-day window from startDate.
const windowDays = Number(flightsMeta.description.match(/x (\d+) days/)?.[1] ?? 14);
const windowStart = new Date(`${flightsMeta.startDate}T00:00:00Z`).getTime();
const windowEnd = windowStart + (windowDays - 1) * 86_400_000;
const inWindow = (date: string) => {
  const t = new Date(`${date}T00:00:00Z`).getTime();
  return t >= windowStart && t <= windowEnd;
};
const hasRoute = (o: string, d: string) => flights.some(f => f.origin === o && f.destination === d);

describe("toAirportCode", () => {
  it("resolves the ways the model writes places", () => {
    assert.equal(toAirportCode("Denpasar (Bali)"), "DPS");
    assert.equal(toAirportCode("Bali (Denpasar)"), "DPS");
    assert.equal(toAirportCode("Bali, Indonesia"), "DPS");
    assert.equal(toAirportCode("Tokyo Haneda (HND)"), "HND");
    assert.equal(toAirportCode("Tokyo (Haneda)"), "HND");
    assert.equal(toAirportCode("Tokyo (NRT)"), "NRT");
    assert.equal(toAirportCode("sin"), "SIN");
  });

  it("does not trust a guessed code it does not know", () => {
    assert.equal(toAirportCode("DEN"), "DEN"); // falls through to the fallback, not a known code
    assert.notEqual(toAirportCode("Denpasar"), "DEN");
  });
});

describe("chat templates", () => {
  for (const trip of DEV_DEMO_TRIPS) {
    it(`${trip.label} hits real inventory`, () => {
      const origin = toAirportCode(trip.origin);
      const destination = toAirportCode(trip.destination);

      assert.ok(hasRoute(origin, destination), `no cached flights ${origin}→${destination}`);
      assert.ok(inWindow(trip.departDate), `${trip.departDate} outside cached window`);
      if (trip.returnDate) {
        assert.ok(hasRoute(destination, origin), `no cached flights ${destination}→${origin}`);
        assert.ok(inWindow(trip.returnDate), `${trip.returnDate} outside cached window`);
      }
      if (trip.stay) {
        assert.ok(
          hotels.some(h => h.city === destination && h.maxGuests >= trip.paxCount),
          `no cached hotel in ${destination} for ${trip.paxCount}`,
        );
      }
      if (trip.activity) {
        assert.ok(
          activities.some(a => a.city === destination && a.category === trip.activity),
          `no cached ${trip.activity} activity in ${destination}`,
        );
      }
    });
  }

  it("briefs name the cities exactly as the template does", () => {
    for (const trip of DEV_DEMO_TRIPS) {
      const brief = demoBrief(trip);
      assert.ok(brief.includes(trip.origin) && brief.includes(trip.destination), brief);
    }
  });
});
