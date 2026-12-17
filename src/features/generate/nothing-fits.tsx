import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { MessageText, messageToText } from "~/components/message-text";
import { ListRow, SectionHeader } from "~/components/panel";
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
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { nothingFitsTitle, overlapSentence, wildcardNote } from "./labels";
import { MiniWeek, type MiniWeekMark } from "./mini-week";

// When nothing fits (SPEC §3.9; PRODUCT-MODEL "Empty results"): one
// sentence that says so ("No plan fits all five. CMSC351 and MATH240 always
// overlap."), then each one-click loosening as a row with what it would
// unlock, then the closest plans with what stops them marked. Information,
// not an alarm: no red, no banner (DESIGN §5).

/** Conflict lines per closest plan; the rest are counted (UX-REVIEW §4.8). */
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
  return (
    <div data-testid="nothing-fits">
      <p className="px-4 pt-3 text-sm">
        {nothingFitsTitle(requiredCount(request.items))}
        {overlap ? ` ${overlapSentence(overlap)}` : null}
      </p>
      {notes.map(({ id, note }) => (
        <p
          key={id}
          data-testid="wildcard-note"
          className="px-4 pt-2 text-muted text-xs"
        >
          {note}
        </p>
      ))}
      {relaxations.length > 0 ? (
        <>
          <SectionHeader title="Loosen one" />
          <ul aria-label="Suggested changes">
            {relaxations.map((r) => (
              <ListRow
                as="li"
                key={`${r.constraint}:${r.label}`}
                className="relative hover:bg-hover"
                trail={
                  <span className="text-muted">
                    {r.unlockCount.toLocaleString()}
                    {r.atLeast ? "+" : ""}
                    {r.unlockCount === 1 && !r.atLeast
                      ? " schedule"
                      : " schedules"}
                  </span>
                }
                action={
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 text-faint"
                  />
                }
              >
                <WithTooltip label="Change this and generate again">
                  {/* The button's area covers the row, so the whole row is
                      one press and one tab stop. Wraps rather than
                      truncates: the label is the choice. */}
                  <button
                    type="button"
                    onClick={() => onRelax(r)}
                    className={cn(
                      "text-pretty text-left text-sm outline-hidden after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/30",
                      RADIUS.rowAfter,
                    )}
                  >
                    {r.label}
                  </button>
                </WithTooltip>
              </ListRow>
            ))}
          </ul>
        </>
      ) : (
        <p className="px-4 pt-1 text-muted text-xs">
          Loosening one filter isn't enough. Remove a course, or turn off more
          than one filter.
        </p>
      )}
      {nearMisses.length > 0 ? (
        <>
          <SectionHeader title="Closest schedules" />
          <ul aria-label="Closest schedules">
            {nearMisses.map((miss) => (
              <NearMissRow
                key={miss.sections.join(",")}
                miss={miss}
                index={index}
                colors={colors}
              />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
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
  const marks = new Map<SectionKey, MiniWeekMark>();
  for (const c of miss.conflicts)
    for (const key of c.sectionKeys) marks.set(key, "conflict");
  const shown = miss.conflicts.slice(0, CONFLICTS_SHOWN);
  const more = miss.conflicts.length - shown.length;
  const all = miss.conflicts.map((c) => messageToText(c.message)).join("\n");
  return (
    <ListRow
      as="li"
      title={`${miss.sections.map((k) => k.replace("-", " ")).join(", ")}\n${all}`}
      lead={
        <div className="h-14 w-[76px]">
          <MiniWeek
            sections={miss.sections}
            index={index}
            colors={colors}
            marks={marks}
          />
        </div>
      }
    >
      <ul className="text-xs">
        {shown.map((c, i) => (
          <li
            key={`${c.kind}:${c.sectionKeys.join(",")}:${c.day ?? ""}`}
            className="flex min-w-0 items-baseline gap-1.5"
          >
            <span
              className={cn(
                "inline-block size-1.5 shrink-0 self-center bg-warn",
                RADIUS.dot,
              )}
            />
            <span className="min-w-0 truncate">
              <MessageText message={c.message} />
            </span>
            {more > 0 && i === shown.length - 1 ? (
              <span className="tnum shrink-0 text-faint">+{more} more</span>
            ) : null}
          </li>
        ))}
      </ul>
    </ListRow>
  );
}
