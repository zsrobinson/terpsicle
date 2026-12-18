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
  Search,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { messageToText } from "~/components/message-text";
import { wildcardDetail, wildcardLabel } from "~/core/catalog/wildcard";
import { isUnknownCourse } from "~/core/four-year/course-lookup";
import { columnCredits, entryCredits } from "~/core/four-year/credits";
import { displayTitle } from "~/core/four-year/display-title";
import {
  betweenTerms,
  entriesInTerm,
  fourYearTermLabel,
} from "~/core/four-year/terms";
import { courseSlug } from "~/core/reviews/slugs";
import { GEN_ED_LABELS, planetTerpCourseUrl, type TermId } from "~/core/schema";
import {
  type FourYearDoc,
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
import { dragHandlers } from "./drag";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { SWAP_IN, SWAP_OUT } from "./reveal";
import { focusSearch } from "./search-panel";

// A block: one course, placeholder or transfer credit in a semester (V3
// §2.13), one row of its card: the code (or the words that stand for one),
// the title cut to fit, then, against the right edge, a problem's mark, the
// grade and the credits. The whole row opens it; its ⋯ shows over the
// credits while the row is pointed at or has the keyboard. Touch has none:
// what a tap opens has the same actions (./entry-controls.tsx), and a long
// press opens the menu. A problem is a small mark, never a red outline (DESIGN §5).

/**
 * Focuses a block's ⋯ button once it's drawn (after a move), for a few
 * frames; on touch, which has none, its row.
 */
function focusBlockMenu(entryId: string, frames = 30): void {
  const touch = window.matchMedia("(pointer: coarse)").matches;
  requestAnimationFrame(() => {
    const button = document.querySelector<HTMLElement>(
      `[data-entry-id="${CSS.escape(entryId)}"] ${touch ? "button" : "[data-block-menu]"}`,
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
          className="size-6 text-muted"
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
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<Trash2 aria-hidden="true" />}
        onSelect={() => removeFromSemester(doc, entry)}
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
  const range =
    entry.kind === "course" && entry.credits === null
      ? course?.credits
      : undefined;
  return (
    <>
      {range && range.min !== range.max
        ? `${range.min}–${range.max}`
        : entryCredits(entry, lookup)}
      <span className="sr-only"> credits</span>
    </>
  );
}

const ROW =
  "flex h-8 min-w-0 flex-1 items-center gap-3 px-2 text-left text-sm outline-offset-0 max-md:h-11";

export function EntryBlock({
  entry,
  status,
  style,
  className,
}: {
  entry: FourYearEntry;
  status: FourYearTermStatus;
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
  // A grade once the semester's under way or over; a planned one's what-if
  // grade is in its menu and the projected GPA, not on the row. A shared
  // plan never carries grades; this keeps it so if one ever did.
  const grade =
    entry.kind === "course" && !readOnly && status !== "planned"
      ? doc.grades[entry.id]
      : undefined;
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
      {grade ? (
        <span data-private="" className="min-w-[2ch] shrink-0 font-medium">
          {grade}
        </span>
      ) : null}
      <span
        className={cn(
          "tnum min-w-6 shrink-0 text-right text-muted",
          !readOnly && SWAP_OUT,
        )}
      >
        <RowCredits entry={entry} />
      </span>
    </>
  );

  if (readOnly)
    return (
      <li data-entry-id={entry.id} className={cn("flex", ROW_GAP)}>
        <span className={ROW}>{line}</span>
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
  // title that's cut short (docs/RULES.md, K3).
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
                "after:absolute after:inset-0",
                RADIUS.rowAfter,
              )}
            >
              {line}
            </button>
          </WithTooltip>
          <div
            data-row-menu=""
            className={cn(
              "absolute right-1 z-10 pointer-coarse:hidden",
              SWAP_IN,
            )}
          >
            <BlockMenu entry={entry} />
          </div>
        </li>
      }
    >
      <BlockMenuItems entry={entry} />
    </ActionContextMenu>
  );
}
