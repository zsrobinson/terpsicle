import { useCallback, useMemo } from "react";
import { sameEntries } from "~/core/generate/draft";
import type { GenerateDraft, Plan, TermId } from "~/core/schema";
import {
  draftFor,
  EMPTY_DRAFT,
  type FourYearSemester,
  useGenerateDrafts,
} from "~/state/generate-drafts";

export type DraftUpdate = (
  change: (draft: GenerateDraft) => GenerateDraft,
) => void;

/**
 * The term's Generate form, and a way to change it (kept per term). Until
 * the first change it shows the open plan's courses and the four-year plan's
 * semester (`draftFor`). Its third value says the courses listed are still
 * those, so the note that names them stays while only a filter, Prefer or a
 * Required changes: nothing under it moves (docs/RULES.md §1).
 */
export function useDraft(
  termId: TermId | null,
  plan: Plan | null,
  semester: FourYearSemester | null = null,
): [GenerateDraft, DraftUpdate, boolean] {
  // The saved draft alone: the prefill is a new object, so it's made here.
  const saved = useGenerateDrafts((s) =>
    termId ? s.drafts[termId] : undefined,
  );
  const prefill = useMemo(
    () => (termId ? draftFor({}, termId, plan, semester) : EMPTY_DRAFT),
    [termId, plan, semester],
  );
  const draft = saved ?? prefill;
  const update = useCallback<DraftUpdate>(
    (change) => {
      if (!termId) return;
      const { drafts, setDraft } = useGenerateDrafts.getState();
      setDraft(termId, change(draftFor(drafts, termId, plan, semester)));
    },
    [termId, plan, semester],
  );
  const prefilled =
    prefill.items.length > 0 && sameEntries(draft.items, prefill.items);
  return [draft, update, prefilled];
}
