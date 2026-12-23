import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { MessageText, messageToText } from "~/components/message-text";
import { SectionHeader } from "~/components/panel";
import type { CatalogIndex } from "~/core/catalog";
import { alwaysOverlapping, requiredCount } from "~/core/generate/nothing-fits";
import type {
  CourseCode,
  CourseColor,
  GenerateRequest,
  GenerateResult,
  NearMiss,
  Relaxation,
  SectionKey,
} from "~/core/schema";
import { EmptyState } from "~/ui/empty-state";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import {
  NOT_FOUND_TITLE,
  nothingFitsTitle,
  overlapSentence,
  wildcardNote,
} from "./labels";
import { MiniWeek } from "./mini-week";

// When nothing fits (SPEC §3.9; PRODUCT-MODEL "Empty results"): the one
// headline and why, then each one-click loosening as a row with what it
// would unlock, then the closest schedules with what stops them marked.
// Information, not an alarm: no red, no banner (DESIGN §5).

/** Conflict lines per closest plan; the rest are counted. */
const CONFLICTS_SHOWN = 2;

export function NothingFits({
  request,
  result,
  index,
  colors,
  termName,
  onRelax,
}: {
  request: GenerateRequest;
  result: GenerateResult;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
  termName: string;
  onRelax: (relaxation: Relaxation) => void;
}) {
  const { relaxations, nearMisses } = result;
  const overlap = useMemo(
    () => alwaysOverlapping(request.items, index),
    [request.items, index],
  );
  // A wildcard with nothing to pick from is usually the whole story.
  const notes = result.wildcards.flatMap((report) => {
    const note = wildcardNote(report, termName);
    return note ? [{ id: report.wildcard, note }] : [];
  });
  // One way out is the empty state's own button; several are a list.
  const only = relaxations.length === 1 ? relaxations[0] : undefined;
  return (
    <div data-testid="nothing-fits" className="flex flex-1 flex-col">
      <EmptyState
        headingLevel={3}
        // Over the closest schedules when there are any; else the whole panel's.
        className={cn("w-full px-4 py-8", nearMisses.length > 0 && "my-0")}
        title={
          result.truncated
            ? NOT_FOUND_TITLE
            : nothingFitsTitle(requiredCount(request.items)).replace(/\.$/, "")
        }
        line={
          <>
            {overlap ? `${overlapSentence(overlap)} ` : null}
            {notes.map(({ id, note }) => (
              <span key={id} data-testid="wildcard-note">
                {note}{" "}
              </span>
            ))}
            {relaxations.length === 0
              ? result.truncated
                ? "There were too many combinations to check them all. Remove a course or add filters to narrow them down."
                : "Loosening one filter isn't enough. Remove a course, or turn off more than one filter."
              : only
                ? `One change finds ${unlocks(only)}.`
                : "Any one of these would do it."}
          </>
        }
        secondary={
          only ? { label: only.label, onClick: () => onRelax(only) } : undefined
        }
      >
        {relaxations.length > 1 ? (
          <RowList
            as="ul"
            aria-label="Suggested changes"
            // The rows' words on the panel's own edge, whatever centers them.
            className="-mx-4 self-stretch text-left"
          >
            {relaxations.map((r) => (
              <ListRow
                as="li"
                key={`${r.constraint}:${r.label}`}
                trail={
                  <span className="flex items-center gap-1 text-muted">
                    {unlocks(r)}
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </span>
                }
              >
                {/* The button covers the row: one press, one tab stop. It
                    wraps rather than truncates: the label is the choice. */}
                <button
                  type="button"
                  onClick={() => onRelax(r)}
                  className={cn(
                    "text-pretty text-left font-medium text-sm",
                    ROW_COVER,
                  )}
                >
                  {r.label}
                </button>
              </ListRow>
            ))}
          </RowList>
        ) : null}
      </EmptyState>
      {nearMisses.length > 0 ? (
        <>
          <SectionHeader title="Closest schedules" />
          <RowList as="ul" divided aria-label="Closest schedules">
            {nearMisses.map((miss) => (
              <NearMissRow
                key={miss.sections.join(",")}
                miss={miss}
                index={index}
                colors={colors}
              />
            ))}
          </RowList>
        </>
      ) : null}
    </div>
  );
}

/** "620 schedules", "1,000+ schedules": what a loosening finds. */
function unlocks({ unlockCount: n, atLeast }: Relaxation): string {
  return `${n.toLocaleString("en-US")}${atLeast ? "+" : ""} ${n === 1 && !atLeast ? "schedule" : "schedules"}`;
}

function NearMissRow({
  miss,
  index,
  colors,
}: {
  miss: NearMiss;
  index: CatalogIndex;
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>>;
}) {
  const marks = new Set<SectionKey>(
    miss.conflicts.flatMap((c) => c.sectionKeys),
  );
  const shown = miss.conflicts.slice(0, CONFLICTS_SHOWN);
  const more = miss.conflicts.length - shown.length;
  const all = miss.conflicts.map((c) => messageToText(c.message)).join("\n");
  return (
    <ListRow
      as="li"
      title={`${miss.sections.map((k) => k.replace("-", " ")).join(", ")}\n${all}`}
      align="start"
      lead={
        <div className="h-13 w-[60px]">
          <MiniWeek
            sections={miss.sections}
            index={index}
            colors={colors}
            marks={marks}
          />
        </div>
      }
    >
      <ul className="flex flex-col gap-1 text-sm">
        {shown.map((c, i) => (
          <li
            // The words tell apart two must-haves one section breaks.
            key={messageToText(c.message)}
            className="min-w-0"
          >
            <MessageText message={c.message} />
            {more > 0 && i === shown.length - 1 ? (
              <span className="tnum text-muted text-xs"> +{more} more</span>
            ) : null}
          </li>
        ))}
      </ul>
    </ListRow>
  );
}
