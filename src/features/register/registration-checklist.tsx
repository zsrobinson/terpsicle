import { cn } from "cn";
import { Copy } from "lucide-react";
import { Fragment } from "react";
import { MessageText } from "~/components/message-text";
import type { SectionRef } from "~/core/catalog";
import type { FitContext } from "~/core/fit";
import type { LocalId, Section, SectionKey, TermId } from "~/core/schema";
import {
  backupSection,
  canWatchSeats,
  registrationOrder,
  type SeatsMap,
  seatCounts,
} from "~/core/seats";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { SeatBell } from "~/features/course-details/seat-bell";
import { SeatWords } from "~/features/course-details/seat-words";
import { problemWords } from "~/features/courses/problem-words";
import { instructorsLabel } from "~/features/courses/section-words";
import { TONE_TEXT } from "~/lib/emphasis";
import { usePlanProblems } from "~/state/hooks";
import { Button } from "~/ui/button";
import { Checkbox } from "~/ui/checkbox";
import { ListRow, ROW_REVEAL, RowList } from "~/ui/list-row";
import { PhraseLine } from "~/ui/phrase-line";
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
  return (
    <RowList as="ol" divided aria-label="Registration checklist">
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
    </RowList>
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
    return words ? [words] : [];
  });
  return (
    <ListRow
      as="li"
      align="start"
      data-testid={`checklist-${ref.key}`}
      data-registered={done ? "" : undefined}
      lead={
        <span className="flex h-5 items-center gap-3">
          <span className="tnum w-3 text-right text-muted text-xs">
            {index + 1}
          </span>
          {readOnly ? null : (
            // Keep the expanded label behind the native check and its haptic overlay.
            <Checkbox
              tooltip={done ? "Mark as not registered" : "Mark as registered"}
              aria-label={`Registered for ${name}`}
              checked={done}
              onChange={(e) => setRegistered(planId, ref.key, e.target.checked)}
              haptic
              className={cn(
                "-m-1.5 size-7 transition-colors hover:bg-hover max-md:mr-0.5 max-md:isolate max-md:hit max-md:after:-z-10",
                RADIUS.control,
              )}
            />
          )}
        </span>
      }
      trail={
        <span className="-my-1 -mr-1.5 flex min-w-7 items-center justify-end gap-1 max-md:gap-2">
          <span className={cn("flex", ROW_REVEAL)}>
            <CopyButton name={name} />
          </span>
          {bell ? (
            <span
              className={cn(
                "flex max-md:min-w-11 max-md:justify-center max-md:[&>button]:hit",
                !watching && ROW_REVEAL,
              )}
            >
              <SeatBell
                termId={termId}
                sectionKey={ref.key}
                compact
                full={counts?.open === 0}
              />
            </span>
          ) : null}
        </span>
      }
      secondary={
        <span className="block text-pretty">
          {/* One line in either state, so a check moves nothing. */}
          <span className="block">
            {done ? (
              "Registered"
            ) : (
              <SeatWords seats={seats} sectionKey={ref.key} />
            )}
          </span>
          {/* Testudo refuses a class that overlaps one you have: said here,
              where the order is, and kept, quieter, once it's registered. */}
          {overlaps.length > 0 ? (
            <span
              data-testid={`overlap-${ref.key}`}
              className={cn("block", !done && TONE_TEXT.warn)}
            >
              {overlaps.map((words, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: phrases are positional
                <Fragment key={i}>
                  {i > 0 ? " · " : null}
                  <MessageText message={words} />
                </Fragment>
              ))}
            </span>
          ) : null}
          {ref.course.sections.length === 1 ? (
            // "No backup fits" would read as a scheduling problem.
            "The only section"
          ) : backup ? (
            // The separator leads what follows it, out of sight where that
            // starts a line of its own: no line ends on one.
            <span className="block overflow-hidden">
              <PhraseLine
                phrases={[
                  <Fragment key="backup">
                    Backup <span className="ident">{backup.code}</span>
                  </Fragment>,
                  <Names key="names" of={backup} />,
                ]}
              />
            </span>
          ) : fit ? (
            "No backup fits"
          ) : (
            // Its line, while the schedule's fit is worked out.
            <span className="invisible">Backup</span>
          )}
        </span>
      }
    >
      <span
        className={cn(
          "-ml-1 flex items-baseline font-medium text-sm max-md:flex-wrap max-md:gap-y-6",
          done && "text-muted",
        )}
      >
        <CopyCode code={ref.course.code} what="course" />
        <CopyCode code={ref.section.code} what="section" />
      </span>
    </ListRow>
  );
}

/** A section's instructors, breaking between two of them and never inside one. */
function Names({ of }: { of: Section }) {
  const names = instructorsLabel(of).split(", ");
  return (
    // Less the separator's room before it (`PhraseLine`).
    <span className="inline-block max-w-[calc(100%-(--spacing(3)))] whitespace-normal align-top">
      {names.map((name, i) => (
        <Fragment key={name}>
          {i > 0 ? " " : null}
          <span className="whitespace-nowrap">
            {name}
            {i < names.length - 1 ? "," : null}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** Copies both codes, as "Copy all" does for every row. */
function CopyButton({ name }: { name: string }) {
  return (
    <WithTooltip label={`Copy ${name}`}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy ${name}`}
        onClick={() => void copyCode(name)}
        className="text-muted"
      >
        <Copy />
      </Button>
    </WithTooltip>
  );
}

/**
 * A code Testudo's Drop/Add asks for, in a field of its own there; a click
 * copies just it.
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
          "ident focus-ring px-1 transition-colors hover:bg-hover focus-visible:bg-hover max-md:min-w-11 max-md:hit",
          RADIUS.control,
        )}
      >
        {code}
      </button>
    </WithTooltip>
  );
}
