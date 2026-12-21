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
  Minus,
  MoreHorizontal,
  Search,
  TriangleAlert,
} from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useId,
  useRef,
} from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { messageToText } from "~/components/message-text";
import { wildcardDetail, wildcardLabel } from "~/core/catalog/wildcard";
import { isUnknownCourse } from "~/core/four-year/course-lookup";
import { columnCredits } from "~/core/four-year/credits";
import { displayTitle } from "~/core/four-year/display-title";
import {
  betweenTerms,
  entriesInTerm,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import { courseSlug } from "~/core/reviews/slugs";
import { planetTerpCourseUrl, type TermId } from "~/core/schema";
import type {
  FourYearDoc,
  FourYearEntry,
  FourYearProblem,
  FourYearTerm,
  FourYearTermStatus,
} from "~/core/schema/four-year";
import type { Grade } from "~/core/schema/transcript";
import { crossLinkClicked } from "~/lib/cross-link";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuGroup,
  ActionMenuItem,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { ROW_COVER, ROW_ENTER, ROW_GAP, ROW_YIELD_FADE } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { entryName, moveEntry, removeEntry } from "./actions";
import { creditKind } from "./credit-panel";
import { dragHandlers } from "./drag";
import {
  CreditChoices,
  countsAsWords,
  GenEdChoices,
  useCreditChoices,
  useCreditsText,
  useOrGenEds,
  useReviewsOn,
} from "./entry-choices";
import { preloadGradeSheet } from "./grade-picker";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// A block: one course, placeholder or transfer credit in a semester (V3
// §2.13), one row of its card: the code (or the words that stand for one),
// the title cut to fit, then, against the right edge, a problem's mark, the
// grade and the credits. The whole row opens it, but for its grade, which
// opens the grade picker (./grade-picker.tsx); its ⋯ shows over the credits
// while the row is pointed at or has the keyboard. Touch has none: what a tap
// opens has the same actions (./entry-controls.tsx), and a long press opens
// the menu. A problem is a small mark, never a red outline (DESIGN §5).

/** A block's ⋯ button; on touch, which has none, its row. */
function rowControl(entryId: string): HTMLElement | null {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  return document.querySelector<HTMLElement>(
    `[data-entry-id="${CSS.escape(entryId)}"] ${touch ? "button" : "[data-block-menu]"}`,
  );
}

/** A course's grade in its row, or, with none to press, what `rowControl` finds. */
export function gradeControl(entryId: string): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(
      `[data-entry-id="${CSS.escape(entryId)}"] [data-grade-cell]`,
    ) ?? rowControl(entryId)
  );
}

/** The focus `focusOnceDrawn` still owes: one at a time, the latest. */
let owedFocus = 0;

/**
 * Lets go of a focus still owed to a row. Opening a grade picker calls it:
 * reopened within a few frames of a pick, the picker had its focus taken
 * back to the row's grade behind it.
 */
export function dropOwedFocus(): void {
  cancelAnimationFrame(owedFocus);
}

/** Focuses what `find` finds once it's drawn, for a few frames. */
function focusOnceDrawn(find: () => HTMLElement | null, frames = 30): void {
  dropOwedFocus();
  owedFocus = requestAnimationFrame(() => {
    const control = find();
    if (control) {
      if (document.activeElement !== control) control.focus();
      // The popup closing may hand focus back to where it opened: once more.
      if (frames > 25) focusOnceDrawn(find, frames - 1);
    } else if (frames > 0) focusOnceDrawn(find, frames - 1);
  });
}

/**
 * Focuses a block's ⋯ button once it's drawn (after a move); on touch, which
 * has none, its row.
 */
function focusBlockMenu(entryId: string): void {
  focusOnceDrawn(() => rowControl(entryId));
}

/**
 * Focuses a course's grade once a pick is drawn. A later semester's row has
 * a grade to press only while one's set, so its first isn't there yet as the
 * picker closes, and the one it clears is on its way out.
 */
export function focusGrade(entryId: string): void {
  focusOnceDrawn(() => gradeControl(entryId));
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

/**
 * Removes a block, and moves focus to what's next in its semester, or its
 * "Add a course", not back to the top of the page.
 */
export function removeFromSemester(
  doc: FourYearDoc,
  entry: FourYearEntry,
): void {
  const siblings = entriesInTerm(doc, entry.term);
  const at = siblings.findIndex((e) => e.id === entry.id);
  const next = siblings[at + 1] ?? siblings[at - 1];
  removeEntry(doc, entry);
  if (next) focusBlockMenu(next.id);
  else focusAddButton(entry.term);
}

/** The terms a block can move to: every column, then the summers and winters between. */
export function moveTargets(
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
function BlockMenu({
  entry,
  onGrade,
}: {
  entry: FourYearEntry;
  onGrade: () => void;
}) {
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
          className="size-6 text-muted"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <BlockMenuItems entry={entry} onGrade={onGrade} />
    </ActionMenu>
  );
}

function BlockMenuItems({
  entry,
  onGrade,
}: {
  entry: FourYearEntry;
  /** Opens the grade picker, by the row's grade. */
  onGrade: () => void;
}) {
  const { doc, columns, lookup, summaries } = useModel();
  const nav = usePlanNav();
  const reviewsOn = useReviewsOn();
  const targets = moveTargets(columns, entry);
  const creditChoices = useCreditChoices(entry);
  const orGenEds = useOrGenEds(entry);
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
              label's line and grows the row by its strut. */}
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
          <CreditChoices entry={entry} />
        </ActionMenuSub>
      ) : null}
      {orGenEds.map((genEd) => (
        <ActionMenuSub
          key={genEd.index}
          label={countsAsWords(genEd)}
          icon={<BadgeCheck aria-hidden="true" />}
          className="w-[240px]"
        >
          <GenEdChoices entry={entry} genEd={genEd} />
        </ActionMenuSub>
      ))}
      {entry.kind === "course" ? (
        <ActionMenuItem
          icon={<GraduationCap aria-hidden="true" />}
          onSelect={onGrade}
        >
          Grade
        </ActionMenuItem>
      ) : null}
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<Minus aria-hidden="true" />}
        onSelect={() => removeFromSemester(doc, entry)}
      >
        Remove from {fourYearTermLabel(entry.term)}
      </ActionMenuItem>
    </>
  );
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

/** A course's title: the catalog's, or what we know instead; null while it loads. */
function useCourseTitle(entry: FourYearEntry): ReactNode {
  const { lookup, deptsFailed } = useModel();
  if (entry.kind !== "course") return null;
  const { code } = entry;
  const course = lookup.courses.get(code);
  if (course) return course.title;
  if (isUnknownCourse(lookup, code)) {
    // The person's title, then the transcript's, then what's missing.
    const raw = entry.details?.title ?? entry.transcript?.title ?? null;
    return (
      <>
        {raw === null ? "Not in Testudo's course list" : displayTitle(raw)}
        <CountsAs code={entry.details?.countsAs ?? null} />
      </>
    );
  }
  if (deptsFailed.has(code.slice(0, 4))) return "Couldn't load its title";
  return null;
}

/** What identifies the row: a course's code, or a placeholder's or credit's words. */
function RowName({ entry }: { entry: FourYearEntry }) {
  if (entry.kind === "course")
    return (
      // As wide as the longest code (CMSC250H), so a card's titles line up.
      <span className="ident min-w-[8ch] shrink-0 font-medium">
        {entry.code}
      </span>
    );
  return (
    <span className="max-w-[70%] shrink-0 truncate font-medium">
      {entry.kind === "wildcard"
        ? wildcardLabel(entry.wildcard)
        : displayTitle(entry.title)}
    </span>
  );
}

/** The muted middle of the row, cut to fit. */
function RowTitle({ entry }: { entry: FourYearEntry }) {
  const title = useCourseTitle(entry);
  if (entry.kind === "course")
    return (
      title ?? <Skeleton className="inline-block h-3 w-2/3 align-middle" />
    );
  if (entry.kind === "wildcard") return wildcardDetail(entry.wildcard);
  return (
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
  );
}

/**
 * The row's credits: "4", a variable course's "1–3" until you pick, "–" when
 * nobody can say, and a bar in the same cell while its department loads.
 */
function RowCredits({ entry }: { entry: FourYearEntry }) {
  const { lookup, deptsFailed } = useModel();
  const text = useCreditsText(entry);
  const course =
    entry.kind === "course" ? lookup.courses.get(entry.code) : undefined;
  if (entry.kind === "course" && !course && entry.credits === null) {
    const settled =
      isUnknownCourse(lookup, entry.code) ||
      deptsFailed.has(entry.code.slice(0, 4));
    return settled ? (
      "–"
    ) : (
      <Skeleton className="inline-block h-3 w-2 align-middle" />
    );
  }
  return (
    <>
      {text}
      {/* As wide as its word, inside the row: at sr-only's 1px the word reads
          as cut short, and the row's tooltip opened over every whole title. */}
      <span className="sr-only right-0 h-auto w-auto"> credits</span>
    </>
  );
}

/**
 * A course's grade, in its own column of the row: a press opens the picker.
 * A dash where a grade is possible and there's none; on a semester still to
 * come a what-if grade, muted, as it counts in the projected GPA only.
 */
function GradeCell({
  code,
  grade,
  planned,
  open,
  onPress,
  ref,
}: {
  code: string;
  grade: Grade | undefined;
  planned: boolean;
  open: boolean;
  onPress: () => void;
  ref: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <WithTooltip label={grade ? "Change grade" : "Set a grade"}>
      <Button
        ref={ref}
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={
          grade ? `Grade for ${code}: ${grade}` : `Set a grade for ${code}`
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        data-grade-cell=""
        data-private=""
        onPointerDown={preloadGradeSheet}
        onClick={onPress}
        className={cn(
          // Above the row's own press; as wide as the longest mark.
          "relative z-10 w-9 max-md:h-9 max-md:w-10",
          (planned || !grade) && "font-normal text-muted",
        )}
      >
        {grade ?? "—"}
      </Button>
    </WithTooltip>
  );
}

const ROW =
  "flex h-8 min-w-0 flex-1 items-center gap-3 px-2 text-left text-sm outline-offset-0 max-md:h-11";

export function EntryBlock({
  entry,
  status,
  grading = false,
  onGrade,
  style,
  className,
}: {
  entry: FourYearEntry;
  status: FourYearTermStatus;
  /** Its semester's grade picker is open on it. */
  grading?: boolean;
  /** Opens that picker, or closes it, by `anchor`: the row's grade, or its credits. */
  onGrade?: (anchor: HTMLElement | null) => void;
  /** Where the row stands while something's dragged over its semester. */
  style?: CSSProperties;
  className?: string;
}) {
  const { doc, problemsByEntry } = useModel();
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const title = useCourseTitle(entry);
  // A shared plan's reader has no Problems view to say what a mark means.
  const problems = readOnly ? [] : (problemsByEntry.get(entry.id) ?? []);
  const serious = problems.some((p) => p.severity !== "info");
  const course = entry.kind === "course" ? entry : null;
  const planned = status === "planned";
  // A shared plan never carries grades, and draws no cell if one ever did.
  const grade = course && !readOnly ? doc.grades[course.id] : undefined;
  // The dash asks for a grade only where there can be one: a semester here
  // that's under way or over. Later ones, and Before UMD, show one that's
  // set and nothing else, so a plan of the future isn't a column of dashes.
  const gradable =
    course !== null && (!!grade || (!planned && entry.term !== "before"));
  const cell = useRef<HTMLButtonElement>(null);
  const credits = useRef<HTMLSpanElement>(null);
  const id = useId();
  const pickGrade = () => onGrade?.(cell.current ?? credits.current);
  const open =
    entry.kind === "course"
      ? nav.search.course === entry.code
      : entry.kind === "credit"
        ? nav.search.credit === entry.id
        : nav.search.tab === "search" && nav.search.wildcard === entry.id;

  const line = (
    <>
      <RowName entry={entry} />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          open ? "text-fg" : "text-muted",
        )}
      >
        <RowTitle entry={entry} />
      </span>
      {problems.length > 0 ? (
        serious ? (
          <TriangleAlert
            aria-hidden="true"
            className="size-4 shrink-0 text-warn"
          />
        ) : (
          <Info aria-hidden="true" className="size-4 shrink-0 text-muted" />
        )
      ) : null}
    </>
  );

  if (readOnly)
    return (
      <li data-entry-id={entry.id} className={cn("flex", ROW_GAP)}>
        <span className={ROW}>
          {line}
          <span className="tnum min-w-6 shrink-0 text-right text-muted">
            <RowCredits entry={entry} />
          </span>
        </span>
      </li>
    );

  const select = () => {
    if (entry.kind === "wildcard") {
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
    } else if (open) nav.back(CLOSE_DRILL);
    else
      nav.go(
        entry.kind === "course"
          ? { course: entry.code, credit: undefined }
          : { credit: entry.id, course: undefined },
        { drill: true },
      );
  };

  // The tooltip says what the row can't: which problem, or the whole of a
  // title that's cut short (docs/RULES.md §4).
  const [first] = problems;
  return (
    <ActionContextMenu
      title={entryName(entry)}
      target={
        <li
          data-entry-id={entry.id}
          {...dragHandlers(entry)}
          data-glide-item=""
          data-state={open ? "current" : undefined}
          style={style}
          className={cn(
            "group/row relative flex items-center",
            RADIUS.row,
            ROW_GAP,
            // A row whose menu is open wears the hover's own fill, as the
            // open course does.
            "menu-open:bg-hover-weak",
            open && "bg-hover-weak",
            className,
          )}
        >
          <WithTooltip
            label={first ? messageToText(first.title) : (title ?? "")}
            side="right"
            wordless={!first}
            disabled={!first && title === null}
          >
            <button
              type="button"
              id={`${id}row`}
              // Its own words, then the credits at the row's far end.
              aria-labelledby={`${id}row ${id}credits`}
              // Which problem, for the phone and the screen reader: a
              // description outside every semester (`ProblemDescriptions`).
              aria-describedby={
                first ? problemDescriptionId(entry.id) : undefined
              }
              onClick={select}
              className={cn(
                ROW,
                RADIUS.row,
                // The whole row opens it: the ⋯ sits above.
                ROW_COVER,
              )}
            >
              {line}
            </button>
          </WithTooltip>
          {course && gradable ? (
            <GradeCell
              ref={cell}
              code={course.code}
              grade={grade}
              planned={planned}
              open={grading}
              onPress={pickGrade}
            />
          ) : null}
          {/* The grade is right beside it, and a button never moves under
              the pointer: the credits fade where a slide would cover it. */}
          <span
            ref={credits}
            id={`${id}credits`}
            className={cn(
              "tnum mr-2 min-w-7 shrink-0 text-right text-muted text-sm",
              ROW_YIELD_FADE,
            )}
          >
            <RowCredits entry={entry} />
          </span>
          <div
            data-row-menu=""
            className={cn(
              "absolute right-1 z-10 pointer-coarse:hidden",
              ROW_ENTER,
            )}
          >
            <BlockMenu entry={entry} onGrade={pickGrade} />
          </div>
        </li>
      }
    >
      <BlockMenuItems entry={entry} onGrade={pickGrade} />
    </ActionContextMenu>
  );
}
