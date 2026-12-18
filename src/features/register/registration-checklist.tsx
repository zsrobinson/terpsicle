import { cn } from "cn";
import { Check, Copy } from "lucide-react";
import { MetaSep } from "~/components/panel";
import type { SectionRef } from "~/core/catalog";
import type { FitContext } from "~/core/fit";
import type { LocalId, SectionKey, TermId } from "~/core/schema";
import {
  backupSection,
  canWatchSeats,
  registrationOrder,
  type SeatsMap,
  seatCounts,
} from "~/core/seats";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { SeatBell } from "~/features/course-details/seat-bell";
import { ProblemLine } from "~/features/courses/problem-line";
import { problemWords } from "~/features/courses/problem-words";
import { SeatMeter } from "~/features/courses/seat-meter";
import { instructorsLabel } from "~/features/courses/section-words";
import { usePlanProblems } from "~/state/hooks";
import { Checkbox } from "~/ui/checkbox";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { copyCode, setRegistered } from "./actions";

// SPEC §3.10: what to register for. The plan's sections in the order to
// register, the one most likely to fill first, each with the two codes
// Testudo's Drop/Add asks for (a click copies one), its seats, a seat watch
// when it's low or full, and a backup section that also fits. "Registered"
// is part of the plan: it syncs, and a registered section is no longer a
// problem for being full.

export function RegistrationChecklist({
  planId,
  termId,
  sections,
  registered,
  seats,
  fit,
  readOnly,
}: {
  planId: LocalId;
  termId: TermId;
  sections: readonly SectionRef[];
  /** The plan's Registered marks. */
  registered: ReadonlySet<SectionKey>;
  seats: SeatsMap | null;
  fit: FitContext | null;
  readOnly: boolean;
}) {
  const ordered = registrationOrder(sections, seats);
  // A row isn't a target (review r10, the owner's call: a press on a
  // row's words checked it, the row shrank, and a second press at the
  // same spot checked the next one). Its controls are: the Registered
  // check, the two codes and the bell, each with its own hover, so the
  // row takes no fill of its own (docs/RULES.md §8).
  return (
    <ol aria-label="Registration checklist">
      {ordered.map((ref, i) => (
        <Row
          key={ref.key}
          index={i}
          section={ref}
          planId={planId}
          termId={termId}
          done={registered.has(ref.key)}
          seats={seats}
          fit={fit}
          readOnly={readOnly}
        />
      ))}
    </ol>
  );
}

function Row({
  index,
  section: ref,
  planId,
  termId,
  done,
  seats,
  fit,
  readOnly,
}: {
  index: number;
  section: SectionRef;
  planId: LocalId;
  termId: TermId;
  done: boolean;
  seats: SeatsMap | null;
  fit: FitContext | null;
  readOnly: boolean;
}) {
  const backup = fit
    ? backupSection(fit, ref.course, ref.section, seats)
    : null;
  const counts = seatCounts(seats, ref.key);
  const watching = useSeatWatch(termId, ref.key).kind === "watching";
  // A section you have doesn't need a seat; one you're watching keeps its
  // bell, so "Watching" stays where it was set.
  const bell = !readOnly && !done && (canWatchSeats(counts) || watching);
  const name = `${ref.course.code} ${ref.section.code}`;
  const problems = usePlanProblems();
  const overlaps = problems.flatMap((p) => {
    if (p.kind !== "overlap") return [];
    // With another course, not a block: Testudo doesn't know your blocks.
    if (p.subjects.some((s) => s.kind === "block")) return [];
    const mine = p.subjects.some(
      (s) =>
        (s.kind === "section" && s.sectionKey === ref.key) ||
        (s.kind === "course" && s.courseCode === ref.course.code),
    );
    if (!mine) return [];
    const words = problemWords(p, ref.course.code);
    // In the warning's color, as it always was here.
    return words ? [{ words, severity: "warning" as const }] : [];
  });
  return (
    <ListRow
      as="li"
      align="start"
      data-testid={`checklist-${ref.key}`}
      data-registered={done ? "" : undefined}
      lead={
        // Fixed width, so codes line up with or without the checkbox.
        <span className="flex w-9 items-center gap-2 pt-1">
          {readOnly ? null : (
            // The kit's check, so it draws itself like Todo's (§5, row 4),
            // in a 28px target that fills on hover, laid out at the box's
            // 16px so the codes keep their place.
            <Checkbox
              tooltip={done ? "Mark as not registered" : "Mark as registered"}
              aria-label={`Registered for ${name}`}
              checked={done}
              onChange={(e) => setRegistered(planId, ref.key, e.target.checked)}
              haptic
              className={cn(
                "-m-1.5 size-7 transition-colors hover:bg-hover",
                RADIUS.control,
              )}
            />
          )}
          <span className="tnum ml-auto text-faint text-xs">{index + 1}</span>
        </span>
      }
      trail={
        // The bell's slot is kept on every row, so the seats' words line
        // up whether a row has a bell or not ("2 left" stopped at the bell,
        // "12 of 36 open" ran to the edge).
        readOnly ? undefined : (
          <span className="flex w-6 items-center justify-center pt-0.5">
            {bell ? (
              <SeatBell
                termId={termId}
                sectionKey={ref.key}
                compact
                full={counts?.open === 0}
              />
            ) : null}
          </span>
        )
      }
    >
      <span
        className={cn(
          "-ml-1.5 flex items-baseline gap-1 font-semibold text-sm",
          done && "text-muted",
        )}
      >
        <CopyCode code={ref.course.code} what="course" />
        <CopyCode code={ref.section.code} what="section" />
      </span>
      {/* The seats, or "Registered", on a line of their own under the
          codes, in both states: beside the codes, the seats' longer words
          wrapped where "Registered" fit, so a check shrank the row by a
          line and moved every row under the pointer (review r10, RULES §1).
          The backup below gets the row's width. */}
      <div className="flex items-center">
        {done ? (
          <span className="flex items-center gap-1 text-muted text-xs">
            <Check size={13} aria-hidden="true" />
            Registered
          </span>
        ) : (
          <SeatMeter seats={seats} sectionKey={ref.key} meter={false} />
        )}
      </div>
      {/* Testudo refuses a class that overlaps one you have: said here,
          where the order is, on one line as Courses says a row's problems
          (`ProblemLine`: "+1 more" for the ones that don't fit), and on
          every row, so the rows are one height (review round 11: listed
          one a line, they were 68, 84 and 100px). Kept once it's
          registered, quieter, so the row keeps its height. */}
      <div data-testid={overlaps.length > 0 ? `overlap-${ref.key}` : undefined}>
        <ProblemLine
          phrases={overlaps}
          worst={overlaps.length > 0 ? "warning" : null}
          checking={false}
          empty="No overlaps"
          quiet={done}
        />
      </div>
      <div className="truncate text-muted text-xs">
        {ref.course.sections.length === 1 ? (
          // "No backup fits" would read as a scheduling problem.
          "The only section"
        ) : backup ? (
          // "Also fits" is in the intro above, so the row leads with
          // what differs; the instructor gives way when it's narrow.
          // Its tooltip shows the cut words.
          <WithTooltip
            label={`Backup: ${backup.code}, ${instructorsLabel(backup)}. It also fits your schedule.`}
          >
            <span>
              Backup: <span className="ident">{backup.code}</span>
              <MetaSep />
              {backup.instructors.length > 1
                ? `${backup.instructors[0]} +${backup.instructors.length - 1}`
                : instructorsLabel(backup)}
            </span>
          </WithTooltip>
        ) : fit ? (
          "No backup fits"
        ) : (
          " "
        )}
      </div>
    </ListRow>
  );
}

/**
 * A code Testudo's Drop/Add asks for; a click copies it. It looks like a
 * button at rest, on every device (review round 12: a mark shown only on
 * hover left a stray gap at rest and nothing at all on a phone): a quiet
 * fill and a muted copy mark always, which hover and focus strengthen in
 * the same box, so nothing beside it moves (docs/RULES.md §1, §8).
 */
function CopyCode({
  code,
  what,
}: {
  code: string;
  what: "course" | "section";
}) {
  return (
    <WithTooltip label={`Copy ${code}, the ${what} for Testudo`}>
      <button
        type="button"
        aria-label={`Copy ${code}`}
        data-copy-code=""
        onClick={() => void copyCode(code)}
        className={cn(
          "group/copy ident inline-flex items-center gap-1 bg-hover-weak px-1.5 outline-hidden transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30",
          RADIUS.control,
        )}
      >
        {code}
        <Copy
          size={12}
          aria-hidden="true"
          data-copy-mark=""
          className="shrink-0 text-muted transition-colors group-hover/copy:text-fg group-focus-visible/copy:text-fg"
        />
      </button>
    </WithTooltip>
  );
}
