import { cn } from "cn";
import {
  ArrowDown,
  ArrowRightLeft,
  ChartColumn,
  Check,
  Minus,
  Plus,
} from "lucide-react";
import {
  createContext,
  memo,
  type ReactNode,
  type RefCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  GroupHeader,
  ListRow,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import {
  bySectionCode,
  collapsedGroupKey,
  groupSectionsByInstructor,
  hasGroupHeaders,
  type InstructorGroup,
  ONLY_FITS_FROM,
  sectionCountSize,
} from "~/core/catalog";
import {
  countFittingSections,
  evaluateFit,
  type FitContext,
  fitLabel,
  sectionFits,
} from "~/core/fit";
import {
  type Course,
  type Meeting,
  type PlanetTerpDept,
  type Section,
  type SectionCode,
  type SectionKey,
  sectionKey,
  type TermId,
  testudoCourseUrl,
} from "~/core/schema";
import {
  canWatchSeats,
  type SeatStatus,
  type SeatsMap,
  seatCounts,
  seatStatus,
} from "~/core/seats";
import { formatDateSpan } from "~/core/time";
import { useSeatWatch } from "~/features/alerts/seat-watches";
import { removeCourse } from "~/features/courses/actions";
import { SeatMeter } from "~/features/courses/seat-meter";
import { switchSection } from "~/features/schedule/actions";
import { track } from "~/lib/analytics";
import { TEXT, TONE_TEXT } from "~/lib/emphasis";
import { useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { Chip } from "~/ui/chip";
import { Collapse } from "~/ui/collapse";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { Kbd } from "~/ui/kbd";
import { OutsideLink } from "~/ui/outside-link";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { hasReviews, InstructorLine, InstructorMeta } from "./reviews";
import { ReviewsPreviewButton } from "./reviews-preview";
import { SeatBell } from "./seat-bell";
import {
  deliveryWords,
  fitTone,
  fitWords,
  meetingKindWords,
  meetingWords,
  saysMeetingKinds,
  sectionNoteParts,
} from "./words";
import { instructorsWrap, meetingsWrap } from "./wrap-together";

// Sections (SPEC §3.4): one list for every course, whether it has one
// section or ninety. One level of grouping, by professor, and only when
// there's more than one; section codes already say which sections go
// together. Every row shows all of its meetings (lecture, discussion, lab),
// its fit and its seats, and an icon button that adds it, switches to it,
// or takes it back out. Full sections can be added: their bell watches for
// a seat. Many sections add "Only fits" and pin the plan's own section on
// top. Rows preview on the calendar when hovered; ↑/↓/↵ there move the same
// highlight.

export interface SectionsProps {
  course: Course;
  termId: TermId;
  /** The plan's section of this course, if placed. */
  placedCode: SectionCode | null;
  /** The course is in the plan (placed or bookmarked). */
  inPlan: boolean;
  /** The open plan's name: "Add 0101 to Plan A". */
  planName: string;
  readOnly: boolean;
  fit: FitContext | null;
  seats: SeatsMap | null;
  planetTerp: PlanetTerpDept | null;
  ptLoading: boolean;
  /** Instructors whose "Reviews" are open. */
  openReviews: ReadonlySet<string>;
  onToggleReviews: (name: string) => void;
  onJumpToGrades: () => void;
  /**
   * The "Sections" heading's level: 3 under the drill-in's h2, 2 on a
   * course's page, right under its h1 (headings go down one at a time).
   */
  level?: 2 | 3;
}

/**
 * What the list's gliding fill goes to: a row whose whole face is its add
 * or switch button. The plan's own section (its fill is its own) and a
 * shared plan's rows (they do nothing on a click) aren't items.
 */
const SECTION_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

/** Seat words' colors: the same as the seat meter's. */
const SEAT_TONE: Record<SeatStatus["level"], string> = {
  open: TONE_TEXT.muted,
  low: TONE_TEXT.warn,
  full: TONE_TEXT.error,
  unknown: TEXT.tertiary,
};

function GradesJump({ onJump }: { onJump: () => void }) {
  return (
    <WithTooltip label="Jump to this course's grades">
      {/* The kit's outline button at the chips' 28px and 14px, beside
          "Only fits": one size in the bar (docs/RULES.md §7). A jump, not
          a toggle, so a button rather than a chip; every jump and menu in
          course details is this button ("Reviews" too). Where the bar is
          narrow (the 320px sidebar beside a classic scrollbar) it's its
          mark alone, and the bar fits (review round 8). */}
      <Button
        variant="outline"
        size="sm"
        onClick={onJump}
        // Its old words, which other tests and habits know it by.
        aria-label="Grades ↓"
        className="@max-[21rem]/sections:px-1.5"
      >
        <span aria-hidden="true" className="@max-[21rem]/sections:hidden">
          Grades
        </span>
        <ArrowDown
          aria-hidden="true"
          className="@max-[21rem]/sections:hidden"
        />
        {/* Alone, a bare arrow read as sort or download: a chart of grades
            says what it jumps to (review round 9). */}
        <ChartColumn
          aria-hidden="true"
          data-icon="grades"
          className="hidden @max-[21rem]/sections:block"
        />
      </Button>
    </WithTooltip>
  );
}

export function Sections(props: SectionsProps) {
  if (props.course.sections.length === 0)
    return (
      // Theses, research and internships: Testudo lists them without sections.
      <PanelNote>
        Testudo lists no sections of {props.course.code} this term. The
        department can tell you how to register for it.
      </PanelNote>
    );
  return <SectionList {...props} />;
}

function SectionList(props: SectionsProps) {
  const { course, fit, placedCode } = props;
  const [onlyFits, setOnlyFits] = useState(false);
  const collapsed = useUi((s) => s.collapsedGroups);
  const toggleGroup = useUi((s) => s.toggleGroup);
  const n = course.sections.length;
  const many = sectionCountSize(n) === "many";
  const fitting = fit ? countFittingSections(fit, course) : null;
  // Core's rule, so the bar, the groups and "Only fits" agree: a section
  // with no set times fits (ARHU338's sections all "Contact the department").
  const fits = (s: Section) => !fit || sectionFits(fit, course, s);
  const visible = (s: Section) => !onlyFits || s.code === placedCode || fits(s);
  const placed = course.sections.find((s) => s.code === placedCode);

  const groups = groupSectionsByInstructor(course);
  const headed = hasGroupHeaders(groups);
  const [meetings, kindsFit] = useMeetingsLayout();
  const [only] = groups;

  return (
    <KindsFit.Provider value={kindsFit}>
      <section
        aria-label="Sections"
        data-testid="sections"
        // Its header's jump keeps to its arrow where the bar is narrow.
        className="@container/sections"
      >
        {/* When the seats are from is on the facts card above (./facts). */}
        <SectionHeader
          sticky
          level={props.level}
          title="Sections"
          count={fitting !== null ? `${fitting} of ${n} fit` : `${n}`}
          right={
            // Chips and their row's jump 4px apart, as chips in a row are
            // (docs/RULES.md §7).
            <span className="flex items-center gap-1">
              {n >= ONLY_FITS_FROM ? (
                <WithTooltip
                  label={
                    onlyFits
                      ? "Show every section"
                      : "Hide sections that don't fit your schedule"
                  }
                >
                  {/* The one chip size, as every chip (docs/RULES.md §7). */}
                  <Chip
                    on={onlyFits}
                    aria-pressed={onlyFits}
                    onClick={() => setOnlyFits(!onlyFits)}
                  >
                    Only fits
                  </Chip>
                </WithTooltip>
              ) : null}
              <GradesJump onJump={props.onJumpToGrades} />
            </span>
          }
        />
        {/* One list for hover, every group's rows and the labels between
          them: the fill glides from row to row (~/ui/glide). A shared
          plan's rows do nothing on a click, so they have none, and keep
          their own preview fill. */}
        <div
          ref={meetings}
          // Every row's meetings laid out one way (`useMeetingsLayout`).
          className={cn("group/meetings", !props.readOnly && GLIDE_GROUP)}
        >
          {props.readOnly ? null : <GlideFill items={SECTION_GLIDE_ITEMS} />}
          {many && placed ? (
            <GroupHeader nested headingLevel={3} title="Your section" />
          ) : null}
          {many && placed ? (
            <ul aria-label="Your section" data-testid="your-section">
              <SectionRow {...props} section={placed} pinned />
            </ul>
          ) : null}
          {!headed && only ? <GroupNote {...props} group={only} /> : null}
          {headed
            ? groups.map((g) => (
                <InstructorGroupRows
                  key={g.name}
                  {...props}
                  group={g}
                  sections={g.sections.filter(visible)}
                  closed={collapsed.includes(collapsedGroupKey(course.code, g))}
                  onToggle={() =>
                    toggleGroup(collapsedGroupKey(course.code, g))
                  }
                  fits={fits}
                />
              ))
            : only
              ? rows(props, only.sections.filter(visible))
              : null}
          {onlyFits && !course.sections.some(visible) ? (
            <PanelNote
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOnlyFits(false)}
                >
                  Show every section
                </Button>
              }
            >
              No section of {course.code} fits your schedule.
            </PanelNote>
          ) : null}
        </div>
      </section>
    </KindsFit.Provider>
  );
}

/** A list, so a screen reader says how many sections there are and can skip past them. */
function rows(props: SectionsProps, sections: readonly Section[]): ReactNode {
  if (sections.length === 0) return null;
  return (
    <ul>
      {[...sections].sort(bySectionCode).map((s) => (
        <SectionRow key={s.code} {...props} section={s} />
      ))}
    </ul>
  );
}

function InstructorGroupRows({
  group,
  sections,
  closed,
  onToggle,
  fits,
  ...props
}: SectionsProps & {
  group: InstructorGroup;
  /** What "Only fits" leaves. */
  sections: readonly Section[];
  closed: boolean;
  onToggle: () => void;
  fits: (s: Section) => boolean;
}) {
  const { course, fit, planetTerp } = props;
  if (sections.length === 0) return null;
  const key = collapsedGroupKey(course.code, group);
  const instructor =
    group.instructors.length === 1 ? (group.instructors[0] ?? null) : null;
  const inGroup = fit ? sections.filter(fits).length : null;
  const reviewsOpen = instructor !== null && props.openReviews.has(instructor);
  return (
    <div data-group={key}>
      <GroupHeader
        nested
        sticky
        open={!closed}
        onToggle={onToggle}
        toggleLabel={`${closed ? "Show" : "Hide"} ${group.name ? `${group.name}'s sections` : "the TBA sections"}`}
        // Two lines where any instructor's facts don't fit beside their
        // name: every header then (`useMeetingsLayout`), never one alone.
        className="h-auto min-h-(--band-height) group-data-[instructors=stacked]/meetings:py-1"
        // The chevron right after the name, on the name's line, beside or
        // over the facts: after them, it sat after "GPA 2.96", centred
        // between the two lines (review round 12).
        title={(chevron) => (
          <span
            data-instructor-title=""
            className="flex min-w-0 items-center gap-x-1.5 group-data-[instructors=stacked]/meetings:flex-col group-data-[instructors=stacked]/meetings:items-start"
          >
            <span data-part="" className="flex shrink-0 items-center gap-1.5">
              {group.name || "Professor TBA"}
              {chevron}
            </span>
            {instructor ? (
              <span data-part="" className="flex shrink-0 font-normal">
                {props.ptLoading ? (
                  // The facts' room while PlanetTerp loads, "★ 4.3 (84) ·
                  // GPA 3.32" wide: every header decides beside or under
                  // its name from the first paint, as it will with them
                  // (review round 10: a header grew to two lines as they
                  // came, pushing the sections down).
                  <span
                    data-instructor-meta=""
                    className="flex h-5 items-center"
                  >
                    <Skeleton className="h-2.5 w-32" />
                  </span>
                ) : (
                  <InstructorMeta
                    name={group.name}
                    course={course}
                    planetTerp={planetTerp}
                  />
                )}
              </span>
            ) : null}
          </span>
        )}
        right={
          <>
            <span className="tnum">
              {inGroup !== null
                ? `${inGroup} of ${sections.length} fit`
                : sections.length}
            </span>
            {instructor &&
            (reviewsOpen || hasReviews(planetTerp, instructor)) ? (
              <ReviewsButton {...props} name={instructor} open={reviewsOpen} />
            ) : null}
          </>
        }
      />
      <Collapse open={!closed} speed="slow">
        {rows(props, sections)}
      </Collapse>
    </div>
  );
}

/**
 * One professor (or nobody named yet): no group header, just who teaches,
 * with their rating, GPA and "Reviews" (UX review §3.5).
 */
function GroupNote({
  group,
  ...props
}: SectionsProps & { group: InstructorGroup }) {
  const one = group.instructors.length === 1 ? group.name : null;
  const open = one !== null && props.openReviews.has(one);
  return (
    <div
      data-instructor-line=""
      className="mx-2 flex min-h-9 items-center gap-2 px-2 py-1 text-xs text-muted"
    >
      {group.name ? (
        <InstructorLine
          name={group.name}
          course={props.course}
          planetTerp={props.planetTerp}
        />
      ) : (
        "Testudo hasn't named a professor for these sections yet."
      )}
      {one && (open || hasReviews(props.planetTerp, one)) ? (
        <span className="ml-auto shrink-0">
          <ReviewsButton {...props} name={one} open={open} />
        </span>
      ) : null}
    </div>
  );
}

/**
 * "Reviews", with Reviews' mark: a preview of what students say, over the
 * list (a sheet on a phone), and the way to all of it (./reviews-preview).
 */
function ReviewsButton({
  name,
  open,
  ...props
}: SectionsProps & { name: string; open: boolean }) {
  return (
    <ReviewsPreviewButton
      name={name}
      course={props.course}
      planetTerp={props.planetTerp}
      loading={props.ptLoading}
      open={open}
      onOpenChange={(next) => {
        if (next === open) return;
        if (next) track("course_details_tab", { tab: "instructors" });
        props.onToggleReviews(name);
      }}
    />
  );
}

function useWatchable(
  termId: TermId,
  key: SectionKey,
  readOnly: boolean,
  counts: ReturnType<typeof seatCounts>,
): { bell: boolean; watching: boolean } {
  const watching = useSeatWatch(termId, key).kind === "watching";
  // A watched section keeps its bell after seats open up, so "Watching"
  // stays visible where it was set.
  return { bell: !readOnly && (canWatchSeats(counts) || watching), watching };
}

/**
 * Every section's meetings in a list lay out one way (docs/RULES.md §12):
 * when one line's room wouldn't fit beside its time, in any row, every
 * line's room goes under its time, in every row. Decided for the whole list
 * (`data-meetings` on it), never row by row: 0211 inline beside 0231
 * stacked made rows of two heights at 320px (review round 7). Measured
 * again whenever the list's size changes, either way: as the sidebar
 * widens, rows go back inline.
 */
function useMeetingsLayout(): [RefCallback<HTMLElement>, boolean] {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [kindsFit, setKindsFit] = useState(true);
  useLayoutEffect(() => {
    if (!box) return;
    const watched = new Set<Element>();
    let watch: ResizeObserver | null = null;
    const measure = () => {
      setKindsFit(
        kindsFitBeside(
          box.querySelectorAll<HTMLElement>("[data-meeting-lines]"),
        ),
      );
      box.setAttribute(
        "data-meetings",
        meetingsWrap(box.querySelectorAll<HTMLElement>("[data-meeting-lines]"))
          ? "stacked"
          : "inline",
      );
      box.setAttribute(
        "data-instructors",
        instructorsWrap(
          box.querySelectorAll<HTMLElement>("[data-instructor-title]"),
        )
          ? "stacked"
          : "inline",
      );
      // Every part's own width too: the words widen when the web font
      // arrives without the list changing size, which left one row
      // wrapping on its own beside whole ones (CI, review round 7).
      for (const part of box.querySelectorAll("[data-part]"))
        if (!watched.has(part)) {
          watched.add(part);
          watch?.observe(part);
        }
    };
    if (typeof ResizeObserver !== "undefined") {
      // Its width follows the sidebar's; its height, rows coming and going.
      watch = new ResizeObserver(measure);
      watch.observe(box);
    }
    measure();
    // Words coming in (a rating in its skeleton's place) are laid out
    // before the resize they cause is reported: a new layout from inside
    // that report resizes the list again, which is an error on the page.
    const changes =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(measure);
    changes?.observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.addEventListener("loadingdone", measure);
    void fonts?.ready.then(measure);
    return () => {
      watch?.disconnect();
      changes?.disconnect();
      fonts?.removeEventListener("loadingdone", measure);
    };
  }, [box]);
  return [setBox, kindsFit];
}

/**
 * A meeting's kind, as its whole word, in a column this wide (`w-17`):
 * "Discussion" at 12px, the longest, with room to spare.
 */
const KIND_WIDTH = 68;

/**
 * Whether every row's lines hold the kind's whole word before the time:
 * never "Dis" or any piece of a word (owner, review round 15), so where
 * one line can't, no line says it (RULES §12), and the row's name and the
 * section's details still do. Decided from the times alone, so saying or
 * dropping the kinds never changes the answer.
 */
function kindsFitBeside(boxes: Iterable<HTMLElement>): boolean {
  for (const box of boxes) {
    const style = getComputedStyle(box);
    const width =
      box.clientWidth -
      (Number.parseFloat(style.paddingLeft) || 0) -
      (Number.parseFloat(style.paddingRight) || 0);
    if (width <= 0) continue;
    for (const line of box.querySelectorAll<HTMLElement>("[data-line]")) {
      const time = line.querySelector("[data-time]");
      if (!time) continue;
      const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
      if (KIND_WIDTH + gap + time.getBoundingClientRect().width > width - 1)
        return false;
    }
  }
  return true;
}

/** Whether section rows may say their meetings' kinds (`kindsFitBeside`). */
const KindsFit = createContext(true);

/**
 * A section's meetings, one to a line: "Lecture  MWF 10–10:50am  IRB 0324",
 * with the room under the time when the list says so (`useMeetingsLayout`).
 */
function MeetingLines({
  meetings,
  kind,
}: {
  meetings: readonly Meeting[];
  /** Say "Lecture", "Discussion", "Lab" before the time (`saysMeetingKinds`, `kindsFitBeside`). */
  kind: boolean;
}) {
  return (
    <div data-meeting-lines="">
      {meetings.map((m, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a section's meetings keep their order
        <MeetingLine key={i} meeting={m} kind={kind} />
      ))}
    </div>
  );
}

/** One meeting: its kind, its time, then its room (under the time when stacked). */
function MeetingLine({ meeting, kind }: { meeting: Meeting; kind: boolean }) {
  const when = meetingWords(meeting, { kind: false, place: false });
  const place = meeting.online
    ? meeting.timed
      ? "Online"
      : ""
    : [meeting.building, meeting.room].filter(Boolean).join(" ");
  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-1.5",
        // Stacked under a kind: two columns, the room on the next line in
        // the time's column, so it starts under the time, not the kind.
        kind &&
          "group-data-[meetings=stacked]/meetings:grid group-data-[meetings=stacked]/meetings:grid-cols-[auto_minmax(0,1fr)]",
      )}
      data-line=""
    >
      {kind ? (
        <span
          className="w-17 shrink-0 whitespace-nowrap text-muted text-xs"
          data-part=""
          data-kind=""
        >
          {meetingKindWords(meeting.kind).long}
        </span>
      ) : null}
      {/* Each part measured by its words, an inline span: a grid's cell
          stretches to its column, and measured so, a stacked line never
          fit again as the sidebar widened (review round 7). */}
      <span className="tnum shrink-0">
        <span data-part="" data-time="">
          {when}
        </span>
      </span>
      {place ? (
        <span
          className={cn(
            "min-w-0 text-muted",
            // Under the time (stacked), not the kind.
            kind
              ? "group-data-[meetings=stacked]/meetings:col-start-2"
              : "group-data-[meetings=stacked]/meetings:basis-full",
          )}
        >
          <span data-part="">{place}</span>
        </span>
      ) : null}
    </span>
  );
}

const SectionRow = memo(function SectionRow({
  section,
  pinned = false,
  course,
  termId,
  placedCode,
  planName,
  readOnly,
  fit,
  seats,
}: SectionsProps & {
  section: Section;
  /** The copy under "Your section": it doesn't scroll itself into view. */
  pinned?: boolean;
}) {
  const key = sectionKey(course.code, section.code);
  const previewed = useUi((s) => s.previewSection === key);
  const setPreview = useUi((s) => s.setPreviewSection);
  const ref = useRef<HTMLDivElement>(null);
  const current = section.code === placedCode;
  const counts = seatCounts(seats, key);
  const { bell } = useWatchable(termId, key, readOnly, counts);
  const delivery = deliveryWords(section.delivery);
  const says = useMemo(() => saysMeetingKinds(course), [course]);
  const kindsFit = useContext(KindsFit);
  const kinds = says && kindsFit;
  const notes = sectionNoteParts(section.notes, section.restriction);
  const dates = section.dates ? formatDateSpan(section.dates) : null;

  // ↑/↓ on the calendar move the preview; keep its row in view. Not when
  // the pointer previewed it: that row is in view already, and a scroll
  // call would stop a smooth scroll that slid it under a still pointer
  // ("Grades ↓" stopped short of the grades).
  const pointerOn = useRef(false);
  // The whole row adds or switches to it (its button covers the row), so
  // it's the list's hover item, and the gliding fill is its hover and its
  // preview (~/ui/glide).
  const wholeRow = !readOnly && !current;
  useEffect(() => {
    if (previewed && !pinned && !pointerOn.current)
      ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [previewed, pinned]);

  return (
    <ListRow
      ref={ref}
      as="li"
      {...(pinned
        ? { "data-pinned-section": section.code }
        : { "data-section": section.code })}
      aria-current={current ? "true" : undefined}
      data-row-target={wholeRow ? "" : undefined}
      // Two or more lines: the multi-line corner (docs/RULES.md §3).
      align="start"
      className={cn("group/row gap-2", wholeRow && "relative")}
      state={previewed ? "previewed" : current ? "current" : undefined}
      // No `choice` check: the plan's section says so with its own button's
      // check, one check in the same column as every other row's button.
      onPointerEnter={() => {
        pointerOn.current = true;
        setPreview(current ? null : key);
      }}
      onPointerLeave={() => {
        pointerOn.current = false;
        if (useUi.getState().previewSection === key) setPreview(null);
      }}
      lead={
        // The primary words: the plan's own section's code in ink at
        // medium weight, every other row's muted and regular, hovered or
        // not, as the rail's tabs (docs/RULES.md §8). Weight alone barely
        // shows in a four-digit mono code, so a hovered row read as the
        // placed one, told apart only by the check (review rounds 17 and
        // 20). In a fixed 36px box, so the weight moves nothing.
        <span
          data-section-code=""
          className={cn(
            "block w-9 ident text-sm leading-5",
            current ? "font-medium text-fg" : "font-normal text-muted",
          )}
        >
          {section.code}
        </span>
      }
    >
      {/* No tooltip: it would only repeat the row (docs/RULES.md §7).
          Regular weight, placed or not: the row's medium words would
          rewrap its lines as it's picked (docs/RULES.md §1). */}
      {/* A grid: its meetings in the first column with its buttons beside
          them (placed top right, last in reading and Tab order, after the
          section's own words), and every line under them across both
          columns, its seats and "In Plan A" at the row's whole width: in a
          column of their own they left those lines 183px at the 320px
          sidebar, and "In Engineering heavy option (copy)" took two
          (review round 16). */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 font-normal text-xs leading-5">
        <div className="col-start-1 row-start-1 min-w-0">
          {section.meetings.length === 0 ? (
            <span className="text-muted">Contact the department for times</span>
          ) : (
            <MeetingLines meetings={section.meetings} kind={kinds} />
          )}
        </div>
        <div className="col-span-2 min-w-0 font-normal">
          <SectionMeta
            course={course}
            section={section}
            fit={fit}
            current={current}
            planName={planName}
            readOnly={readOnly}
            seats={seats}
            sectionKey={key}
            extras={[delivery, dates]}
          />
        </div>
        {/* Testudo's notes, whole: who can register (amber, as before),
              then the rest, which can be all that tells two sections apart
              ("based on the Android platform"). */}
        {notes.restriction || notes.other || notes.more ? (
          <p
            className="col-span-2 mt-0.5 text-xs leading-4"
            data-testid={`section-notes-${key}`}
          >
            {notes.restriction ? (
              <span className="text-warn">{notes.restriction}</span>
            ) : null}
            {notes.other ? (
              <span className="text-muted">
                {notes.restriction ? " " : ""}
                {notes.other}
              </span>
            ) : null}
            {notes.more ? (
              <>
                {notes.restriction || notes.other ? " " : ""}
                <OutsideLink
                  href={testudoCourseUrl(termId, course.code)}
                  // Above the row's cover: a link of its own.
                  className="relative z-10 text-muted underline underline-offset-2 hover:text-fg"
                >
                  More on Testudo
                </OutsideLink>
              </>
            ) : null}
          </p>
        ) : null}
        <span
          data-section-trail=""
          className="col-start-2 row-start-1 self-start"
        >
          <span className="flex items-center gap-0.5">
            {bell ? (
              // Above the row's cover: the bell is its own button.
              <span className="relative z-10">
                <SeatBell
                  termId={termId}
                  sectionKey={key}
                  compact
                  full={counts?.open === 0}
                />
              </span>
            ) : null}
            {readOnly ? null : (
              // ↵ takes the previewed row (the calendar's keys) or presses
              // the focused button: shown then, in room the row always keeps,
              // so showing it moves nothing (docs/RULES.md §1). Not on the
              // plan's own section, where ↵ would take it out.
              <Kbd
                aria-hidden="true"
                data-row-enter=""
                className={cn(
                  "transition-opacity duration-(--dur-quick)",
                  current
                    ? "invisible"
                    : previewed
                      ? "opacity-100"
                      : "opacity-0 group-focus-within/row:opacity-100",
                )}
              >
                ↵
              </Kbd>
            )}
            {readOnly ? null : (
              <RowAction
                course={course}
                section={section}
                placedCode={placedCode}
                planName={planName}
                cover={wholeRow}
              />
            )}
          </span>
        </span>
      </div>
    </ListRow>
  );
});

/** The meta line's classes: the same placed or not (RULES §1). */
export const SECTION_META = "text-pretty font-normal text-xs leading-4";

/**
 * Under a section's meetings: its seats, delivery and dates, then its fit
 * on a line of its own. Wraps when the row is narrow, never cuts the seats
 * short (docs/RULES.md §12). Placing the section turns its fit ("Fits",
 * "Overlaps CMSC330") into "In Plan A", in a slot as wide as the widest of
 * the two, so the change never rewraps the line or resizes the row (RULES §1).
 */
export function SectionMeta({
  course,
  section,
  fit,
  current,
  planName,
  readOnly,
  seats,
  sectionKey: key,
  extras,
}: {
  course: Course;
  section: Section;
  fit: FitContext | null;
  /** The plan's own section. */
  current: boolean;
  planName: string;
  readOnly: boolean;
  seats: SeatsMap | null;
  sectionKey: SectionKey;
  /** Delivery and dates, when there are any. */
  extras: readonly (string | null | undefined)[];
}) {
  const label = fit ? fitLabel(fit, course, section) : null;
  const status = seatStatus(seatCounts(seats, key));
  // Its fit as it would be if it weren't the plan's (the rest of the plan
  // only), and "In Plan A": every face the slot can show, placed or not.
  const own = fit ? evaluateFit(fit, course, section) : null;
  const faces = [
    own ? fitWords(own) : null,
    // A row you can place, beside its fit: never room held for nothing.
    current || (own && !readOnly) ? `In ${planName}` : null,
  ].filter((w): w is string => w !== null);
  const shown =
    label && label.kind !== "in-plan" ? (
      <span className={TONE_TEXT[fitTone(label)]}>{fitWords(label)}</span>
    ) : current ? (
      <span>In {planName}</span>
    ) : null;
  return (
    <>
      <div className={SECTION_META} data-section-meta="">
        <WithTooltip label={<SeatMeter seats={seats} sectionKey={key} />}>
          <span className={SEAT_TONE[status.level]}>{status.words}</span>
        </WithTooltip>
        {extras.filter(Boolean).map((w) => (
          <span key={w} className="text-muted">
            {" · "}
            {w}
          </span>
        ))}
      </div>
      {faces.length > 0 ? (
        // Its own line, after the seats: the fit is never a line's tail
        // that wraps to start the next one with a "· " (review round 6).
        // A slot as wide as its widest face, so placing the section never
        // rewraps it or resizes the row (RULES §1).
        <div className={SECTION_META} data-section-status="">
          <span className="inline-grid align-top" data-status-slot="">
            {faces.map((w) => (
              <span
                key={w}
                aria-hidden="true"
                className="invisible col-start-1 row-start-1"
              >
                {w}
              </span>
            ))}
            <span className="col-start-1 row-start-1">{shown}</span>
          </span>
        </div>
      ) : null}
    </>
  );
}

/**
 * The row's one button, an icon (SPEC §3.4: you add a section, not a
 * course): plus adds it, arrows switch to it from the plan's other section,
 * and a check (a minus on hover) takes the plan's own section back out.
 * Full sections are addable like any other; Problems then offers the watch.
 */
function RowAction({
  course,
  section,
  placedCode,
  planName,
  cover,
}: {
  course: Course;
  section: Section;
  placedCode: SectionCode | null;
  planName: string;
  /**
   * Covers its row, so a click anywhere on the row presses it. Positioned
   * by the row, and with no press nudge: a nudge would shrink the cover to
   * the button mid-click and lose the click.
   */
  cover: boolean;
}) {
  const code = section.code;
  const kind = code === placedCode ? "remove" : placedCode ? "switch" : "add";
  const words =
    kind === "remove"
      ? `Remove ${code} from ${planName}`
      : kind === "switch"
        ? `Switch to ${code} (replaces ${placedCode})`
        : `Add ${course.code} ${code} to ${planName}`;
  const aria =
    kind === "remove"
      ? `Remove ${code} from ${planName}`
      : kind === "switch"
        ? `Switch to ${code}`
        : `Add ${code}`;
  return (
    <WithTooltip
      // What it does, not the row again (docs/RULES.md §7); beside the
      // button, over its own row, never the row above. A button that covers
      // its row shows it to the keyboard only: under the pointer it would
      // sit over the row's times, and the row's ↵ says the rest.
      // One line in the 320px sidebar, so it fits under its row clear of
      // the next row's button (review round 9).
      label={`${words}${kind === "remove" ? ". You can undo this." : ""}`}
      side="left"
      hover={!cover}
    >
      <Button
        variant={kind === "remove" ? "default" : "outline"}
        size="icon-sm"
        aria-label={aria}
        data-row-action={kind}
        className={cn(
          "group/action",
          cover &&
            "static before:absolute before:inset-0 active:not-aria-[haspopup]:translate-none",
        )}
        onClick={() =>
          kind === "remove"
            ? removeCourse(course.code, "details")
            : switchSection(course.code, code, "list")
        }
      >
        {kind === "remove" ? (
          <>
            <Check
              aria-hidden="true"
              className="group-hover/action:hidden group-focus-visible/action:hidden"
            />
            <Minus
              aria-hidden="true"
              className="hidden group-hover/action:block group-focus-visible/action:block"
            />
          </>
        ) : kind === "switch" ? (
          <ArrowRightLeft aria-hidden="true" />
        ) : (
          <Plus aria-hidden="true" />
        )}
      </Button>
    </WithTooltip>
  );
}
