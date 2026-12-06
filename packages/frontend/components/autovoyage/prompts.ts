// Shared "getting started" prompts — used by both the hero's template chips
// (marketing/PromptTemplates.tsx) and the /plan rail's chips (plan/SuggestionChips.tsx),
// plus the navigation helper both surfaces use to hand a brief to /plan's agent rail.
import type { useRouter } from "next/navigation";
import { BedIcon, CoinIcon, FaceScanIcon, PlaneIcon } from "./ui/icons";
import { DEMO_TRIPS, DEV_DEMO_TRIPS, type DemoTrip, demoBrief } from "~~/services/autovoyage/demoTrips";

type Router = ReturnType<typeof useRouter>;

// Every template is pinned to the supplier's real cached inventory — see
// services/autovoyage/demoTrips.ts, whose test fails if one drifts off it. Icons are
// assigned here so that file stays free of React.
const iconFor = (trip: DemoTrip) =>
  !trip.returnDate ? CoinIcon : trip.stay ? BedIcon : trip.paxCount > 8 ? FaceScanIcon : PlaneIcon;

const toChip = (trip: DemoTrip) => ({ icon: iconFor(trip), label: trip.label, brief: demoBrief(trip) });

export const SUGGESTIONS = DEMO_TRIPS.map(toChip);

// Dev-only: SUGGESTIONS plus extra full trips and a refusal case. Rendered only in the /plan
// rail (SuggestionChips.tsx), never on the marketing hero — see that file's NODE_ENV gate.
export const DEV_TEST_SUGGESTIONS = DEV_DEMO_TRIPS.map(toChip);

/** Navigate to /plan (whose agent rail shows the conversation) with `brief` attached,
 * routing through /login first (with a `next` back to that same /plan?brief= URL) when the
 * wallet isn't connected yet. Shared by the hero prompt card and its template chips so the
 * two paths can't drift. */
export function startBrief(router: Router, brief: string, isConnected: boolean) {
  const trimmed = brief.trim();
  if (!trimmed) return;
  const planUrl = `/plan?brief=${encodeURIComponent(trimmed)}`;
  if (!isConnected) {
    router.push(`/login?next=${encodeURIComponent(planUrl)}`);
    return;
  }
  router.push(planUrl);
}
