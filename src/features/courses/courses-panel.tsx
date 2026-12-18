import { cn } from "cn";
import {
  Bell,
  Bookmark,
  BookmarkPlus,
  Copy,
  Ellipsis,
  Palette,
  PanelRightOpen,
  Trash2,
} from "lucide-react";
import { type ReactElement, type ReactNode, useMemo } from "react";
import {
  ListRow,
  PanelBody,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { CoursesSkeleton } from "~/components/workbench/courses-skeleton";
import type { CatalogIndex } from "~/core/catalog";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  paintedColor,
} from "~/core/color";
import type {
  CourseCode,
  CourseColor,
  PlanCourse,
  Problem,
  SectionCode,
  SectionKey,
  TermId,
} from "~/core/schema";
import { parseSectionKey, sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { BlocksGroup } from "~/features/blocks/blocks-group";
import { dotStyle } from "~/features/calendar/tint";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import { FourYearLine } from "~/features/plan-handoff/four-year-line";
import { setCourseColor } from "~/features/schedule/actions";
import { copyText } from "~/features/share/clipboard";
import { useIsMobile } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import { useCampus } from "~/state/data-hooks";
import {
  useActiveTerm,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblemsState,
  useTermCatalog,
} from "~/state/hooks";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuSub,
} from "~/ui/action-menu";
import { useSettled } from "~/ui/collapse";
import { Digits } from "~/ui/digits";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { COURSE_ACTIONS } from "./action-names";
import { bookmarkInstead, openCourse, removeCourse } from "./actions";
import { CourseColorPicker } from "./color-picker";
import { DraftLine, PlanHeading } from "./main-plan-line";
import { ProblemLine } from "./problem-line";
import { mostSevere, problemWords } from "./problem-words";
import { SeatMeter } from "./seat-meter";
import { useSeatsLayout } from "./seats-layout";
import { sectionLine } from "./section-words";

// The Courses tab (SPEC §3.2): the plan's courses with their sections, seats
// and problems, then what's bookmarked, then the term's blocks. An empty
// plan's two ways to start are on the canvas.

export function CoursesPanel() {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const { term } = useActiveTerm();
  const credits = useCreditsLabel();
  const phone = useIsMobile();
  const { problems, checking: problemsChecking } = usePlanProblemsState();
  const flagged = useMemo(() => problemsByCourse(problems), [problems]);
  // Connections wait for the campus's routes: until they're in, a row's
  // problems line is still being worked out, not "No problems".
  const campus = useCampus(false).state;
  const checking =
    problemsChecking || campus === "idle" || campus === "loading";
  const catalogFailed = useCatalog((s) => s.termsState === "error");
  // A course added after the plan has loaded settles in (§5, row 2).
  const arrive = useSettled(current !== null);

  if (!current && catalogFailed) {
    // The canvas says what failed, with Try again; the panel doesn't
    // shimmer as if its courses were coming.
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelHeader title="Courses" />
        <PanelNote>Your courses show here once the catalog loads.</PanelNote>
      </div>
    );
  }

  // The shape of what loads, where its rows will be (docs/RULES.md, L2).
  if (!current) return <CoursesSkeleton />;

  const { plan, readOnly, colors, blocks } = current;
  const placed = plan.courses.filter((c) => c.sectionCode !== null);
  const bookmarked = plan.courses.filter((c) => c.sectionCode === null);
  const count = `${placed.length} ${placed.length === 1 ? "course" : "courses"}`;
  const seats = catalog?.seats?.seats ?? null;
  const index = catalog?.index;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHeader
        title={<PlanHeading current={current} />}
        // A phone's bar has room for a shared plan's pill alone, so the
        // term it's for is said here (the bar says it on a computer).
        // The counts roll as courses come and go (§5, row 3).
        sub={
          <Digits
            text={[
              current.source === "shared" && phone ? term?.name : null,
              // Home's words for an empty plan, and all the panel says: its
              // ways in are on the canvas. "0 courses · 0 credits" reads as a
              // score.
              ...(plan.courses.length === 0
                ? ["No courses yet"]
                : [count, credits]),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        }
      />
      <PanelBody>
        <DraftLine current={current} />
        {placed.length > 0 ? <SeatsFreshnessRow termId={plan.termId} /> : null}
        {/* One list for hover, placed and bookmarked: the fill glides from
            row to row across the "Bookmarked" label (~/ui/glide). */}
        <div className={GLIDE_GROUP}>
          <GlideFill />
          {placed.length > 0 ? (
            <PlacedList label={`Courses in ${plan.name}`}>
              {placed.map((entry) => (
                <PlacedRow
                  key={entry.courseCode}
                  entry={entry}
                  termId={plan.termId}
                  index={index}
                  seats={seats}
                  color={colors[entry.courseCode] ?? "blue"}
                  problems={flagged.get(entry.courseCode)}
                  checking={checking}
                  readOnly={readOnly}
                  arrive={arrive}
                />
              ))}
            </PlacedList>
          ) : null}
          {/* A shared plan can't bookmark anything, so it gets no "bookmark one" hint. */}
          {bookmarked.length > 0 || (placed.length > 0 && !readOnly) ? (
            <>
              <SectionHeader
                title="Bookmarked"
                count={bookmarked.length > 0 ? bookmarked.length : undefined}
              />
              {bookmarked.length > 0 ? (
                <ul aria-label="Bookmarked" className="pb-3">
                  {bookmarked.map((entry) => (
                    <BookmarkRow
                      key={entry.courseCode}
                      courseCode={entry.courseCode}
                      title={index?.courses.get(entry.courseCode)?.title}
                      readOnly={readOnly}
                      arrive={arrive}
                    />
                  ))}
                </ul>
              ) : (
                <PanelNote className="pt-0 text-faint">
                  Courses you're considering but haven't placed show up here.
                  Bookmark one from its details.
                </PanelNote>
              )}
            </>
          ) : null}
        </div>
        {/* An empty plan's four-year courses are its first visit's
            button, on the canvas. */}
        {readOnly || plan.courses.length === 0 ? null : (
          <FourYearLine plan={plan} />
        )}
        <BlocksGroup blocks={blocks} readOnly={readOnly} />
      </PanelBody>
    </div>
  );
}

/**
 * The placed rows, whose seat lines lay out one way, meter beside words or
 * over them, in every row (`data-seats`, docs/RULES.md R-E).
 */
function PlacedList({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const seats = useSeatsLayout();
  return (
    <ul ref={seats} aria-label={label} className="group/seats">
      {children}
    </ul>
  );
}

/** Errors and warnings by the course they're about (info doesn't get the icon). */
function problemsByCourse(
  problems: readonly Problem[],
): Map<CourseCode, Problem[]> {
  const out = new Map<CourseCode, Problem[]>();
  for (const p of problems) {
    if (p.severity === "info") continue;
    const courses = new Set<CourseCode>();
    for (const s of p.subjects) {
      if (s.kind === "course") courses.add(s.courseCode);
      if (s.kind === "section") {
        const parsed = parseSectionKey(s.sectionKey);
        if (parsed) courses.add(parsed.courseCode);
      }
    }
    for (const code of courses) out.set(code, [...(out.get(code) ?? []), p]);
  }
  return out;
}

/**
 * A row's main button covers the whole row, so the pointer and a click work
 * anywhere the hover fill shows (docs/RULES.md, C3): the seats' column
 * opens the course too.
 */
const ROW_COVER = "after:absolute after:inset-0";

/** The row's other controls (the color dot, ⋯) stay above the cover. */
const ABOVE_COVER = "relative z-10";

function PlacedRow({
  entry,
  termId,
  index,
  seats,
  color,
  problems,
  checking,
  readOnly,
  arrive,
}: {
  entry: PlanCourse;
  termId: TermId;
  index: CatalogIndex | undefined;
  seats: SeatsMap | null;
  color: CourseColor;
  problems: readonly Problem[] | undefined;
  /** Its problems are still being worked out. */
  checking: boolean;
  readOnly: boolean;
  arrive: boolean;
}) {
  const { courseCode, sectionCode } = entry;
  // Placed rows always have both; the filter above guarantees it.
  if (sectionCode === null || entry.snapshot === null) return null;
  const key = sectionKey(courseCode, sectionCode);
  const course = index?.courses.get(courseCode);
  // The live section when the catalog has it; the plan's snapshot otherwise
  // (still loading, or cancelled: Problems says which).
  const section = index?.sections.get(key)?.section ?? entry.snapshot;
  // What's wrong, in a few words on the row itself (UX-REVIEW §4.4). Seat
  // problems are the seat words' job, so a flagged row can have no words.
  const said = (problems ?? []).flatMap((p) => {
    const words = problemWords(p, courseCode);
    return words ? [{ words, severity: p.severity }] : [];
  });
  // Each phrase in its own severity's color; the line (separators, its
  // "+2 more") in the most severe one's.
  const worst = mostSevere(problems ?? []);

  const row = (
    <ListRow
      arrive={arrive}
      // Two or more lines: the multi-line corner (docs/RULES.md, R2).
      align="start"
      // Lit while its ⋯ menu, right-click menu or color dot is open. The
      // whole row opens the course: its button covers it (`ROW_COVER`).
      className="group relative hover:bg-hover menu-open:bg-hover-weak"
      lead={
        <span className={ABOVE_COVER}>
          <CourseColorPicker
            courseCode={courseCode}
            color={color}
            readOnly={readOnly}
          />
        </span>
      }
    >
      {/* Only the ⋯ menu beside the words, in the row's top corner, the
          same on every row: the code's line leaves it room, and every line
          under it runs the row's whole width, so every row's words get one
          width and wrap alike. The seats beside them took a different share
          of each row ("Seats 140 · Open 76" left MATH240's title wrapping
          while its seat line had room to spare; the owner, Dec 9), and a
          column for the ⋯ beside every line wrapped the problems 36px
          short of the row's edge (review round 9). 4px from the row's
          top, it ends where the code's line does, clear of the title. */}
      {readOnly ? null : (
        <span className={cn(ABOVE_COVER, "absolute top-1 right-1")}>
          <RowMenu courseCode={courseCode} placed={{ sectionCode, color }} />
        </span>
      )}
      {/* No tooltip: the row's words say what it is (RULES K3), its
          problems whole on the row. One under it covered the next row. */}
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        className={cn("block w-full text-left", ROW_COVER)}
        data-testid={`course-row-${courseCode}`}
        // Grows into course details' header (~/lib/view-transition).
        data-vt-course={courseCode}
      >
        <span className={cn("flex items-baseline gap-2", !readOnly && "pr-7")}>
          <span className="ident font-semibold text-sm">{courseCode}</span>
          <span className="ident text-muted text-xs">{sectionCode}</span>
          <WatchingMark termId={termId} sectionKey={key} />
          {problems ? (
            <span className="sr-only">
              {`${problems.length} ${problems.length === 1 ? "problem" : "problems"}`}
            </span>
          ) : null}
        </span>
        {/* The title on two lines at most, then clamped, as Generate's
            list has it (the owner, review round 16: one rule for both
            lists); its whole words in a tooltip where it's clamped. Above
            the row's cover so the pointer reaches it; a click still opens
            the course, and the button's name says it whole. */}
        <WithTooltip
          label={course?.title ?? ""}
          wordless
          disabled={!course?.title}
        >
          <span
            data-row-line=""
            data-course-title=""
            className="relative z-10 line-clamp-2 text-xs"
          >
            {course?.title ?? "\u00a0"}
          </span>
        </WithTooltip>
        {/* Every line under it whole, wrapping as it needs, never cut
            short: no instructor or days lost to an ellipsis. Wrapped where
            the width runs out, not earlier for a prettier last line, so
            rows of one width wrap alike. */}
        <span data-row-line="" className="block text-muted text-xs">
          {sectionLine(section)}
        </span>
        {/* The seats on a line of their own, as every row has them. */}
        <SeatMeter
          seats={seats}
          sectionKey={key}
          className="mt-1 flex flex-wrap gap-y-1 group-data-[seats=stacked]/seats:flex-col group-data-[seats=stacked]/seats:items-start"
          line
        />
        {/* One line on every row, there from the first paint: the rows
            are one height and never grow as problems come in. */}
        <ProblemLine
          phrases={said}
          worst={worst}
          checking={checking}
          seatsOnly={(problems ?? []).length > 0}
        />
      </button>
    </ListRow>
  );

  return (
    <li>
      {readOnly ? (
        row
      ) : (
        <WithContextMenu
          courseCode={courseCode}
          placed={{ sectionCode, color }}
        >
          {row}
        </WithContextMenu>
      )}
    </li>
  );
}

/** A filled bell beside the section code while its seat watch is on. */
function WatchingMark({
  termId,
  sectionKey: key,
}: {
  termId: TermId;
  sectionKey: SectionKey;
}) {
  const watch = useSeatWatch(termId, key);
  if (watch.kind !== "watching") return null;
  return (
    <span
      className="flex items-center gap-1 self-center text-muted text-xs"
      data-testid={`watching-${key}`}
    >
      <Bell size={11} fill="currentColor" aria-hidden />
      Watching
    </span>
  );
}

function BookmarkRow({
  courseCode,
  title,
  readOnly,
  arrive,
}: {
  courseCode: CourseCode;
  title: string | undefined;
  readOnly: boolean;
  arrive: boolean;
}) {
  const row = (
    <ListRow
      arrive={arrive}
      density="compact"
      className="group relative hover:bg-hover menu-open:bg-hover-weak"
      lead={
        <Bookmark
          size={12}
          fill="currentColor"
          className="mx-px shrink-0 text-muted"
          aria-hidden
        />
      }
      trail={
        readOnly ? undefined : (
          <RowMenu
            courseCode={courseCode}
            placed={null}
            className={cn("-mr-1", ABOVE_COVER)}
          />
        )
      }
    >
      {/* No tooltip: its code and title say what it is (RULES K3). */}
      <button
        type="button"
        onClick={() => openCourse(courseCode)}
        className={cn(
          "flex w-full items-baseline gap-x-2 text-left",
          ROW_COVER,
        )}
        data-vt-course={courseCode}
      >
        <span className="ident font-semibold text-sm">{courseCode}</span>
        {/* Whole, wrapping beside the code rather than cut short. */}
        <span className="min-w-0 text-pretty text-muted text-xs">{title}</span>
      </button>
    </ListRow>
  );
  return (
    <li>
      {readOnly ? (
        row
      ) : (
        <WithContextMenu courseCode={courseCode} placed={null}>
          {row}
        </WithContextMenu>
      )}
    </li>
  );
}

/** What a placed course's menu acts on: its section and its color. */
interface Placed {
  sectionCode: SectionCode;
  color: CourseColor;
}

/** A course's menu is titled for it: "CMSC131 · 0101" once placed. */
function menuTitle(courseCode: CourseCode, placed: Placed | null): string {
  return placed ? `${courseCode} · ${placed.sectionCode}` : courseCode;
}

/** The row's ⋯ button: the same actions as its right-click menu. */
function RowMenu({
  courseCode,
  placed,
  className,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
  className?: string;
}) {
  return (
    <ActionMenu
      title={menuTitle(courseCode, placed)}
      tooltip={`Actions for ${courseCode}`}
      align="end"
      trigger={
        <button
          type="button"
          aria-label={`Actions for ${courseCode}`}
          className={cn(
            "flex size-6 items-center justify-center text-muted opacity-0 transition-opacity hover:bg-raised hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 data-popup-open:bg-raised data-popup-open:opacity-100",
            RADIUS.control,
            className,
          )}
        >
          <Ellipsis size={14} aria-hidden />
        </button>
      }
    >
      <MenuItems courseCode={courseCode} placed={placed} />
    </ActionMenu>
  );
}

function WithContextMenu({
  courseCode,
  placed,
  children,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
  children: ReactElement;
}) {
  return (
    <ActionContextMenu target={children} title={menuTitle(courseCode, placed)}>
      <MenuItems courseCode={courseCode} placed={placed} />
    </ActionContextMenu>
  );
}

/**
 * A placed course's menu on anything that shows it (the calendar's blocks):
 * a right click, or a long press on a phone, opens the same actions as its
 * row's ⋯ in the Courses tab. The trigger adds no box of its own.
 */
export function CourseContextMenu({
  courseCode,
  sectionCode,
  color,
  children,
}: {
  courseCode: CourseCode;
  sectionCode: SectionCode;
  color: CourseColor;
  children: ReactNode;
}) {
  const placed = { sectionCode, color };
  return (
    <ActionContextMenu
      target={<div className="contents">{children}</div>}
      title={menuTitle(courseCode, placed)}
    >
      <MenuItems courseCode={courseCode} placed={placed} inPlace />
    </ActionContextMenu>
  );
}

const ICON = "text-muted";

/**
 * A course's actions, the same in its ⋯ menu and its right-click menu (and,
 * but for Copy section number, the calendar's tool strip; ./action-names), and
 * each one also somewhere without a menu: the row or block opens the course,
 * the color dot and the calendar's tool strip change the color, the course
 * details have Bookmark and Remove, and the section number is on the row.
 */
function MenuItems({
  courseCode,
  placed,
  inPlace = false,
}: {
  courseCode: CourseCode;
  placed: Placed | null;
  /** On the calendar: Remove leaves an outline with Undo in the class's slot. */
  inPlace?: boolean;
}) {
  return (
    <>
      <ActionMenuItem
        icon={<PanelRightOpen aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.sections.tooltip(courseCode)}
        onSelect={() => openCourse(courseCode)}
      >
        {placed ? COURSE_ACTIONS.sections.label : "Pick a section"}
      </ActionMenuItem>
      {placed ? (
        <>
          <ActionMenuSub
            label={COURSE_ACTIONS.color.label}
            icon={<Palette aria-hidden className={ICON} />}
          >
            <ActionMenuRadioGroup
              value={paintedColor(placed.color)}
              onValueChange={(next) => {
                const color = COURSE_PALETTE.find((c) => c === next);
                if (color) setCourseColor(courseCode, color);
              }}
            >
              {COURSE_PALETTE.map((c) => (
                <ActionMenuRadioItem
                  key={c}
                  value={c}
                  icon={
                    <span
                      aria-hidden
                      className={cn("size-2.5", RADIUS.dot)}
                      style={dotStyle(c)}
                    />
                  }
                >
                  {COURSE_COLOR_LABELS[c]}
                </ActionMenuRadioItem>
              ))}
            </ActionMenuRadioGroup>
          </ActionMenuSub>
          <ActionMenuItem
            icon={<BookmarkPlus aria-hidden className={ICON} />}
            tooltip={COURSE_ACTIONS.bookmark.tooltip(courseCode)}
            onSelect={() => {
              bookmarkInstead(courseCode, "menu");
            }}
          >
            {COURSE_ACTIONS.bookmark.label}
          </ActionMenuItem>
          <ActionMenuItem
            icon={<Copy aria-hidden className={ICON} />}
            tooltip={COURSE_ACTIONS.copy.tooltip()}
            onSelect={() => {
              void copySectionNumber(courseCode, placed.sectionCode);
            }}
          >
            {COURSE_ACTIONS.copy.label}
          </ActionMenuItem>
        </>
      ) : null}
      <ActionMenuSeparator />
      <ActionMenuItem
        icon={<Trash2 aria-hidden className={ICON} />}
        tooltip={COURSE_ACTIONS.remove.tooltip(courseCode)}
        onSelect={() => {
          removeCourse(courseCode, "menu", { inPlace });
        }}
      >
        {COURSE_ACTIONS.remove.label}
      </ActionMenuItem>
    </>
  );
}

/** For Testudo's registration form, which asks for the section by number. */
async function copySectionNumber(
  courseCode: CourseCode,
  sectionCode: SectionCode,
): Promise<void> {
  if (await copyText(sectionCode))
    noteToast(`Copied ${courseCode}'s section number, ${sectionCode}`, {
      id: "clipboard",
    });
}
