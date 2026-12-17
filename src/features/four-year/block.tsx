import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  BadgeCheck,
  GraduationCap,
  Hash,
  Info,
  MoreHorizontal,
  Palette,
  Search,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { DragEvent, ReactElement } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { messageToText } from "~/components/message-text";
import { wildcardDetail, wildcardLabel } from "~/core/catalog/wildcard";
import { isUnknownCourse } from "~/core/four-year/course-lookup";
import { columnCredits, entryCredits } from "~/core/four-year/credits";
import { entryDepartment } from "~/core/four-year/department-colors";
import { displayTitle } from "~/core/four-year/display-title";
import {
  betweenTerms,
  entriesInTerm,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import { courseSlug } from "~/core/reviews/slugs";
import { GEN_ED_LABELS, planetTerpCourseUrl, type TermId } from "~/core/schema";
import {
  type FourYearCourseEntry,
  type FourYearEntry,
  type FourYearProblem,
  type FourYearTerm,
  type FourYearTermStatus,
  WILDCARD_CREDITS,
} from "~/core/schema/four-year";
import { GRADES, type Grade, GradeSchema } from "~/core/schema/transcript";
import { useAccount } from "~/features/auth/account-store";
import { crossLinkClicked } from "~/lib/cross-link";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { ROW_GAP } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  entryName,
  moveEntry,
  removeEntry,
  setCredits,
  setGenEdChoice,
  setGrade,
} from "./actions";
import { creditKind } from "./credit-panel";
import {
  DepartmentColorItems,
  DepartmentDot,
  dotStyle,
  useEntryColor,
} from "./department-colors";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// A block: one course, placeholder or transfer credit in a semester (V3
// §2.13), as one line of a list: its department's dot, the code, the title
// cut to fit, the grade once taken and the credits. Its GenEds are on its
// course panel. Drag it to another semester, or use its menu ("Move to…"),
// which is also the keyboard's and touch's way. A problem shows as a small
// warning mark, never a red outline or a stripe down its edge (DESIGN §5;
// decisions.md, "No accent bars"); the Problems tab says what it is.

/** The drag's payload type: an entry id, only between Plan's own columns. */
export const ENTRY_DRAG_TYPE = "application/x-terpsicle-four-year-entry";

// The block being dragged: a drag's data can't be read until the drop, and
// the drop line has to leave the dragged row out of its count.
let dragging: string | null = null;

/** The id of the block being dragged, while a drag is on. */
export function draggingEntryId(): string | null {
  return dragging;
}

/** Focuses a block's ⋯ button once it's drawn (after a move), for a few frames. */
function focusBlockMenu(entryId: string, frames = 30): void {
  requestAnimationFrame(() => {
    const button = document.querySelector<HTMLElement>(
      `[data-entry-id="${CSS.escape(entryId)}"] [data-block-menu]`,
    );
    if (button) {
      if (document.activeElement !== button) button.focus();
      // The menu closing may hand focus back to where it opened: once more.
      if (frames > 25) focusBlockMenu(entryId, frames - 1);
    } else if (frames > 0) focusBlockMenu(entryId, frames - 1);
  });
}

/** The id of a block's problem description (`ProblemDescriptions`). */
export function problemDescriptionId(entryId: string): string {
  return `problem-of-${entryId}`;
}

/** "Note: CMSC351 needs CMSC250 first", "Problem: …, and 1 more in Problems". */
export function problemDescription(
  problems: readonly FourYearProblem[],
): string {
  const [first] = problems;
  if (!first) return "";
  const kind = problems.some((p) => p.severity !== "info") ? "Problem" : "Note";
  const more =
    problems.length > 1 ? `, and ${problems.length - 1} more in Problems` : "";
  return `${kind}: ${messageToText(first.title)}${more}`;
}

/**
 * Each block's problem, in words, for the block's `aria-describedby`:
 * hidden, and drawn once beside the semesters rather than in them, so a
 * semester's text is only its courses'.
 */
export function ProblemDescriptions() {
  const { problemsByEntry } = useModel();
  const readOnly = usePlanReadOnly();
  if (readOnly) return null;
  return (
    <div hidden>
      {[...problemsByEntry].map(([entryId, problems]) => (
        <p key={entryId} id={problemDescriptionId(entryId)}>
          {problemDescription(problems)}
        </p>
      ))}
    </div>
  );
}

/** Focuses a semester's "Add a course" once it's drawn. */
function focusAddButton(term: FourYearTerm, frames = 30): void {
  requestAnimationFrame(() => {
    const button = document.querySelector<HTMLElement>(
      `[data-term="${CSS.escape(term)}"] [data-add-course]`,
    );
    if (button) {
      if (document.activeElement !== button) button.focus();
      if (frames > 25) focusAddButton(term, frames - 1);
    } else if (frames > 0) focusAddButton(term, frames - 1);
  });
}

/** The terms a block can move to: every column, then the summers and winters between. */
function moveTargets(
  columns: readonly FourYearTerm[],
  entry: FourYearEntry,
): { columns: FourYearTerm[]; extra: TermId[] } {
  if (entry.kind === "credit") return { columns: [], extra: [] };
  return {
    columns: columns.filter((t) => t !== entry.term),
    extra: betweenTerms(columns),
  };
}

/**
 * A block's ⋯ button, and the same items on a right click or a long press
 * on its row (`BlockContextMenu`): one list, so the two never drift.
 */
function BlockMenu({ entry }: { entry: FourYearEntry }) {
  const name = entryName(entry);
  return (
    <ActionMenu
      title={name}
      tooltip={`Move, remove or change ${name}`}
      align="end"
      className="w-[220px]"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${name} options`}
          data-block-menu=""
          className="size-6 shrink-0"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <BlockMenuItems entry={entry} />
    </ActionMenu>
  );
}

const NO_GRADE = "none";

function BlockMenuItems({ entry }: { entry: FourYearEntry }) {
  const { doc, columns, lookup, genEds, summaries } = useModel();
  const nav = usePlanNav();
  // Our Reviews pages, or PlanetTerp's course page while they're off.
  const reviewsOn = useAccount(
    (s) => s.flags.reviewsPages && s.flags.reviews !== "off",
  );
  const course =
    entry.kind === "course" ? lookup.courses.get(entry.code) : null;
  const targets = moveTargets(columns, entry);
  const variable = course && course.credits.min !== course.credits.max;
  const creditChoices =
    entry.kind === "wildcard"
      ? range(WILDCARD_CREDITS.min, WILDCARD_CREDITS.max)
      : variable
        ? range(course.credits.min, course.credits.max)
        : [];
  const orGroups =
    entry.kind === "course" && course
      ? course.genEds
          .map((group, index) => ({ group, index }))
          .filter(({ group }) => group.length > 1)
      : [];
  const picks = genEds.picks.get(entry.id) ?? [];
  // Every CMSC row's color, from any one of them.
  const dept = entryDepartment(entry);
  // Moved to another semester, the block is drawn again there: focus goes
  // with it, so the keyboard doesn't start over at the top of the page
  // (the toast says where it went). On a phone it's in a semester that
  // isn't on screen, so focus stays with the menu's own choice.
  const moveTo = (term: FourYearTerm) => {
    moveEntry(doc, entry, term, "menu");
    focusBlockMenu(entry.id);
  };
  // Reordering within a semester, for the keyboard and touch (drag does it too).
  const siblings = entriesInTerm(doc, entry.term);
  const at = siblings.findIndex((e) => e.id === entry.id);
  const summaryOf = (t: FourYearTerm) => {
    const s = summaries.get(t);
    return s ? columnCredits(s) : "";
  };
  // A placed course's grade, as in its panel: a planned semester's is an
  // expected grade, counted in the projected GPA only.
  const grade: Grade | null =
    entry.kind === "course" ? (doc.grades[entry.id] ?? null) : null;
  return (
    <>
      {entry.kind === "credit" ? (
        <ActionMenuItem
          icon={<Info aria-hidden="true" />}
          onSelect={() =>
            nav.go({ credit: entry.id, course: undefined }, { drill: true })
          }
        >
          What it counts as
        </ActionMenuItem>
      ) : null}
      {entry.kind === "course" ? (
        <ActionMenuItem
          icon={<Info aria-hidden="true" />}
          onSelect={() =>
            nav.go({ course: entry.code, credit: undefined }, { drill: true })
          }
        >
          {!isUnknownCourse(lookup, entry.code)
            ? `About ${entry.code}`
            : entry.details
              ? "Edit course info"
              : "Add course info"}
        </ActionMenuItem>
      ) : null}
      {entry.kind === "course" && reviewsOn ? (
        <ActionMenuLinkItem
          tooltip={`${entry.code}'s grades and reviews`}
          render={
            <Link
              to="/reviews/$slug"
              params={{ slug: courseSlug(entry.code) }}
              onClick={() => crossLinkClicked("plan", "reviews")}
            />
          }
        >
          <IntegrationLabel product="reviews" />
        </ActionMenuLinkItem>
      ) : null}
      {entry.kind === "course" && !reviewsOn ? (
        <ActionMenuLinkItem
          tooltip={`${entry.code}'s reviews and grades on PlanetTerp, in a new tab`}
          render={<a href={planetTerpCourseUrl(entry.code)} {...OUTSIDE_TAB} />}
        >
          {/* A flex box, not an inline one: an inline box sits on the
              label's line and grows the row by its strut (review round 7:
              37px among 32px rows). */}
          <span className="flex items-center gap-0.5">
            <IntegrationLabel product="reviews">
              Reviews on PlanetTerp
            </IntegrationLabel>
            <OutsideArrow />
          </span>
        </ActionMenuLinkItem>
      ) : null}
      {entry.kind === "wildcard" ? (
        <ActionMenuItem
          icon={<Search aria-hidden="true" />}
          onSelect={() => {
            nav.go({
              tab: "search",
              wildcard: entry.id,
              gened: undefined,
              credits: undefined,
              level: undefined,
              semester: entry.term,
              ...CLOSE_DRILL,
              q: undefined,
            });
            focusSearch();
          }}
        >
          Pick a course
        </ActionMenuItem>
      ) : null}
      {at > 0 ? (
        <ActionMenuItem
          icon={<ArrowUp aria-hidden="true" />}
          onSelect={() => moveEntry(doc, entry, entry.term, "menu", at - 1)}
        >
          Move up
        </ActionMenuItem>
      ) : null}
      {at >= 0 && at < siblings.length - 1 ? (
        <ActionMenuItem
          icon={<ArrowDown aria-hidden="true" />}
          onSelect={() => moveEntry(doc, entry, entry.term, "menu", at + 1)}
        >
          Move down
        </ActionMenuItem>
      ) : null}
      {targets.columns.length > 0 ? (
        <ActionMenuSub
          label="Move to…"
          icon={<ArrowRightLeft aria-hidden="true" />}
          className="w-[200px]"
        >
          {targets.columns.map((term) => (
            <ActionMenuItem
              key={term}
              hint={summaryOf(term) || undefined}
              onSelect={() => moveTo(term)}
            >
              {fourYearTermLabel(term)}
            </ActionMenuItem>
          ))}
          {targets.extra.length > 0 ? (
            <>
              <ActionMenuSeparator />
              <ActionMenuGroup label="Summer and winter">
                {targets.extra.map((term) => (
                  <ActionMenuItem key={term} onSelect={() => moveTo(term)}>
                    {fourYearTermLabel(term)}
                  </ActionMenuItem>
                ))}
              </ActionMenuGroup>
            </>
          ) : null}
        </ActionMenuSub>
      ) : null}
      {creditChoices.length > 0 ? (
        <ActionMenuSub
          label="Credits"
          icon={<Hash aria-hidden="true" />}
          className="w-[160px]"
        >
          <ActionMenuRadioGroup
            value={String(entryCredits(entry, lookup))}
            onValueChange={(value) => setCredits(doc, entry, Number(value))}
          >
            {creditChoices.map((n) => (
              <ActionMenuRadioItem key={n} value={String(n)}>
                {n} {n === 1 ? "credit" : "credits"}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
        </ActionMenuSub>
      ) : null}
      {orGroups.map(({ group, index }) => {
        const chosen =
          entry.kind === "course" ? entry.genEdChoices[String(index)] : null;
        const counted = picks.find((p) => p.group === index)?.code ?? null;
        return (
          <ActionMenuSub
            key={index}
            label={`Counts as ${counted ?? "…"}`}
            icon={<BadgeCheck aria-hidden="true" />}
            className="w-[240px]"
          >
            <ActionMenuRadioGroup
              value={chosen ?? "auto"}
              onValueChange={(value) =>
                setGenEdChoice(
                  doc,
                  entry,
                  index,
                  value === "auto" ? null : value,
                )
              }
            >
              <ActionMenuRadioItem value="auto">
                Where it helps most
              </ActionMenuRadioItem>
              {group.map((option) => (
                <ActionMenuRadioItem
                  key={option.code}
                  value={option.code}
                  hint={option.condition ?? GEN_ED_LABELS[option.code]}
                >
                  <span className="ident">{option.code}</span>
                </ActionMenuRadioItem>
              ))}
            </ActionMenuRadioGroup>
          </ActionMenuSub>
        );
      })}
      {entry.kind === "course" ? (
        <ActionMenuSub
          label="Grade"
          icon={<GraduationCap aria-hidden="true" />}
          className="w-[160px]"
        >
          <ActionMenuRadioGroup
            value={grade ?? NO_GRADE}
            onValueChange={(picked) => {
              const next =
                picked === NO_GRADE ? null : GradeSchema.parse(String(picked));
              if (next !== grade) setGrade(doc, entry, next);
            }}
          >
            <ActionMenuRadioItem value={NO_GRADE}>No grade</ActionMenuRadioItem>
            <ActionMenuSeparator />
            {GRADES.map((g) => (
              <ActionMenuRadioItem key={g} value={g}>
                {g}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
        </ActionMenuSub>
      ) : null}
      {dept ? (
        <ActionMenuSub
          label={`Color for ${dept}`}
          icon={<Palette aria-hidden="true" />}
          className="w-[200px]"
        >
          <DepartmentColorItems dept={dept} />
        </ActionMenuSub>
      ) : null}
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<Trash2 aria-hidden="true" />}
        onSelect={() => {
          // Focus goes to what's next in the semester, or its "Add a
          // course", not back to the top of the page.
          const next = siblings[at + 1] ?? siblings[at - 1];
          removeEntry(doc, entry);
          if (next) focusBlockMenu(next.id);
          else focusAddButton(entry.term);
        }}
      >
        Remove from {fourYearTermLabel(entry.term)}
      </ActionMenuItem>
    </>
  );
}

function range(min: number, max: number): number[] {
  const out: number[] = [];
  for (let n = Math.ceil(min); n <= max; n++) out.push(n);
  return out;
}

/** " · Counts as CHEM131", after what a row says Testudo can't match. */
function CountsAs({ code }: { code: string | null }) {
  if (!code) return null;
  return (
    <>
      {" · Counts as "}
      <span className="ident">{code}</span>
    </>
  );
}

/** The muted middle of a course's line: the catalog's title, or what we know instead. */
function CourseTitle({ entry }: { entry: FourYearCourseEntry }) {
  const { lookup, deptsFailed } = useModel();
  const { code } = entry;
  const failed = deptsFailed.has(code.slice(0, 4));
  const course = lookup.courses.get(code);
  if (course) return <>{course.title}</>;
  if (isUnknownCourse(lookup, code)) {
    // The person's title, then the transcript's, then what's missing.
    const raw = entry.details?.title ?? entry.transcript?.title ?? null;
    const title = raw === null ? null : displayTitle(raw);
    return (
      <>
        {title ?? "Not in Testudo's course list"}
        <CountsAs code={entry.details?.countsAs ?? null} />
      </>
    );
  }
  if (failed) return <>Couldn't load its title</>;
  return <Skeleton className="inline-block h-3 w-3/4 align-middle" />;
}

/**
 * The problem's quiet mark: a warning glyph, or for a note, an outline one
 * in the department's color, so the row keeps its color in the dot's place.
 */
function ProblemMark({
  problems,
  entry,
}: {
  problems: readonly FourYearProblem[];
  entry: FourYearEntry;
}) {
  const color = useEntryColor(entry);
  const serious = problems.some((p) => p.severity !== "info");
  const Icon = serious ? TriangleAlert : Info;
  return (
    <Icon
      aria-hidden="true"
      data-dept-color={color}
      className={cn("size-3.5 shrink-0", serious ? "text-warn" : "text-muted")}
      style={
        !serious && color
          ? { color: dotStyle(color).backgroundColor }
          : undefined
      }
    />
  );
}

export function EntryBlock({
  entry,
  status,
}: {
  entry: FourYearEntry;
  status: FourYearTermStatus;
}) {
  const { doc, lookup, problemsByEntry, deptsFailed } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  // A shared plan's reader has no Problems view to say what a mark means.
  const problems = readOnly ? [] : (problemsByEntry.get(entry.id) ?? []);
  const credits = entryCredits(entry, lookup);
  const known =
    entry.kind !== "course" ||
    lookup.courses.has(entry.code) ||
    entry.credits !== null;
  // A grade once the semester's under way or over; a planned one's what-if
  // grade is in its menu and the projected GPA, not on the line. A shared
  // plan never carries grades; this keeps it so if one ever did.
  const grade =
    entry.kind === "course" && !readOnly && status !== "planned"
      ? doc.grades[entry.id]
      : undefined;
  const open =
    entry.kind === "course"
      ? nav.search.course === entry.code
      : entry.kind === "credit" && nav.search.credit === entry.id;
  const done = status === "done";

  const onDragStart = (event: DragEvent) => {
    event.dataTransfer.setData(ENTRY_DRAG_TYPE, entry.id);
    event.dataTransfer.effectAllowed = "move";
    dragging = entry.id;
  };

  // A variable-credit course says its range until you pick (Testudo's
  // "Credits: 1 - 3"); it counts the least until then.
  const range =
    entry.kind === "course" && entry.credits === null
      ? lookup.courses.get(entry.code)?.credits
      : undefined;
  // Unknown for good (a course Testudo doesn't list, or its department
  // failed to load): "– cr". Unknown for now: a placeholder, never a guess.
  const settled =
    entry.kind !== "course" ||
    isUnknownCourse(lookup, entry.code) ||
    deptsFailed.has(entry.code.slice(0, 4));
  const creditsText = !known ? (
    settled ? (
      "– cr"
    ) : (
      // As wide as the one-digit count it most likely turns into ("4 cr"),
      // so the title beside it keeps its width (review round 18: a 32px
      // bar, then "4 cr" at 22px, 10px moving at 1s). On the line's
      // baseline, its unseen words', as the count's own: middle-aligned it
      // stood a pixel taller than the words, and every row of a semester
      // waiting on the catalog lost it when the credits came, "Add a course"
      // moving up 4px (review round 19).
      <span className="inline-grid *:[grid-area:1/1]">
        <span aria-hidden="true" className="invisible">
          0 cr
        </span>
        <Skeleton className="h-3 w-full self-center" />
      </span>
    )
  ) : range && range.min !== range.max ? (
    `${range.min}–${range.max} cr`
  ) : (
    `${credits} cr`
  );

  // One line: the department's dot, the code (or what stands for it), the
  // title muted and cut to fit, the grade, and the credits at the end.
  const line = (
    <>
      {/* A problem is a small glyph before the code, never a tint on the
          row (docs/PRODUCT-MODEL.md §3, the four-year grid): in the
          department's dot's place, one slot as wide as the glyph, so one
          coming with the catalog moves nothing (review round 17: MATH140
          slid 22px right at 0.7s). */}
      <span
        data-lead-slot=""
        className="flex w-3.5 shrink-0 items-center justify-center self-center"
      >
        {problems.length > 0 ? (
          <ProblemMark problems={problems} entry={entry} />
        ) : (
          <DepartmentDot entry={entry} />
        )}
      </span>
      {entry.kind === "course" ? (
        <span className="ident shrink-0 font-medium">{entry.code}</span>
      ) : entry.kind === "wildcard" ? (
        <span className="max-w-[60%] shrink-0 truncate font-medium">
          {entry.wildcard.kind === "pattern" ? (
            <span className="ident">{entry.wildcard.pattern}</span>
          ) : (
            <>
              Any <span className="ident">{entry.wildcard.code}</span> course
            </>
          )}
        </span>
      ) : (
        <span className="min-w-0 max-w-[60%] shrink-0 truncate font-medium">
          {displayTitle(entry.title)}
        </span>
      )}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          // The open course reads as current: its title in ink, medium.
          open ? "font-medium text-fg" : "text-muted",
        )}
      >
        {entry.kind === "course" ? (
          <CourseTitle entry={entry} />
        ) : entry.kind === "wildcard" ? (
          entry.wildcard.kind === "pattern" ? (
            wildcardLabel(entry.wildcard)
          ) : (
            (wildcardDetail(entry.wildcard) ?? "Any course with that GenEd")
          )
        ) : (
          <>
            {creditKind(entry)}
            {entry.equivalentPattern ? (
              <>
                {" · "}
                <span className="ident">{entry.equivalentPattern}</span>
              </>
            ) : null}
            <CountsAs code={entry.countsAs ?? null} />
          </>
        )}
      </span>
      {grade ? (
        <span data-private="" className="shrink-0 font-medium">
          {grade}
        </span>
      ) : null}
      <span className="tnum shrink-0 text-muted">{creditsText}</span>
    </>
  );
  const lineClass =
    "flex min-w-0 flex-1 items-baseline gap-2 px-2 py-1.5 text-left text-xs max-md:min-h-11 max-md:items-center";

  if (readOnly)
    return (
      <li
        data-entry-id={entry.id}
        className={cn("flex", ROW_GAP, done && "text-muted")}
      >
        <span className={lineClass}>{line}</span>
      </li>
    );

  // The row's own words say what it is, so it has no tooltip of its own
  // (docs/RULES.md, K3): one that named the row again ("Pick a course for
  // Any DSHS course") sat over the row above. A row with a problem says
  // which, the one thing it doesn't show ("CMSC452 is usually spring
  // only"), to its right, clear of its neighbours.
  const first = problems[0];

  return (
    <ActionContextMenu
      title={entryName(entry)}
      target={
        <li
          data-entry-id={entry.id}
          draggable
          onDragStart={onDragStart}
          onDragEnd={() => {
            dragging = null;
          }}
          // The semester's gliding fill goes to the whole row (~/ui/glide),
          // and slides on under the open course, standing in for its own
          // fill while it's there (data-glide-covered).
          data-glide-item=""
          data-state={open ? "current" : undefined}
          className={cn(
            "group/block flex items-center",
            RADIUS.row,
            // The kit's 4px between rows, as in every list (RULES R2).
            ROW_GAP,
            // The open course and a row whose ⋯ menu is open: the hover's
            // own fill, as under the pointer (RULES C3); the open course's
            // title is medium.
            "menu-open:bg-hover-weak",
            open && "bg-hover-weak",
            // A click opens the course, so the row shows the pointer, edge
            // to edge (its button's overlay, C5), never `grab`: there's no
            // handle, and dragging shows the browser's own (review r10,
            // docs/RULES.md P1).
            "relative",
          )}
        >
          <MaybeTooltip label={first ? messageToText(first.title) : null}>
            <button
              type="button"
              // Which problem, not just that there is one: the tooltip that
              // says it is hover-only, and a phone has no hover. A description
              // (ProblemDescriptions, outside every semester), not more of its
              // name, which would say the course's own words twice.
              aria-describedby={
                problems.length > 0 ? problemDescriptionId(entry.id) : undefined
              }
              onClick={() => {
                if (entry.kind !== "wildcard") {
                  if (open) nav.back(CLOSE_DRILL);
                  else
                    nav.go(
                      entry.kind === "course"
                        ? { course: entry.code, credit: undefined }
                        : { credit: entry.id, course: undefined },
                      { drill: true },
                    );
                  return;
                }
                nav.go({
                  tab: "search",
                  wildcard: entry.id,
                  gened: undefined,
                  credits: undefined,
                  level: undefined,
                  semester: entry.term,
                  ...CLOSE_DRILL,
                  q: undefined,
                });
                focusSearch();
              }}
              className={cn(
                lineClass,
                RADIUS.row,
                // The whole row opens it: the ⋯ sits above.
                "after:absolute after:inset-0",
                RADIUS.rowAfter,
                done && "text-muted",
              )}
            >
              {line}
            </button>
          </MaybeTooltip>
          {/* Only the ⋯ itself is above the row's overlay: the room
              round it opens the course, as the rest of the row does. */}
          <div className="pointer-events-none relative z-10 shrink-0 pr-0.5 [&_button]:pointer-events-auto">
            <BlockMenu entry={entry} />
          </div>
        </li>
      }
    >
      <BlockMenuItems entry={entry} />
    </ActionContextMenu>
  );
}

/** A tooltip at the row's right when there's something to say, else none. */
function MaybeTooltip({
  label,
  children,
}: {
  label: string | null;
  children: ReactElement;
}) {
  // Always the tooltip's wrapper, off while there's nothing to say: the
  // row's button never remounts as its first problem arrives (it lost focus,
  // and a test's found node, when the wrapper came and went).
  return (
    <WithTooltip label={label ?? ""} side="right" disabled={label === null}>
      {children}
    </WithTooltip>
  );
}
