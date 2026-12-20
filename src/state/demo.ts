import { freezeCourseColors, freezeOrder } from "~/core/color";
import { useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

// `?demo=1` in `pnpm dev:mock` loads the fixtures' demo plans (a returning
// student's plans, blocks and colors) for e2e and screenshots. Real first
// visits stay empty (SPEC §3.2). Production builds (mode "production") drop
// this code and the fixtures import entirely.

export const DEMO_PARAM = "demo";

/** Whether this page asked for the demo, and the build allows it. */
export function demoRequested(search: string): boolean {
  if (import.meta.env.MODE !== "mock") return false;
  return new URLSearchParams(search).has(DEMO_PARAM);
}

/**
 * Replaces the workspace with the demo state, and marks it loaded. Call
 * after `hydrate(db, { hold: true })` and `startPersisting`, so the demo is
 * saved and nothing takes the empty workspace before it for a first visit.
 * `cancelled`: the page that asked has gone, so it writes nothing.
 */
export async function loadDemoState(cancelled: () => boolean): Promise<void> {
  if (import.meta.env.MODE !== "mock") return;
  const { demoBlocks, demoCourseColors, demoPlan, demoPlans } = await import(
    "~/fixtures"
  );
  if (cancelled()) return;
  useWorkspace.setState({
    plans: [...demoPlans],
    blocks: [...demoBlocks],
    // A returning student's: every course keeps the color it had, as a
    // saved workspace's do on its first load since review r10.
    colors: freezeCourseColors(
      freezeOrder(demoPlans, new Set([demoPlan.id]), new Set()),
      Object.fromEntries(demoCourseColors.map((c) => [c.courseCode, c.color])),
    ),
    activePlanByTerm: { [demoPlan.termId]: demoPlan.id },
    past: [],
    future: [],
    hydrated: true,
  });
  useUi.setState({ lastTermId: null, lastTab: "courses", lastDrill: null });
}
