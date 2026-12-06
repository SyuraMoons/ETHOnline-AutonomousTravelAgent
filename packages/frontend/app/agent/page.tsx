import { redirect } from "next/navigation";

// The original Phase 1 placeholder; the real agent workspace lives at /plan.
export default function AgentPage() {
  redirect("/plan");
}
