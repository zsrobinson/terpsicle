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
import {
  Fragment,
  type ReactElement,
  type ReactNode,
  type RefCallback,
  useCallback,
  useMemo,
  useState,
} from "react";
import { MessageText, messageToText } from "~/components/message-text";
import {
  ListRow,
  PanelBody,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import type { CatalogIndex } from "~/core/catalog";
import { COURSE_COLOR_LABELS } from "~/core/color";
import type {
  CourseCode,
  CourseColor,
  PlanCourse,
  Problem,
  SectionCode,
  SectionKey,
  TermId,
} from "~/core/schema";
import { COURSE_COLORS, parseSectionKey, sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { dotStyle } from "~/features/calendar/tint";
import { SeatsFreshnessRow } from "~/features/course-details/seats-freshness";
import { FourYearLine } from "~/features/plan-handoff/four-year-line";
import { setCourseColor } from "~/features/schedule/actions";
import { copyText } from "~/features/share/clipboard";
import { useIsMobile } from "~/hooks/use-media-query";
import { TONE_TEXT } from "~/lib/emphasis";
import { useCatalog } from "~/state/catalog-store";
import {
  useActiveTerm,
  useCreditsLabel,
  useCurrentPlan,
  usePlanProblems,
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
import { RowSkeleton } from "~/ui/skeleton";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { COURSE_ACTIONS } from "./action-names";
import { bookmarkInstead, openCourse, removeCourse } from "./actions";
import { CourseColorPicker } from "./color-picker";
import { DraftLine, PlanHeading } from "./main-plan-line";
import { mostSevere, problemWords, severityTone } from "./problem-words";
import { SeatMeter } from "./seat-meter";
import { sectionLine } from "./section-words";

// The Courses tab (SPEC §3.2): the plan's courses with their sections, seats
// and problems, then what's bookmarked. An empty plan shows the two ways
// to start instead.

export function CoursesPanel() {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const { term } = useActiveTerm();
  const credits = useCreditsLabel();
  const phone = useIsMobile();
  const problems = usePlanProblems();
  const flagged = useMemo(() => problemsByCourse(problems), [problems]);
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

  if (!current) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelHeader title="Courses" />
        <RowSkeleton label="Loading your courses" />
      </div>
    );
  }

  const { plan, readOnly, colors } = current;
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
            <ul aria-label={`Courses in ${plan.name}`}>
              {placed.map((entry) => (
                <PlacedRow
                  key={entry.courseCode}
                  entry={entry}
                  termId={plan.termId}
                  index={index}
                  seats={seats}
                  color={colors[entry.courseCode] ?? "blue"}
                  problems={flagged.get(entry.courseCode)}
                  readOnly={readOnly}
                  arrive={arrive}
                />
              ))}
            </ul>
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
      </PanelBody>
    </div>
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
  readOnly,
  arrive,
}: {
  entry: PlanCourse;
  termId: TermId;
  index: CatalogIndex | undefined;
  seats: SeatsMap | null;
  color: CourseColor;
  problems: readonly Problem[] | undefined;
  readOnly: boolean;
  arrive: boolean;
}) {
  const { courseCode, sectionCode } = entry;
  const [saidLine, cutShort, sidebar] = useCutShort(
    problems?.map((p) => messageToText(p.title)).join() ?? "",
  );
  // Placed rows always have both; the filter above guarantees it.
  if (sectionCode === null || entry.snapshot === null) return null;
  const key = sectionKey(courseCode, sectionCode);
  const course = index?.courses.get(courseCode);
  // The live section when the catalog has it; the plan's snapshot otherwise
  // (still loading, or cancelled: Problems says which).
  const section = index?.sections.get(key)?.section ?? entry.snapshot;
  const problemText = problems?.map((p) => messageToText(p.title)).join(" · ");
  // What's wrong, in a few words on the row itself (UX-REVIEW §4.4). Seat
  // problems are the seat words' job, so a flagged row can have no words.
  const said = (problems ?? []).flatMap((p) => {
    const words = problemWords(p, courseCode);
    return words ? [{ words, severity: p.severity }] : [];
  });
  // Each phrase in its own severity's color; the line (separators, the
  // ellipsis when it truncates) in the most severe one's.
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
      trail={
        // The ⋯ menu sits under the seats, in the trail column, instead of
        // an action column that would take 68px from every title.
        <span className="flex flex-col items-end gap-1">
          <SeatMeter seats={seats} sectionKey={key} stacked />
          {readOnly ? null : (
            <RowMenu
              courseCode={courseCode}
              placed={{ sectionCode, color }}
              className={cn("-mr-1", ABOVE_COVER)}
            />
          )}
        </span>
      }
    >
      {/* The problems in full, only where the row's line cuts them short;
          no tooltip otherwise, since the row's words say what it is (RULES
          K3). Under the row, never over it, the one above or the calendar. */}
      <MaybeTooltip
        label={cutShort && said.length > 0 ? problemText : undefined}
        within={sidebar}
      >
        <button
          type="button"
          onClick={() => openCourse(courseCode)}
          className={cn("block w-full text-left", ROW_COVER)}
          data-testid={`course-row-${courseCode}`}
          // Grows into course details' header (~/lib/view-transition).
          data-vt-course={courseCode}
        >
          <span className="flex items-baseline gap-2">
            <span className="ident font-semibold text-sm">{courseCode}</span>
            <span className="ident text-muted text-xs">{sectionCode}</span>
            <WatchingMark termId={termId} sectionKey={key} />
            {problems ? (
              <span className="sr-only">
                {`${problems.length} ${problems.length === 1 ? "problem" : "problems"}`}
              </span>
            ) : null}
          </span>
          {/* Two lines before it gives way: the seats' column beside it
              cut "Organization of Programming Languages" short. */}
          <span className="line-clamp-2 block text-xs">
            {course?.title ?? "\u00a0"}
          </span>
          <span className="block truncate text-muted text-xs">
            {sectionLine(section)}
          </span>
          {said.length > 0 ? (
            <span
              ref={saidLine}
              className={cn(
                "block truncate text-xs",
                worst && TONE_TEXT[severityTone(worst)],
              )}
            >
              {said.map(({ words, severity }, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: problems keep their order
                <Fragment key={i}>
                  {i > 0 ? " · " : null}
                  <span className={TONE_TEXT[severityTone(severity)]}>
                    <MessageText message={words} />
                  </span>
                </Fragment>
              ))}
            </span>
          ) : null}
        </button>
      </MaybeTooltip>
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

/**
 * Whether a one-line `truncate` element is cut short now: it is when its
 * words are wider than its box. Measured as it mounts and as it resizes;
 * a ref callback, so the element that replaces it (the row's button
 * remounts as its tooltip comes and goes) is the one measured.
 */
function useCutShort(
  /** Its words: new ones measure it again. */
  words: string,
): [RefCallback<HTMLElement>, boolean, Element | null] {
  const [cut, setCut] = useState(false);
  // The sidebar it's in, which its tooltip stays inside.
  const [region, setRegion] = useState<Element | null>(null);
  const ref = useCallback<RefCallback<HTMLElement>>(
    (el) => {
      if (!el) return;
      setRegion(el.closest("aside, [data-panel-body]"));
      // Nothing to cut short.
      if (!words) return setCut(false);
      const measure = () => {
        // Detached (its row remounting): the next one will say.
        if (el.isConnected) setCut(el.scrollWidth > el.clientWidth + 1);
      };
      measure();
      if (typeof ResizeObserver === "undefined") return;
      const watch = new ResizeObserver(measure);
      watch.observe(el);
      return () => watch.disconnect();
    },
    [words],
  );
  return [ref, cut, region];
}

/**
 * A tooltip when there's something to say, else the control alone. Under
 * the row, starting where its words do, wrapping inside the sidebar:
 * beside it, it covered the row's seats and spilled onto the calendar
 * (review round 5).
 */
function MaybeTooltip({
  label,
  within,
  children,
}: {
  label: string | undefined;
  /** The region it never leaves: the sidebar. */
  within: Element | null;
  children: ReactElement;
}) {
  return label ? (
    <WithTooltip
      label={label}
      side="bottom"
      placement={{
        align: "start",
        // Past the row's own bottom padding, so it covers none of the row.
        sideOffset: 10,
        collisionBoundary: within ?? undefined,
        collisionPadding: 8,
      }}
    >
      {children}
    </WithTooltip>
  ) : (
    children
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
        className={cn("flex w-full items-baseline gap-2 text-left", ROW_COVER)}
        data-vt-course={courseCode}
      >
        <span className="ident font-semibold text-sm">{courseCode}</span>
        <span className="truncate text-muted text-xs">{title}</span>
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
              value={placed.color}
              onValueChange={(next) => {
                const color = COURSE_COLORS.find((c) => c === next);
                if (color) setCourseColor(courseCode, color);
              }}
            >
              {COURSE_COLORS.map((c) => (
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
