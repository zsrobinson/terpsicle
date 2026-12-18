import {
  missingFromPlan,
  missingLine,
  placeholderLine,
} from "~/core/four-year/handoff";
import type { Plan } from "~/core/schema";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import { useActiveTerm } from "~/state/hooks";
import { WithTooltip } from "~/ui/tooltip";
import { addFromFourYear } from "./handoff";

// The Courses tab's quiet line about the four-year plan (docs/V3.md §1.2,
// §2.12): what the term's column has that this plan doesn't, with one "Add
// them", and its placeholders, which can't be bookmarked. Nothing when the
// two agree: the way to Plan is in the header's menu.

export function FourYearLine({ plan }: { plan: Plan }) {
  const { termId } = plan;
  const column = useLiveQuery(termId, () =>
    readFourYearColumn(fourYearLinkDb(), termId),
  );
  // A term Testudo has dropped is history: there's nothing to add.
  const archived = useActiveTerm().term?.status === "archived";
  if (!column || archived) return null;
  const missing = missingFromPlan(column.courses, plan);
  const { placeholders } = column;
  if (missing.length === 0 && placeholders.length === 0) return null;
  return (
    <div
      data-testid="four-year-line"
      className="space-y-1 px-4 pt-3 text-muted text-xs"
    >
      {missing.length > 0 ? (
        <p>
          {missingLine(missing)}{" "}
          <WithTooltip
            label={`Bookmark ${missing.length === 1 ? "it" : "them"} in ${plan.name}. You can undo this`}
          >
            <button
              type="button"
              onClick={() => addFromFourYear(plan.id, missing)}
              className="font-medium text-fg underline underline-offset-2 hover:no-underline"
            >
              {missing.length === 1 ? "Add it" : "Add them"}
            </button>
          </WithTooltip>
        </p>
      ) : null}
      {placeholders.length > 0 ? <p>{placeholderLine(placeholders)}</p> : null}
    </div>
  );
}
