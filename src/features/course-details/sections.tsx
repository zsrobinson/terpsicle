import { cn } from "cn";
import {
  ArrowDown,
  ArrowRightLeft,
  ChartColumn,
  Check,
  Copy,
  Minus,
  Plus,
} from "lucide-react";
import {
  cloneElement,
  createContext,
  memo,
  type ReactNode,
  type RefCallback,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { EasternMark } from "~/components/eastern-mark";
import { lazySurface } from "~/components/lazy-surface";
import {
  GroupHeader,
  ListRow,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { pinnedTop } from "~/components/workbench/clear-of-toast";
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
  sectionFits,
} from "~/core/fit";
import {
  type Course,
  type CourseCode,
  type Meeting,
  type PlanetTerpDept,
  type Section,
  type SectionCode,
  type SectionKey,
  sectionKey,
  type TermId,
  testudoCourseUrl,
} from "~/core/schema";
import { type SeatsMap, seatCounts } from "~/core/seats";
import { formatDateSpan, TESTUDO_NO_TIMES } from "~/core/time";
import { useWatchable } from "~/features/alerts/use-watchable";
import { WatchingMark } from "~/features/alerts/watching-mark";
import { removeCourse } from "~/features/courses/actions";
import { copySectionNumber } from "~/features/courses/copy-section";
import { SeatMeter } from "~/features/courses/seat-meter";
import { switchSection } from "~/features/schedule/actions";
import {
  COARSE_POINTER,
  MOBILE_QUERY,
  useIsMobile,
  useMediaQuery,
} from "~/hooks/use-media-query";
import { track } from "~/lib/analytics";
import { focusOnceDrawn } from "~/lib/focus-once-drawn";
import { useUi } from "~/state/ui-store";
import { Button } from "~/ui/button";
import { Chip } from "~/ui/chip";
import { Collapse } from "~/ui/collapse";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ROW_COVER, ROW_REVEAL, RowList } from "~/ui/list-row";
import { OutsideLink } from "~/ui/outside-link";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { FitProblem, isFitProblem } from "./fit-problem";
import { InstructorMeta } from "./reviews";
import { ReviewsPreviewButton } from "./reviews-preview";
import { SeatBell } from "./seat-bell";
import { SeatWords } from "./seat-words";
import type { SectionSheetProps } from "./section-sheet";
import {
  deliveryWords,
  meetingKindWords,
  meetingWords,
  saysMeetingKinds,
  sectionNoteParts,
} from "./words";
import { meetingsWrap } from "./wrap-together";

// Sections (SPEC §3.4): one list for every course, grouped by instructor. The
// whole row adds or switches to its section, full or not; the plan's own has a
// check, which takes it back out. On a touch screen that's the row's button,
// and a tap on the row opens the rest of its actions (./section-sheet). Many
// sections add "Only fits" and pin the plan's own on top. Rows preview on the
// calendar when hovered; ↑/↓/↵ there move the same highlight.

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
  /** How many rows are drawn so far (`CourseDetails`' batches). */
  drawn: number;
}

/**
 * What the list's gliding fill goes to: a row whose whole face is its add
 * or switch button. The plan's own section (its fill is its own) and a
 * shared plan's rows (they do nothing on a click) aren't items.
 */
const SECTION_GLIDE_ITEMS = "[data-glide-item][data-row-target]";

function GradesJump({ onJump }: { onJump: () => void }) {
  return (
    <WithTooltip label="Jump to this course's grades" wordless>
      <Button
        variant="ghost"
        size="sm"
        onClick={onJump}
        aria-label="Grades ↓"
        // Its words end on the panel's edge. Where the bar is narrow (the
        // 320px sidebar) it's a chart alone: a bare arrow reads as sort.
        className="-mr-2 px-2 text-muted"
      >
        <span aria-hidden="true" className="@max-[21rem]/sections:hidden">
          Grades
        </span>
        <ArrowDown
          aria-hidden="true"
          className="@max-[21rem]/sections:hidden"
        />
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

/** How many of the longest lines stand in for the rows still to come. */
const LONGEST = 6;

/**
 * The course's longest meetings, for the first rows to be laid out with
 * (`useMeetingsLayout`): the list's layout is every row's, so a long room in a
 * row that isn't drawn yet counts from the start.
 */
function longestMeetings(course: Course): Meeting[] {
  const length = (m: Meeting) => meetingWhen(m).length + meetingPlace(m).length;
  return course.sections
    .flatMap((s) => s.meetings)
    .sort((a, b) => length(b) - length(a))
    .slice(0, LONGEST);
}

function SectionList(props: SectionsProps) {
  const { course, fit, placedCode, drawn } = props;
  const more = drawn < course.sections.length;
  const toCome = useMemo(
    () => (more ? longestMeetings(course) : null),
    [more, course],
  );
  const [onlyFits, setOnlyFits] = useState(false);
  const collapsed = useUi((s) => s.collapsedGroups);
  const toggleGroup = useUi((s) => s.toggleGroup);
  const n = course.sections.length;
  const many = sectionCountSize(n) === "many";
  const fitting = fit ? countFittingSections(fit, course) : null;
  // Core's rule, so the bar, the groups and "Only fits" agree: a section
  // with no set times fits (ARHU338's sections all "Contact department…").
  const fits = (s: Section) => !fit || sectionFits(fit, course, s);
  const visible = (s: Section) => !onlyFits || s.code === placedCode || fits(s);
  const placed = course.sections.find((s) => s.code === placedCode);

  const groups = groupSectionsByInstructor(course);
  const headed = hasGroupHeaders(groups);
  const [meetings, kindsFit] = useMeetingsLayout();
  // With Undo at the foot of a short drawer, pinning both bands leaves
  // less than a row. Keep the instructor, let the controls scroll away.
  const short = useMediaQuery(`${MOBILE_QUERY} and (max-height: 740px)`);
  const snap = useUi((s) => s.drawerSnap);
  const list = useRef<HTMLElement>(null);
  const last = useRef(placedCode);
  const pending = useRef(false);
  useLayoutEffect(() => {
    const el = list.current;
    if (last.current !== placedCode) {
      last.current = placedCode;
      pending.current =
        !!placedCode &&
        !!el?.closest("[data-workbench-drawer]") &&
        (snap === "peek" || !el.contains(document.activeElement));
    }
    // The week can pick a section long before the drawer rises or a long
    // course has drawn that instructor. The message may have expired by then.
    if (!el || !pending.current || snap === "peek" || !placed) return;
    const group = groups.find((g) => g.sections.includes(placed));
    if (group) {
      const key = collapsedGroupKey(course.code, group);
      if (collapsed.includes(key)) {
        toggleGroup(key);
        return;
      }
    }
    const row = el.querySelector('[data-section][aria-current="true"]');
    const scroller = el.closest<HTMLElement>("[data-panel-body]");
    if (!row || !scroller) return;
    scroller.scrollTop +=
      row.getBoundingClientRect().top - pinnedTop(scroller, row);
    pending.current = false;
  });
  const [only] = groups;
  // Rows left to draw, group by group down the list. A closed group's cost
  // nothing, and its header comes once everything over it is there.
  let left = drawn;
  let lines = toCome;
  const take = (group: InstructorGroup, closed = false) => {
    const sections = group.sections.filter(visible).sort(bySectionCode);
    const rows = closed && left > 0 ? sections : sections.slice(0, left);
    const lead = !closed && rows.length > 0 ? lines : null;
    if (lead) lines = null;
    if (!closed) left -= rows.length;
    return { count: sections.length, rows, toCome: lead };
  };

  return (
    <KindsFit.Provider value={kindsFit}>
      <section
        ref={list}
        aria-label="Sections"
        aria-busy={more || undefined}
        data-testid="sections"
        className="@container/sections"
      >
        <SectionHeader
          sticky={!short}
          title="Sections"
          count={fitting !== null ? `${fitting} of ${n} fit` : `${n}`}
          right={
            <span className="flex items-center gap-1">
              {n >= ONLY_FITS_FROM ? (
                <WithTooltip
                  label={
                    onlyFits
                      ? "Show every section"
                      : "Hide sections that don't fit your schedule"
                  }
                >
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
            ? groups.map((g) => {
                const key = collapsedGroupKey(course.code, g);
                const closed = collapsed.includes(key);
                return (
                  <InstructorGroupRows
                    key={g.name}
                    {...props}
                    short={short}
                    group={g}
                    {...take(g, closed)}
                    closed={closed}
                    onToggle={() => toggleGroup(key)}
                  />
                );
              })
            : only
              ? sectionRows(props, take(only))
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

/** A group's rows drawn so far (`useRowsDrawn`). */
type DrawnRows = {
  readonly rows: readonly Section[];
  /** On the list's first row: `longestMeetings` of the ones to come. */
  readonly toCome: readonly Meeting[] | null;
};

/** A list, so a screen reader says how many sections there are and can skip past them. */
function sectionRows(
  props: SectionsProps,
  { rows, toCome }: DrawnRows,
): ReactNode {
  if (rows.length === 0) return null;
  return (
    <RowList as="ul" divided glide={false}>
      {rows.map((s, i) => (
        <SectionRow
          key={s.code}
          {...props}
          section={s}
          toCome={i === 0 ? toCome : null}
        />
      ))}
    </RowList>
  );
}

function InstructorGroupRows({
  short,
  group,
  count: n,
  rows,
  toCome,
  closed,
  onToggle,
  ...props
}: SectionsProps &
  DrawnRows & {
    short: boolean;
    group: InstructorGroup;
    /** How many sections "Only fits" leaves. */
    count: number;
    closed: boolean;
    onToggle: () => void;
  }) {
  // A group whose rows are all still to come comes with them.
  if (rows.length === 0) return null;
  return (
    <div
      data-group={collapsedGroupKey(props.course.code, group)}
      className="not-first:mt-3"
    >
      {/* The name alone sticks; what's said of them scrolls with the rows. */}
      <GroupHeader
        nested
        sticky
        // Its words are the toggle, so its tooltip has room beside them.
        className={cn("[&>[data-group-toggle]]:flex-initial", short && "top-0")}
        open={!closed}
        onToggle={onToggle}
        toggleLabel={`${closed ? "Show" : "Hide"} ${group.name ? `${group.name}'s sections` : "the TBA sections"}`}
        title={
          <span className="font-medium text-fg text-sm">
            {group.name || "Professor TBA"}
          </span>
        }
        right={
          closed ? (
            <span className="tnum">
              {n} {n === 1 ? "section" : "sections"}
            </span>
          ) : null
        }
      />
      <InstructorFacts group={group} {...props} />
      <Collapse open={!closed} speed="slow">
        {sectionRows(props, { rows, toCome })}
      </Collapse>
    </div>
  );
}

/** One instructor (or nobody named yet): the same lines, with nothing to collapse. */
function GroupNote({
  group,
  ...props
}: SectionsProps & { group: InstructorGroup }) {
  return (
    <div data-instructor-line="" className="pt-1">
      {group.name ? (
        <p className="px-4 font-medium text-sm">{group.name}</p>
      ) : (
        <p className="px-4 pb-1 text-muted text-xs">
          Testudo hasn't named a professor for these sections yet.
        </p>
      )}
      <InstructorFacts group={group} {...props} />
    </div>
  );
}

/**
 * Under an instructor's name: their rating, their reviews, which open a
 * preview (./reviews-preview), and their GPA in this course. One line for
 * every instructor, from the first paint, so the rows under it never move.
 */
function InstructorFacts({
  group,
  ...props
}: SectionsProps & { group: InstructorGroup }) {
  const name = group.instructors.length === 1 ? group.instructors[0] : null;
  if (!name) return null;
  const open = props.openReviews.has(name);
  return (
    <div className="flex h-6 items-center px-4 pb-2 text-muted text-xs">
      {/* An open preview keeps its trigger while its file loads again. */}
      {props.ptLoading && !open ? (
        <Skeleton className="h-2.5 w-36" />
      ) : (
        <InstructorMeta
          name={name}
          course={props.course}
          planetTerp={props.planetTerp}
          reviews={(words) => (
            <ReviewsPreviewButton
              name={name}
              words={words}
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
          )}
        />
      )}
    </div>
  );
}

/**
 * Every section's meetings in a list lay out one way (docs/RULES.md §12): when
 * one line's room wouldn't fit beside its time, in any row, every line's room
 * goes under its time, in every row (`data-meetings` on the list). Measured
 * again whenever the list's size changes, so rows go back inline as the sidebar
 * widens. The ref measures as the list arrives: keeping the list in state to
 * measure in an effect drew every row a second time.
 */
function useMeetingsLayout(): [RefCallback<HTMLElement>, boolean] {
  const [kindsFit, setKindsFit] = useState(true);
  const ref = useCallback((box: HTMLElement | null) => {
    if (!box) return;
    const watched = new Set<Element>();
    let watch: ResizeObserver | null = null;
    const measure = () => {
      const lines = box.querySelectorAll<HTMLElement>("[data-meeting-lines]");
      // Both read before the write, which would have the page laid out again.
      const stacked = meetingsWrap(lines);
      const fit = stacked || !meetingsWrap(lines, KIND_WIDTH);
      box.setAttribute("data-meetings", stacked ? "stacked" : "inline");
      setKindsFit(fit);
      // Every part's own width too: the words widen when the web font
      // arrives without the list changing size, which left one row
      // wrapping on its own beside whole ones (CI).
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
  }, []);
  return [ref, kindsFit];
}

/** "Discussion" at 12px, the longest kind, with room to spare. */
const KIND_WIDTH = 68;

/** Whether every row's lines have room for their meetings' kinds, whole. */
const KindsFit = createContext(true);

/** "Tu 2–2:50pm". */
const meetingWhen = (meeting: Meeting) =>
  meetingWords(meeting, { kind: false, place: false });

/** "ESJ 2101", "Online", or nothing. */
const meetingPlace = (meeting: Meeting) =>
  meeting.online
    ? meeting.timed
      ? "Online"
      : ""
    : [meeting.building, meeting.room].filter(Boolean).join(" ");

/**
 * One meeting: "Tu 2–2:50pm  ESJ 2101  Discussion", its room (and kind)
 * under its time when the list says so (`useMeetingsLayout`).
 */
function MeetingLine({ meeting, kind }: { meeting: Meeting; kind: boolean }) {
  const when = meetingWhen(meeting);
  const place = meetingPlace(meeting);
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2" data-line="">
      {/* Each part measured by its words, an inline span. */}
      <span className="tnum shrink-0">
        <span data-part="" data-time="">
          {when}
          {meeting.timed ? <EasternMark /> : null}
        </span>
      </span>
      {place || kind ? (
        <span className="flex min-w-0 items-baseline gap-x-2 text-muted group-data-[meetings=stacked]/meetings:basis-full">
          {place ? <span data-part="">{place}</span> : null}
          {kind ? (
            <span className="text-xs" data-kind="">
              {meetingKindWords(meeting.kind).long}
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** A touch screen's row actions, loaded with the first tap. */
const SectionSheet = lazySurface(
  () => import("./section-sheet").then((m) => m.SectionSheet),
  "That section's menu",
  // The row keeps its button while the code comes, and to ask again.
  function Without({ trigger, open, onOpenChange }: SectionSheetProps) {
    return cloneElement(trigger, {
      "aria-haspopup": useIsMobile() ? "dialog" : "menu",
      "aria-expanded": open,
      onClick: () => onOpenChange(true),
    });
  },
);

const SectionRow = memo(function SectionRow({
  section,
  pinned = false,
  toCome = null,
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
  /** Lines of rows not drawn yet, measured with this one's and never seen. */
  toCome?: readonly Meeting[] | null;
}) {
  const key = sectionKey(course.code, section.code);
  const previewed = useUi((s) => s.previewSection === key);
  const setPreview = useUi((s) => s.setPreviewSection);
  const ref = useRef<HTMLDivElement>(null);
  const current = section.code === placedCode;
  const counts = seatCounts(seats, key);
  const { bell, watching } = useWatchable(termId, key, readOnly, counts);
  const delivery = deliveryWords(section.delivery);
  const says = useMemo(() => saysMeetingKinds(course), [course]);
  const kindsFit = useContext(KindsFit);
  const kinds = says && kindsFit;
  const notes = sectionNoteParts(section.notes, section.restriction);
  const dates = section.dates ? formatDateSpan(section.dates) : null;

  // The whole row adds or switches to it (its button covers the row), so
  // it's the list's hover item, and the gliding fill is its hover and its
  // preview (~/ui/glide).
  const touch = useMediaQuery(COARSE_POINTER);
  const wholeRow = !readOnly && !current && !touch;
  // ↑/↓ on the calendar move the preview; keep its row in view. Not when a
  // pointer previewed it. On the row, it's in view already, and a scroll call
  // would stop a smooth scroll that slid it under a still pointer ("Grades ↓"
  // stopped short of the grades). On the week, it may only be passing over a
  // section on its way somewhere, and the panel would lose the reader's place.
  useEffect(() => {
    if (previewed && !pinned && !useUi.getState().previewByPointer)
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
      align="start"
      className="gap-2"
      state={previewed ? "previewed" : current ? "current" : undefined}
      onPointerEnter={() => {
        setPreview(current ? null : key, true);
      }}
      onPointerLeave={() => {
        if (useUi.getState().previewSection === key) setPreview(null);
      }}
      lead={
        // The plan's own in ink at medium weight, every other muted and
        // regular, hovered or not. In a fixed box, so the weight moves nothing.
        <span className="block w-9">
          <span
            data-section-code=""
            className={cn(
              "block ident text-sm",
              current ? "font-medium text-fg" : "font-normal text-muted",
            )}
          >
            {section.code}
          </span>
          {touch ? null : (
            <CopyNumber courseCode={course.code} code={section.code} />
          )}
        </span>
      }
    >
      {touch ? (
        <TouchActions
          course={course}
          section={section}
          placedCode={placedCode}
          planName={planName}
          readOnly={readOnly}
          termId={termId}
          bell={bell}
          full={counts?.open === 0}
        />
      ) : null}
      <div className="font-normal text-sm">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1" data-meeting-lines="">
            {section.meetings.length === 0 ? (
              <span className="text-muted">{TESTUDO_NO_TIMES}</span>
            ) : (
              section.meetings.map((m, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a section's meetings keep their order
                <MeetingLine key={i} meeting={m} kind={kinds} />
              ))
            )}
            {toCome ? (
              <div aria-hidden="true" className="invisible h-0 overflow-hidden">
                {toCome.map((m, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: never reordered
                  <MeetingLine key={i} meeting={m} kind={false} />
                ))}
              </div>
            ) : null}
          </div>
          {readOnly ? null : (
            <RowAction
              course={course}
              section={section}
              placedCode={placedCode}
              planName={planName}
              previewed={previewed}
              touch={touch}
            />
          )}
        </div>
        <div className="mt-1 flex items-start gap-2">
          <SectionMeta
            course={course}
            section={section}
            fit={fit}
            current={current}
            planName={planName}
            seats={seats}
            sectionKey={key}
            extras={[delivery, dates]}
          />
          {touch ? (
            <WatchingMark termId={termId} sectionKey={key} />
          ) : bell ? (
            // Over the row's cover, its 24px just under the row's button. Off,
            // it shows on hover and focus.
            <span
              className={cn(
                "-mt-0.5 -mb-1.5 relative z-10 shrink-0 transition-opacity duration-(--dur-quick)",
                !watching && ROW_REVEAL,
              )}
            >
              <SeatBell
                termId={termId}
                sectionKey={key}
                compact
                full={counts?.open === 0}
              />
            </span>
          ) : null}
        </div>
        {/* Testudo's notes, whole: who can register, then the rest, which
            can be all that tells two sections apart. */}
        {notes.restriction || notes.other || notes.more ? (
          <p
            className="mt-0.5 text-pretty text-muted text-xs"
            data-testid={`section-notes-${key}`}
          >
            {notes.restriction ? (
              <span className="text-warn">{notes.restriction}</span>
            ) : null}
            {notes.other ? `${notes.restriction ? " " : ""}${notes.other}` : ""}
            {notes.more ? (
              <>
                {notes.restriction || notes.other ? " " : ""}
                <OutsideLink
                  href={testudoCourseUrl(termId, course.code)}
                  // Above the row's cover: a link of its own.
                  className="relative z-10 underline underline-offset-2 hover:text-fg"
                >
                  More on Testudo
                </OutsideLink>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </ListRow>
  );
});

/**
 * On a touch screen, the row under its one button: a tap opens what else it
 * can do, its number's copy and its seat bell among them.
 */
function TouchActions({
  course,
  section,
  placedCode,
  planName,
  readOnly,
  termId,
  bell,
  full,
}: {
  course: Course;
  section: Section;
  placedCode: SectionCode | null;
  planName: string;
  readOnly: boolean;
  termId: TermId;
  bell: boolean;
  full: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A menu on the row once it's been tapped, not on every row of a list.
  const [opened, setOpened] = useState(false);
  // What the kit's menu says of its trigger once it's here: a sheet on a
  // phone, a menu from a tablet up.
  const phone = useIsMobile();
  const cover = useRef<HTMLButtonElement>(null);
  const change = useCallback((next: boolean) => {
    setOpen(next);
    // Its code didn't come. The row's button was drawn anew meanwhile, so
    // focus goes back to it by hand, unless it's somewhere else by now.
    const lost = (document.activeElement ?? document.body) === document.body;
    if (!next && lost && !SectionSheet.arrived())
      focusOnceDrawn(
        () => cover.current,
        (row) => row.focus({ preventScroll: true }),
      );
  }, []);
  const button = (onClick?: () => void) => (
    <button
      ref={cover}
      type="button"
      {...(onClick
        ? { "aria-haspopup": phone ? "dialog" : "menu", "aria-expanded": open }
        : {})}
      aria-label={`Actions for ${section.code}`}
      data-row-open=""
      onPointerDown={() => void SectionSheet.preload()}
      onClick={onClick}
      className={cn("absolute inset-0", ROW_COVER)}
    />
  );
  if (!opened)
    return button(() => {
      setOpened(true);
      setOpen(true);
    });
  return (
    <SectionSheet
      trigger={button()}
      open={open}
      onOpenChange={change}
      courseCode={course.code}
      section={section}
      termId={termId}
      placedCode={placedCode}
      planName={planName}
      readOnly={readOnly}
      bell={bell}
      full={full}
    />
  );
}

/**
 * Copies the section's number, from the empty line under it: what Testudo's
 * form asks for once you've chosen. Over the row's cover, so a press copies
 * and never switches.
 */
function CopyNumber({
  courseCode,
  code,
}: {
  courseCode: CourseCode;
  code: SectionCode;
}) {
  return (
    <WithTooltip label={`Copy section number ${code}`} side="bottom">
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Copy section number ${code}`}
        data-copy-section=""
        onClick={() => void copySectionNumber(courseCode, code)}
        // Its 24px on the row's second line, its mark under the number's
        // first digit.
        className={cn(
          "-mb-1.5 -ml-1.5 relative z-10 block! text-muted [&_svg]:mx-auto",
          ROW_REVEAL,
        )}
      >
        <Copy aria-hidden="true" />
      </Button>
    </WithTooltip>
  );
}

/**
 * Under a section's meetings: its seats, delivery and dates, and a problem
 * on a line of its own when there is one. The plan's own section says so
 * with its check, and here to a screen reader.
 */
export function SectionMeta({
  course,
  section,
  fit,
  current,
  planName,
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
  seats: SeatsMap | null;
  sectionKey: SectionKey;
  /** Delivery and dates, when there are any. */
  extras: readonly (string | null | undefined)[];
}) {
  const label = fit ? evaluateFit(fit, course, section) : null;
  return (
    <div
      className="tnum min-w-0 flex-1 text-pretty text-muted text-xs"
      data-section-meta=""
    >
      <WithTooltip label={<SeatMeter seats={seats} sectionKey={key} />}>
        <span>
          <SeatWords seats={seats} sectionKey={key} />
        </span>
      </WithTooltip>
      {extras.filter(Boolean).map((w) => (
        <span key={w}> · {w}</span>
      ))}
      {current ? <span className="sr-only"> In {planName}</span> : null}
      {isFitProblem(label) ? (
        <div data-section-status="">
          <FitProblem label={label} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * What a click on the row does, as its button: a plus adds it, arrows switch to
 * it from the plan's other section. That button covers the row and shows its
 * icon on hover. The plan's own has a check (a minus on hover), which takes it
 * back out.
 */
function RowAction({
  course,
  section,
  placedCode,
  planName,
  previewed,
  touch,
}: {
  course: Course;
  section: Section;
  placedCode: SectionCode | null;
  planName: string;
  /** The calendar's keys are on it: ↵ does this. */
  previewed: boolean;
  /** A finger's row opens its other actions, so this is the button alone. */
  touch: boolean;
}) {
  const code = section.code;
  const kind = code === placedCode ? "remove" : placedCode ? "switch" : "add";
  if (kind === "remove")
    return (
      // Short enough for one line beside it at the narrowest sidebar, where
      // a longer one lay over the reviews above or the copy button across.
      <WithTooltip label={`Remove ${code}. You can undo this`} side="left">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Remove ${code} from ${planName}`}
          data-row-action="remove"
          className={cn(
            "group/action -my-0.5 [&_svg]:size-4",
            touch && "relative z-10 hit",
          )}
          onClick={() => removeCourse(course.code, "details")}
        >
          <Check
            aria-hidden="true"
            className="group-hover/action:hidden group-focus-visible/action:hidden"
          />
          <Minus
            aria-hidden="true"
            className="hidden group-hover/action:block group-focus-visible/action:block"
          />
        </Button>
      </WithTooltip>
    );
  return (
    <WithTooltip
      label={
        kind === "switch"
          ? `Switch to ${code} (replaces ${placedCode})`
          : `Add ${course.code} ${code} to ${planName}`
      }
      shortcut="↵"
      side="left"
      // It covers the row: under the pointer it would sit over the row's
      // own words, so it shows to the keyboard only.
      hover={false}
    >
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={kind === "switch" ? `Switch to ${code}` : `Add ${code}`}
        data-row-action={kind}
        // Positioned by the row, and with no press nudge, which would shrink
        // the cover to the icon mid-click and lose the click.
        className={cn(
          "-my-0.5 text-muted [&_svg]:size-4",
          touch
            ? "relative z-10 hit"
            : "static! hover:bg-transparent active:not-aria-[haspopup]:translate-none",
          !touch && ROW_COVER,
          !touch && !previewed && ROW_REVEAL,
        )}
        onClick={() => switchSection(course.code, code, "list")}
      >
        {kind === "switch" ? (
          <ArrowRightLeft aria-hidden="true" />
        ) : (
          <Plus aria-hidden="true" />
        )}
      </Button>
    </WithTooltip>
  );
}
