import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  chipsFromParams,
  type GenerateChips,
  sameChips,
} from "~/core/generate/url";
import { TAB_PATHS } from "~/core/routing/schedule-location";
import type { Plan, TermId } from "~/core/schema";
import {
  GenerateTabSearchSchema,
  ScheduleSearchSchema,
} from "~/core/schema/schedule-url";
import { currentView, goTo } from "~/features/schedule/schedule-nav";
import { routeAt } from "~/features/schedule/schedule-view";
import {
  draftFor,
  type FourYearSemester,
  useGenerateDrafts,
} from "~/state/generate-drafts";
import { readActiveTermId } from "~/state/hooks";

// Generate's filters and preference in its URL
// (`/schedule/generate?prefer=later-starts&off=F`),
// as Search keeps its chips in its own: a chip pushes an entry, so Back
// undoes it, and a reload or a copied link keeps them (src/features/schedule/README.md,
// "URL state"). The draft store is where they live; the URL mirrors it
// while Generate is on screen.

/** A filter or the preference changed: a place Back returns from. */
export function pickChips(
  termId: TermId,
  plan: Plan | null,
  chips: GenerateChips,
  semester: FourYearSemester | null = null,
): void {
  const { drafts, setDraft } = useGenerateDrafts.getState();
  const draft = draftFor(drafts, termId, plan, semester);
  if (sameChips(draft, chips)) return;
  setDraft(termId, { ...draft, ...chips });
  const here = currentView();
  if (here.tab !== "generate" || here.drill || termId !== readActiveTermId())
    return;
  goTo({ tab: "generate", drill: null });
}

const CHIP_KEYS = Object.keys(GenerateTabSearchSchema.shape).filter(
  (k) => k !== "view",
);

/**
 * Puts the chips where the URL says: when Generate opens on a URL that
 * names some (a reload, a link), and on Back and Forward. A URL that names
 * none on arrival (an old bookmark) leaves the form's own; the app's own
 * moves already say the same thing as the store.
 *
 * Not until `ready`: this browser's plans and four-year plan have been read.
 * Setting a filter saves the form whole, so before then it saved one with no
 * courses in it, which the plan's never replaced.
 */
export function useGenerateFromUrl(
  termId: TermId | null,
  plan: Plan | null,
  semester: FourYearSemester | null,
  ready: boolean,
) {
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    const adopt = (arriving: boolean) => {
      const { pathname, search } = router.history.location;
      if (routeAt(router, pathname).path !== TAB_PATHS.generate) return;
      const raw = router.options.parseSearch(search) as Record<string, unknown>;
      const term = ScheduleSearchSchema.parse(raw).term ?? termId;
      if (!term) return;
      if (arriving && !CHIP_KEYS.some((k) => raw[k] !== undefined)) return;
      const chips = chipsFromParams(GenerateTabSearchSchema.parse(raw));
      const { drafts, setDraft } = useGenerateDrafts.getState();
      const draft = draftFor(drafts, term, plan, semester);
      if (!sameChips(draft, chips)) setDraft(term, { ...draft, ...chips });
    };
    adopt(true);
    return router.history.subscribe(
      ({ action }: { action: { type: string } }) => {
        if (action.type !== "PUSH" && action.type !== "REPLACE") adopt(false);
      },
    );
  }, [router, termId, plan, semester, ready]);
}
