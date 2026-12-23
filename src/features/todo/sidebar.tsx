import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
  Bell,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Link2,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useRef } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { PanelBody, SectionHeader } from "~/components/panel";
import { EVERYONE_SLUG } from "~/core/chat/room-paths";
import { courseColorTokens } from "~/core/color";
import { scheduleCourseLocation } from "~/core/routing/course-link";
import type { CourseColor, IsoDate, TermId } from "~/core/schema";
import { formatShortDate } from "~/core/time";
import {
  type CourseWeek,
  compareItems,
  NO_COURSE_KEY,
  NO_DATE,
  type Progress,
  totalOf,
} from "~/core/todo";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { crossLinkClicked } from "~/lib/cross-link";
import { lazyComponent } from "~/lib/lazy-component";
import {
  ActionContextMenu,
  ActionMenu,
  ActionMenuItem,
  ActionMenuLinkItem,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { useCelebrate } from "~/ui/celebrate";
import type { ConfettiColor, ConfettiSize } from "~/ui/confetti";
import {
  ListRow,
  ROW_COVER,
  ROW_ENTER,
  ROW_YIELD,
  ROW_YIELD_FADE,
  RowList,
} from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { type ComposerWeek, PanelComposer, startTask } from "./composer";
import { TODO_CONNECT_PATH } from "./todo-bar";
import { CourseDot } from "./todo-item";
import { UndatedTask, type ViewProps } from "./todo-lists";
import type { TodoPhase } from "./todo-queries";
import { useJustChecked } from "./todo-undo";
import { useTodoWorkbench } from "./workbench-store";

// Todo's panel, "Your tasks" (docs/V3.md §3.9): the field that adds a task,
// the week by course (a press shows that course alone), what has no date,
// and at the foot ELMS while it needs something, then the evening reminder.
// The sidebar on a desktop; on a phone, the drawer (./todo-drawer).

/** The panel: the skip link's target, which takes focus. */
export const TODO_SIDEBAR_PANEL_ID = "todo-sidebar-panel";

/** Where the reminder's quiet hours and devices are. */
const NOTIFICATION_SETTINGS_PATH = "/settings/notifications";

/** One course in the week: its identity, what's done, and whether it's hidden. */
export interface CourseRow extends CourseWeek {
  color: CourseColor | null | undefined;
  hidden: boolean;
  /** The term its work is in, when it has a code: where its links lead. */
  term: TermId | null;
  /** Its room is open to you: Chat is on. */
  chat: boolean;
}

/** "3 of 5 done", or "All 5 done". */
export function doneOfWords({ done, total }: Progress): string {
  if (total > 0 && done === total)
    return total === 1 ? "Done" : `All ${total} done`;
  return `${done} of ${total} done`;
}

/** Confetti for a bar as it finishes (`~/ui/celebrate`). */
export interface BarConfetti {
  /** The week, or a course in the week: `2026-09-28` or `2026-09-28 CMSC216`. */
  identity: string;
  colors: readonly ConfettiColor[];
  size: ConfettiSize;
  /** Held back: a course's bar as the week's finishes with it. */
  quiet?: boolean;
  /** What's been celebrated, shared with a phone's drawer at rest. */
  celebrated?: Set<string>;
}

/**
 * The week's confetti: each course's color (Todo's yellow for a course
 * without one) as much as it has due.
 */
export function weekConfetti(rows: readonly CourseRow[]): ConfettiColor[] {
  return rows
    .filter((r) => !r.hidden && r.total > 0)
    .map((r) => ({
      token: r.color ? courseColorTokens(r.color).dot : "product-todo",
      weight: r.total,
    }));
}

/** A course's confetti: its color, or Todo's yellow for one without. */
function courseConfetti(color: CourseRow["color"]): ConfettiColor[] {
  return [
    {
      token: color ? courseColorTokens(color).dot : "product-todo",
      weight: 1,
    },
  ];
}

/**
 * A 2px bar that fills as things are checked off, in its course's color. It's
 * a `progressbar` with the words as its value, so they're never only in the
 * picture. A check that fills it sends confetti off its end
 * (docs/decisions.md, "Confetti when a check finishes the week").
 */
export function ProgressBar({
  progress,
  label,
  color,
  confetti,
  className,
}: {
  progress: Progress;
  label: string;
  /** The course's; null for what has no course, gray as its dot is. */
  color?: CourseColor | null;
  confetti?: BarConfetti;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useCelebrate(ref, {
    identity: confetti?.identity ?? "",
    done: progress.done,
    total: progress.total,
    colors: confetti?.colors ?? [],
    size: confetti?.size ?? "small",
    quiet: !confetti || confetti.quiet,
    celebrated: confetti?.celebrated,
  });
  const share = progress.total === 0 ? 0 : progress.done / progress.total;
  const tokens = color ? courseColorTokens(color) : null;
  const fill: CSSProperties = {
    width: `${share * 100}%`,
    ...(tokens ? { backgroundColor: `var(--${tokens.dot})` } : {}),
  };
  return (
    <div
      ref={ref}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.done}
      aria-valuetext={doneOfWords(progress)}
      className={cn("h-0.5 overflow-hidden bg-hairline", RADIUS.dot, className)}
    >
      <div
        data-testid="progress-fill"
        style={fill}
        className={cn(
          "h-full transition-[width] duration-(--dur-slow) ease-out motion-reduce:transition-none",
          !tokens && (color === null ? "bg-control-line" : "bg-product-todo"),
        )}
      />
    </div>
  );
}

/** "2 of 5", with a check once it's all done: the same words, so nothing moves. */
function DoneCount({ progress }: { progress: Progress }) {
  const all = progress.total > 0 && progress.done === progress.total;
  return (
    <span className="tnum flex h-5 items-center justify-end gap-1 text-muted text-xs">
      {all ? <Check className="size-3.5" aria-hidden="true" /> : null}
      <span>
        {progress.done} of {progress.total}
        <span className="sr-only"> done</span>
      </span>
    </span>
  );
}

/** A course in the week: what it narrows to, its count, and its bar. */
function WeekRow({
  name,
  action,
  code = false,
  color,
  picked,
  onPick,
  muted = false,
  count,
  bar,
  menu,
  ...rest
}: {
  name: string;
  /** What a press does, for a row that's no toggle: "Show CMSC216". */
  action?: string;
  /** A course code, not ELMS's own words for a course. */
  code?: boolean;
  color: CourseColor | null | undefined;
  picked: boolean;
  onPick: () => void;
  muted?: boolean;
  count: ReactNode;
  bar: ReactNode;
  menu?: ReactNode;
  "data-private"?: string;
}) {
  return (
    <ListRow
      as="li"
      aria-label={name}
      state={picked ? "current" : undefined}
      align="start"
      lead={<CourseDot color={color} className="mt-1.5" />}
      className="max-md:py-3"
      {...rest}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={action}
          aria-pressed={action ? undefined : picked}
          onClick={onPick}
          className={cn(
            "min-w-0 flex-1 truncate text-left text-sm",
            ROW_COVER,
            code && "ident",
            muted && "text-muted",
          )}
        >
          {name}
        </button>
        {/* The count makes room for the ⋯ under a pointer; a finger sees
            both. A code leaves it room to slide; a name can run right up to
            it, so there the count fades instead. */}
        <span className="relative flex shrink-0 items-center gap-1">
          <span className={cn(menu && (code ? ROW_YIELD : ROW_YIELD_FADE))}>
            {count}
          </span>
          {menu ? (
            <span
              className={cn(
                "-my-3 -mr-1 pointer-fine:absolute pointer-fine:right-0",
                ROW_ENTER,
              )}
            >
              {menu}
            </span>
          ) : null}
        </span>
      </div>
      {bar}
    </ListRow>
  );
}

interface CourseMenuProps {
  row: CourseRow;
  name: string;
  onHide: (row: CourseRow, hide: boolean) => void;
}

/** A course's ⋯, which its row's right click holds too. */
function CourseMenu(props: CourseMenuProps) {
  const { name } = props;
  return (
    <ActionMenu
      title={name}
      tooltip={`Actions for ${name}`}
      align="end"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${name} options`}
          className="relative z-10"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <CourseMenuItems {...props} />
    </ActionMenu>
  );
}

/** What you can do with a course in Todo: see it in Schedule, its chat room, and hiding it. */
function CourseMenuItems({ row, name, onHide }: CourseMenuProps) {
  return (
    <>
      {row.term && row.code && !row.hidden ? (
        <ActionMenuLinkItem
          render={
            <Link
              {...scheduleCourseLocation(row.code, row.term)}
              onClick={() => crossLinkClicked("todo", "schedule")}
            />
          }
        >
          <IntegrationLabel product="schedule" />
        </ActionMenuLinkItem>
      ) : null}
      {row.chat && row.term && row.code && !row.hidden ? (
        <ActionMenuLinkItem
          render={
            <Link
              to="/chat/$course/$room"
              params={{ course: row.code, room: EVERYONE_SLUG }}
              onClick={() => crossLinkClicked("todo", "chat")}
            />
          }
        >
          <IntegrationLabel product="chat" />
        </ActionMenuLinkItem>
      ) : null}
      <ActionMenuItem
        icon={row.hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        onSelect={() => onHide(row, !row.hidden)}
      >
        {row.hidden ? `Show ${name}` : `Hide ${name}`}
      </ActionMenuItem>
    </>
  );
}

function CourseLine({
  row,
  picked,
  onCourse,
  onHide,
  weekFirst,
  quiet,
  celebrated,
}: {
  row: CourseRow;
  picked: boolean;
  onCourse: TodoSidebarProps["onCourse"];
  onHide: (row: CourseRow, hide: boolean) => void;
  weekFirst: IsoDate;
  /** The whole week's done, and its bar has the confetti. */
  quiet: boolean;
  celebrated: Set<string>;
}) {
  const name = row.code ?? row.key;
  // Work with no course is a row to narrow to, with nothing of its own to do.
  const menu = row.key === NO_COURSE_KEY ? null : { row, name, onHide };
  const line = (
    <WeekRow
      name={name}
      action={row.hidden ? `Show ${name}` : undefined}
      code={row.code !== null}
      data-private={row.code ? undefined : ""}
      color={row.hidden ? null : row.color}
      picked={picked}
      // A hidden course has nothing to narrow to: a press brings it back.
      onPick={() =>
        row.hidden ? onHide(row, false) : onCourse(picked ? null : row.key)
      }
      muted={row.hidden}
      count={
        row.hidden ? (
          <span className="text-muted text-xs">Hidden</span>
        ) : (
          <DoneCount progress={row} />
        )
      }
      bar={
        row.hidden ? null : (
          <ProgressBar
            progress={row}
            // A color not known yet is gray here: undefined is the week's.
            color={row.color ?? null}
            label={`${name} this week`}
            confetti={{
              identity: `${weekFirst} ${row.key}`,
              colors: courseConfetti(row.color),
              size: "small",
              quiet,
              celebrated,
            }}
            className="mt-1"
          />
        )
      }
      menu={menu ? <CourseMenu {...menu} /> : undefined}
    />
  );
  if (!menu) return line;
  return (
    <ActionContextMenu target={line} title={name}>
      <CourseMenuItems {...menu} />
    </ActionContextMenu>
  );
}

/** The week by course, each row a way to see that course alone. */
function WeekSection({
  rows,
  weekFirst,
  thisWeek,
  course,
  onCourse,
  onHide,
  phase,
  celebrated,
  quiet = false,
}: {
  rows: readonly CourseRow[];
  weekFirst: IsoDate;
  thisWeek: boolean;
  course: string | null;
  onCourse: TodoSidebarProps["onCourse"];
  onHide: (row: CourseRow, hide: boolean) => void;
  phase: TodoPhase;
  celebrated: Set<string>;
  /** No confetti from these bars: a resting drawer has them out of sight. */
  quiet?: boolean;
}) {
  const ready = phase === "ready";
  const total = totalOf(rows.filter((r) => !r.hidden));
  const title = thisWeek
    ? "This week"
    : `Week of ${formatShortDate(weekFirst)}`;
  // With nothing due, the week itself says so.
  if (phase === "failed" || (ready && rows.length === 0)) return null;
  return (
    <section aria-label={title} aria-busy={!ready || undefined}>
      <SectionHeader
        level={2}
        title={title}
        count={ready && total.total > 0 ? doneOfWords(total) : undefined}
        right={
          course === null ? null : (
            <Button
              variant="ghost"
              size="xs"
              className="-my-1 -mr-2"
              onClick={() => onCourse(null)}
            >
              Show all
            </Button>
          )
        }
      />
      {ready && total.total > 0 ? (
        // Room before the courses: the open field (./composer) ends in it.
        <div className="mx-4 mb-6">
          <ProgressBar
            progress={total}
            label={`${title}, every course`}
            confetti={{
              identity: weekFirst,
              colors: weekConfetti(rows),
              size: "large",
              quiet,
              celebrated,
            }}
          />
        </div>
      ) : null}
      {ready ? (
        <RowList as="ul" aria-label="Courses">
          {rows.map((row) => (
            <CourseLine
              key={row.key}
              row={row}
              picked={row.key === course}
              onCourse={onCourse}
              onHide={onHide}
              weekFirst={weekFirst}
              quiet={quiet || (total.total > 0 && total.done === total.total)}
              celebrated={celebrated}
            />
          ))}
        </RowList>
      ) : (
        <div aria-hidden="true">
          <Skeleton className="mx-4 mb-6 h-0.5" />
          {["w-20", "w-20", "w-20"].map((width, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: they never reorder
            <ListRow key={i} lead={<Skeleton className="size-2" />}>
              <span className="flex h-5 items-center">
                <Skeleton className={cn("h-3", width)} />
              </span>
              <Skeleton className="mt-1 h-0.5" />
            </ListRow>
          ))}
        </div>
      )}
    </section>
  );
}

/** Where a phone scrolls a task added without a date (the week's list). */
export const UNDATED_ID = "todo-undated";

/**
 * Your own tasks with no date, which no day of the week holds. One just
 * checked off stays, struck through, until you leave the page or the week.
 */
export function useUndated(props: ViewProps) {
  const held = useJustChecked((s) => s.held);
  return props.items
    .filter(
      (i) => i.dueDate === null && (!props.done.has(i.uid) || held.has(i.uid)),
    )
    .sort(compareItems);
}

function Undated({ props }: { props: ViewProps }) {
  const undated = useUndated(props);
  if (undated.length === 0) return null;
  return (
    <section aria-label={NO_DATE}>
      <SectionHeader level={2} title={NO_DATE} />
      <RowList as="ul">
        {undated.map((item) => (
          <UndatedTask key={item.uid} item={item} props={props} />
        ))}
      </RowList>
    </section>
  );
}

/**
 * The evening reminder's switch, in a chunk of its own after first paint: it
 * reads notifications' settings and devices, whose client loads only when
 * something needs it (scripts/check-bundle.ts).
 */
const Reminder = lazyComponent(
  () => import("./reminder").then((m) => m.Reminder),
  () => null,
  { Loading: null },
);

/** The week's classes in Schedule: its term, and the main plan to open. */
export interface SidebarSchedule {
  term: TermId;
  planId?: string;
}

/** What ELMS needs: connecting, or a new link. Null when it's fine. */
export type ElmsNeed = "connect" | "new-link" | null;

/** ELMS, in one quiet row, while the week shows your own tasks without it. */
function ElmsRow({ need }: { need: Exclude<ElmsNeed, null> }) {
  return (
    <Link
      to={TODO_CONNECT_PATH}
      className="flex min-h-11 items-center gap-2 px-4 py-2 text-sm transition-colors hover:bg-hover-weak"
    >
      <span className="min-w-0 flex-1">
        {need === "connect"
          ? "Connect ELMS to see your assignments"
          : "Paste a new ELMS link"}
        {need === "connect" ? null : (
          <span className="block text-muted text-xs">
            ELMS stopped sharing your calendar.
          </span>
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
    </Link>
  );
}

/** The panel's ⋯: what's beside Todo rather than in it. */
function PanelMenu({ schedule }: { schedule: SidebarSchedule }) {
  const { term, planId } = schedule;
  return (
    <ActionMenu
      title="Your tasks"
      tooltip="More for Todo"
      align="end"
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Todo options">
          <MoreHorizontal aria-hidden="true" />
        </Button>
      }
    >
      <ActionMenuLinkItem
        render={
          <Link
            to="/schedule"
            search={planId ? { term, planId } : { term }}
            onClick={() => crossLinkClicked("todo", "schedule")}
          />
        }
      >
        <IntegrationLabel product="schedule" />
      </ActionMenuLinkItem>
      <ActionMenuLinkItem
        icon={<Link2 aria-hidden />}
        render={<Link to={TODO_CONNECT_PATH} />}
      >
        ELMS link
      </ActionMenuLinkItem>
      <ActionMenuLinkItem
        icon={<Bell aria-hidden />}
        render={<Link to={NOTIFICATION_SETTINGS_PATH} />}
      >
        Reminder settings
      </ActionMenuLinkItem>
    </ActionMenu>
  );
}

export interface TodoSidebarProps {
  /** The items and what's done with them, as the week has them. */
  props: ViewProps;
  rows: readonly CourseRow[];
  /** The Monday of the week on screen. */
  weekFirst: IsoDate;
  thisWeek: boolean;
  schedule: SidebarSchedule;
  /** The course the week is narrowed to, by its row's key; null for all. */
  course: string | null;
  /** Narrows the week to a course; null shows them all. */
  onCourse: (key: string | null) => void;
  onHide: (row: CourseRow, hide: boolean) => void;
  /** The weeks, and courses' weeks, whose confetti has gone. */
  celebrated: Set<string>;
  /** What adding a task needs. */
  week: ComposerWeek;
  elms: ElmsNeed;
  phase: TodoPhase;
}

export function TodoSidebar({
  props,
  rows,
  weekFirst,
  thisWeek,
  schedule,
  course,
  onCourse,
  onHide,
  celebrated,
  week,
  elms,
  phase,
  phone = false,
}: TodoSidebarProps & {
  /** In the drawer: tasks with no date are in the week's list instead. */
  phone?: boolean;
}) {
  const snap = useTodoWorkbench((s) => s.drawerSnap);
  const resting = phone && snap === "peek";
  return (
    <div
      id={TODO_SIDEBAR_PANEL_ID}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <PageHeader
        size="panel"
        title="Your tasks"
        actions={
          <>
            {/* A desktop has the field itself, right under. */}
            {phone ? (
              <WithTooltip label="Add a task">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add a task"
                  data-add-task=""
                  onClick={() => startTask()}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </WithTooltip>
            ) : null}
            <PanelMenu schedule={schedule} />
          </>
        }
      />
      <PanelBody>
        {/* Connecting ELMS asks for reminders here (V2 §6.7); a phone asks
            over the week. */}
        {phone ? null : (
          <PushAskCard moment="todo-connected" className="mx-4 mt-4" />
        )}
        {phone ? null : <PanelComposer week={week} className="mx-4 my-4" />}
        <WeekSection
          rows={rows}
          weekFirst={weekFirst}
          thisWeek={thisWeek}
          course={course}
          onCourse={onCourse}
          onHide={onHide}
          phase={phase}
          celebrated={celebrated}
          quiet={resting}
        />
        {phone ? (
          // The week's own words are under this panel here.
          phase === "ready" && rows.length === 0 ? (
            <p className="px-4 pt-3 text-muted text-sm">
              {/* Without a good read of ELMS, only what's here (EmptyWeek). */}
              {props.knowsDue ? "Nothing due" : "No tasks"}{" "}
              {thisWeek ? "this week" : "that week"}.
            </p>
          ) : null
        ) : (
          <Undated props={props} />
        )}
      </PanelBody>
      {/* Once the week is in, so it arrives whole. */}
      {phase === "ready" ? (
        <div className="shrink-0 border-hairline border-t empty:hidden">
          {elms ? <ElmsRow need={elms} /> : null}
          <Reminder />
        </div>
      ) : null}
    </div>
  );
}
