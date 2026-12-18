import { cn } from "cn";
import { CornerDownLeft, X } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import type { CourseCode, IsoDate } from "~/core/schema";
import { formatTime } from "~/core/time";
import {
  dayLabel,
  newYorkClock,
  parseQuickAdd,
  type QuickAddChoice,
  type QuickAddKind,
  quickAddFields,
  shortDayLabel,
  weekStartOf,
} from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { newTaskUid, saveFailedNote, TASK_TOAST_ID } from "./task-form";
import { useSaveTask } from "./use-todo";

// The composer (docs/V3.md §3.10): type a task the way you'd say it, "PS3
// due fri 11:59pm cmsc351", and press Enter. The line under the field says
// how it was read (the title, when it's due, the course), and pressing one of
// those puts its words back in the title. The title is plain text,
// `data-private`, and never reaches analytics.

/** What the field understands, for a screen reader before anything's typed. */
const HINT =
  "Type the course, date and time the way you'd say them, like “PS3 due fri 11:59pm cmsc351”, then press Enter.";

/** The composer's field: the Q shortcut and "start a task on this day" land here. */
export const COMPOSER_ID = "todo-composer";

/** What the calendar asks of the composer: a task on a day, now. */
interface ComposerRequest {
  /** A day clicked on the calendar. */
  date: IsoDate | null;
  /** Changes with every request, so the same day twice still asks. */
  seq: number;
  /**
   * The last request a composer took. On a phone the composer is in a sheet
   * that opens for the request, so one that arrives before its composer
   * does waits for it; a desktop's is always there and takes it at once.
   */
  taken: number;
}

export const useComposerRequest = create<ComposerRequest>()(() => ({
  date: null,
  seq: 0,
  taken: 0,
}));

/**
 * Starts a task: on `date` (an empty day clicked on the calendar), or on
 * no day in particular. The composer takes the date and focus.
 */
export function startTask(date: IsoDate | null = null): void {
  useComposerRequest.setState((s) => ({ date, seq: s.seq + 1 }));
}

/** "Added for Friday, Dec 11 at 5pm": where a task went that isn't on screen. */
export function addedForWords(
  date: IsoDate,
  minutes: number | null,
  today: IsoDate,
  eastern = false,
): string {
  const day = dayLabel(date, today);
  const time =
    minutes === null ? "" : ` at ${formatTime(minutes)}${eastern ? " ET" : ""}`;
  return `Added for ${/^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day}${time}`;
}

/** One thing read from the words; pressing it puts them back in the title. */
function ReadPart({
  words,
  label,
  onClear,
  children = words,
}: {
  /** How it was read: "Fri, Oct 9, 5pm". */
  words: string;
  /** What a press says: "Not the due date". */
  label: string;
  onClear: () => void;
  /** The words as they look. */
  children?: ReactNode;
}) {
  return (
    <>
      <span aria-hidden="true">·</span>
      <WithTooltip label={label}>
        <button
          type="button"
          // Its visible words first, so asking for them by voice finds it.
          aria-label={`${words}: ${label[0]?.toLowerCase()}${label.slice(1)}`}
          onClick={onClear}
          className="hit inline-flex shrink-0 items-center gap-0.5 transition-colors hover:text-fg"
        >
          {children}
          <X size={12} aria-hidden="true" />
        </button>
      </WithTooltip>
    </>
  );
}

export function Composer({
  courses,
  onSaved,
  weekFirst,
  className,
}: {
  /** The courses a task can be for: the person's plans' and ELMS's. */
  courses: readonly CourseCode[];
  /**
   * The Monday of the week on screen: a task dated outside it says where
   * it went, since it won't appear in front of you.
   */
  weekFirst?: IsoDate;
  /** A task was added, on this date or none: a phone shows it there. */
  onSaved?: (date: IsoDate | null) => void;
  className?: string;
}) {
  const saveTask = useSaveTask();
  const eastern = useEasternLabel();
  const [text, setText] = useState("");
  const [ignore, setIgnore] = useState<ReadonlySet<QuickAddKind>>(new Set());
  const [choice, setChoice] = useState<QuickAddChoice>({});
  const field = useRef<HTMLInputElement>(null);
  const hintId = useId();
  // Read as it's typed: "today" and "5pm" are New York's right now.
  const now = Date.now();
  const today = newYorkClock(now).date;
  const parse = parseQuickAdd(text, { now, courses, ignore });
  const fields = quickAddFields(text, parse, choice);
  const date = choice.date !== undefined ? choice.date : parse.date;
  const time = date === null ? null : parse.time;
  const course = parse.course;
  const due =
    date === null
      ? null
      : `${shortDayLabel(date)}${time === null ? "" : `, ${formatTime(time)}${eastern ? " ET" : ""}`}`;

  const reset = () => {
    setText("");
    setIgnore(new Set());
    setChoice({});
  };

  // The calendar's "add on this day", and Q: each request once, by the
  // composer on screen, including one made just before it opened.
  const request = useComposerRequest();
  useEffect(() => {
    if (request.seq === request.taken) return;
    useComposerRequest.setState({ taken: request.seq });
    if (request.date !== null) {
      setIgnore((s) => new Set([...s, "date"]));
      setChoice((c) => ({ ...c, date: request.date }));
    }
    field.current?.focus({ preventScroll: true });
  }, [request]);

  /** Puts words read as one of these back in the title. */
  const unread = (...kinds: QuickAddKind[]) => {
    setIgnore((s) => new Set([...s, ...kinds]));
    if (kinds.includes("date")) setChoice({});
    field.current?.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!fields) return;
    track("todo_task_added", {
      date: fields.dueDate !== null,
      time: fields.dueTime !== null,
      course: fields.courseCode !== null,
      typed: parse.parts.length > 0,
    });
    const uid = newTaskUid();
    const save = () =>
      void saveTask(uid, fields).then((status) => {
        if (status !== "saved") saveFailedNote(status, save);
      });
    save();
    // Shown at once (a failure takes the note's place): the task is in
    // another week, so say where.
    if (
      weekFirst !== undefined &&
      fields.dueDate !== null &&
      weekStartOf(fields.dueDate) !== weekFirst
    )
      noteToast(addedForWords(fields.dueDate, fields.dueTime, today, eastern), {
        id: TASK_TOAST_ID,
      });
    reset();
    field.current?.focus();
    onSaved?.(fields.dueDate);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || (text === "" && date === null)) return;
    event.stopPropagation();
    reset();
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={onKeyDown}
      aria-label="Add a task"
      className={cn("relative", className)}
    >
      <label htmlFor={COMPOSER_ID} className="sr-only">
        New task
      </label>
      <div className="relative">
        <WithTooltip
          label="Say the day, time and course in your own words"
          shortcut="Q"
        >
          <Input
            ref={field}
            id={COMPOSER_ID}
            data-private=""
            autoComplete="off"
            enterKeyHint="done"
            spellCheck={false}
            maxLength={300}
            aria-describedby={hintId}
            placeholder="Add a task: essay fri 5pm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="ph-no-capture pr-8"
          />
        </WithTooltip>
        {text === "" ? null : (
          <span className="absolute inset-y-0 right-0.5 flex items-center">
            <WithTooltip label="Add task" shortcut="Enter">
              <Button
                type="submit"
                variant="ghost"
                size="icon-sm"
                aria-label="Add task"
              >
                <CornerDownLeft aria-hidden="true" />
              </Button>
            </WithTooltip>
          </span>
        )}
      </div>
      {/* In the gap under the field, over nothing: it comes and goes as you
          type, and the list below holds still. */}
      <div
        id={hintId}
        className="absolute inset-x-0 top-full flex h-6 items-center gap-1 px-px text-muted text-xs"
      >
        {fields ? (
          <span data-private="" className="ph-no-capture min-w-0 truncate">
            {fields.title}
          </span>
        ) : date === null ? (
          <span className="sr-only">{HINT}</span>
        ) : (
          <span>Due</span>
        )}
        {due === null ? null : (
          <ReadPart
            words={due}
            label={text === "" ? "No due date" : "Not the due date"}
            onClear={() => unread("date", "time")}
          >
            <span className="tnum whitespace-nowrap">{due}</span>
          </ReadPart>
        )}
        {course === null ? null : (
          <ReadPart
            words={course}
            label="Not the course"
            onClear={() => unread("course")}
          >
            <span className="ident">{course}</span>
          </ReadPart>
        )}
      </div>
    </form>
  );
}
