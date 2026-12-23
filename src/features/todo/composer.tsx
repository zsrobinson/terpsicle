import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
  type FormEvent,
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import type { CourseCode, CourseColor, IsoDate } from "~/core/schema";
import {
  comingTime,
  NOTHING_SET,
  newYorkClock,
  parseQuickAdd,
  type QuickAddBase,
  type QuickAddKind,
  type QuickAddPart,
  quickAddDue,
  quickAddFields,
  type TaskFields,
  weekStartOf,
  withoutWords,
} from "~/core/todo";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { Kbd } from "~/ui/kbd";
import { RADIUS } from "~/ui/radius";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { showArrival } from "./arrival";
import {
  newTaskUid,
  saveFailedNote,
  TASK_TOAST_ID,
  wentToWords,
} from "./task-notes";
import { TODO_PATH } from "./todo-bar";
import { CourseDot } from "./todo-item";
import { useSaveTask } from "./use-todo";
import { WhenPicker, whenWords } from "./when-picker";

// The one form a task is written in (docs/V3.md §3.10), added or changed.
// You type it the way you'd say it, "PS3 due fri 11:59pm cmsc351": the words
// it reads are marked where they are, and the day, time and course under them
// say how. Pressing either picks another, and Enter saves. It opens where you
// are: in the panel, on the day you clicked, over a task's card, and on a
// phone in a sheet. The words are plain text, `data-private`, and never reach
// analytics.

/** What the field understands, for a screen reader before anything's typed. */
const HINT =
  "Type the course, date and time the way you'd say them, like “PS3 due fri 11:59pm cmsc351”, then press Enter.";

/** The Select's value for "No course" (it needs a non-empty one). */
const NO_COURSE = "none";

/** What the composer needs of the week it's on. */
export interface ComposerWeek {
  /** The courses a task can be for: the person's plans' and ELMS's. */
  courses: readonly CourseCode[];
  /** A course's color; undefined while it isn't known yet. */
  courseColor: (code: CourseCode) => CourseColor | undefined;
  /** The Monday of the week on screen. */
  weekFirst: IsoDate;
  /**
   * While the week shows one course alone, that course (null for one with no
   * code): a new task is for it, and one that isn't brings the rest back.
   */
  narrowedTo?: CourseCode | null;
}

// ---------- Starting one ----------

/** Asks for the composer: the panel's on a desktop, a phone's sheet. */
interface AddRequest {
  open: boolean;
  /** The day it starts on: a phone's + beside a day's name. */
  date: IsoDate | null;
}

export const useAddRequest = create<AddRequest>()(() => ({
  open: false,
  date: null,
}));

/** Starts a task: on `date`, or on no day in particular. */
export function startTask(date: IsoDate | null = null): void {
  useAddRequest.setState({ open: true, date });
}

export function stopTask(): void {
  useAddRequest.setState({ open: false });
}

// ---------- The one being typed ----------

/** The task being added, for the week to show where it will be (./calendar). */
interface Draft extends TaskFields {
  /** The day it was started on, which has the composer itself. */
  from: IsoDate | null;
}

export const useDraft = create<{ draft: Draft | null }>()(() => ({
  draft: null,
}));

// ---------- The form ----------

/**
 * What's typed behind the field, unseen, so the field is as tall as its
 * words and the ones it reads can be marked where they are.
 */
function Marked({
  text,
  parts,
}: {
  text: string;
  parts: readonly QuickAddPart[];
}) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const part of parts) {
    out.push(
      <Fragment key={part.kind}>
        {text.slice(at, part.start)}
        <mark
          data-kind={part.kind}
          className={cn(
            "-mx-0.5 bg-hover box-decoration-clone px-0.5 py-0.5 text-transparent",
            RADIUS.mark,
          )}
        >
          {text.slice(part.start, part.end)}
        </mark>
      </Fragment>,
    );
    at = part.end;
  }
  return (
    <>
      {out}
      {text.slice(at)}
      {/* A last line with nothing on it yet still has a height. */}
      {"\u200b"}
    </>
  );
}

/** The words' own box, the same for what's typed and what's marked. */
const WORDS =
  "whitespace-pre-wrap break-words py-1.5 text-sm finger:py-2.5 finger:text-base";

/** The course, or none: the menus' own card under a small field. */
function CoursePicker({
  value,
  week,
  onPick,
}: {
  value: CourseCode | null;
  week: ComposerWeek;
  onPick: (code: CourseCode | null) => void;
}) {
  // A course picked earlier stays offered, even once it's off the feed.
  const offered = [
    ...new Set(value === null ? week.courses : [...week.courses, value]),
  ].sort();
  return (
    <Select
      value={value ?? NO_COURSE}
      onValueChange={(next) => onPick(next === NO_COURSE ? null : next)}
    >
      <SelectTrigger
        size="sm"
        aria-label="Course"
        className={cn(value === null && "text-muted")}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {offered.map((code) => (
          <SelectItem key={code} value={code}>
            <span className="flex items-center gap-1.5">
              <CourseDot color={week.courseColor(code)} />
              <span className="ident">{code}</span>
            </span>
          </SelectItem>
        ))}
        <SelectItem value={NO_COURSE}>No course</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function TaskForm({
  week,
  label,
  submit,
  title = "",
  start = NOTHING_SET,
  field,
  folded = false,
  flush = false,
  previewFrom,
  end,
  onSubmit,
  onCancel,
}: {
  week: ComposerWeek;
  /** The field's name: "New task", or "Title" while changing one. */
  label: string;
  /** What Enter does, on its button: "Add", "Save". */
  submit: "Add" | "Save";
  title?: string;
  /** What the task has before any words: a day clicked, or all it had. */
  start?: QuickAddBase;
  field: RefObject<HTMLTextAreaElement | null>;
  /** The panel's, at rest: the field alone, one line. */
  folded?: boolean;
  /** In a sheet, whose padding is its own: everything on one left edge. */
  flush?: boolean;
  /**
   * Shows the task on the week as it's typed; the day it was started on,
   * which holds the form itself, has no need to.
   */
  previewFrom?: IsoDate | null;
  /** More for the task, at the end of its controls: its ⋯. */
  end?: ReactNode;
  /** `typed`: whether a date, time or course was read from the words. */
  onSubmit: (fields: TaskFields, typed: boolean) => void;
  /** Esc, with nothing left to take back. */
  onCancel?: () => void;
}) {
  const eastern = useEasternLabel();
  // Read as it's typed: "today" and "5pm" are New York's right now.
  const now = Date.now();
  const today = newYorkClock(now).date;
  const readWords = (words: string, ignore?: ReadonlySet<QuickAddKind>) =>
    parseQuickAdd(words, { now, courses: week.courses, ignore });
  const [text, setText] = useState(title);
  // What was picked over what it starts with, once anything has been.
  const [picked, setPicked] = useState<QuickAddBase | null>(null);
  const base = picked ?? start;
  // Kinds no longer read from the words: one that was picked, and, in a task
  // being changed, one its title already had ("Read Friday's handout").
  const [settled, setSettled] = useState<ReadonlySet<QuickAddKind>>(
    () => new Set(title ? readWords(title).parts.map((p) => p.kind) : []),
  );
  const parse = readWords(text, settled);
  const due = quickAddDue(parse, base);
  const fields = quickAddFields(text, parse, base);
  const wordsClass = cn(WORDS, flush ? "pr-2" : "px-2");
  const describedBy = useId();
  const id = useId();

  const reset = () => {
    setText(title);
    setPicked(null);
    setSettled(new Set());
  };

  /** Something picked: it takes the place of the words read as the same. */
  const pick = (next: Partial<QuickAddBase>, ...kinds: QuickAddKind[]) => {
    setText(withoutWords(text, parse, kinds));
    setPicked({ ...base, ...next });
    setSettled(new Set([...settled, ...kinds]));
  };
  /** Not a date, or not a course: its words are the title's again. */
  const clear = (next: Partial<QuickAddBase>, ...kinds: QuickAddKind[]) => {
    setPicked({ ...base, ...next });
    setSettled(new Set([...settled, ...kinds]));
  };

  const preview = previewFrom !== undefined && fields !== null;
  const { courseCode, dueDate, dueTime } = due;
  const words = fields?.title ?? "";
  useEffect(() => {
    if (!preview) return;
    useDraft.setState({
      draft: {
        title: words,
        courseCode,
        dueDate,
        dueTime,
        from: previewFrom ?? null,
      },
    });
    return () => useDraft.setState({ draft: null });
  }, [preview, words, courseCode, dueDate, dueTime, previewFrom]);

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!fields) return;
    onSubmit(fields, parse.parts.length > 0);
    if (submit === "Add") reset();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Enter saves, but not the one that ends a word in an IME.
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
    if (event.key !== "Escape" || !onCancel) return;
    event.stopPropagation();
    if (text === title && picked === null) onCancel();
    else reset();
  };

  return (
    <form
      onSubmit={send}
      aria-label={submit === "Add" ? "Add a task" : "Edit task"}
      className="flex flex-col"
    >
      <div className={cn("flex items-start", !flush && !folded && "p-1")}>
        <div className="relative min-w-0 flex-1">
          <div
            aria-hidden="true"
            data-private=""
            className={cn("ph-no-capture text-transparent", wordsClass)}
          >
            <Marked text={text} parts={parse.parts} />
          </div>
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <textarea
            ref={field}
            id={id}
            rows={1}
            data-private=""
            autoComplete="off"
            enterKeyHint="done"
            spellCheck={false}
            maxLength={300}
            aria-describedby={describedBy}
            placeholder={
              folded
                ? "Add a task"
                : `Essay draft Fri 5pm${week.courses[0] ? ` ${week.courses[0]}` : ""}`
            }
            value={text}
            // One line, however it's pasted.
            onChange={(e) => setText(e.target.value.replace(/\s*\n\s*/g, " "))}
            onKeyDown={onKeyDown}
            className={cn(
              "ph-no-capture absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-fg outline-hidden placeholder:text-muted",
              wordsClass,
            )}
          />
          <span
            id={describedBy}
            data-private=""
            className="ph-no-capture sr-only"
          >
            {fields === null && dueDate === null
              ? HINT
              : `Due: ${whenWords(dueDate, dueTime, eastern)}. ${courseCode ?? "No course"}.`}
          </span>
        </div>
        {folded ? (
          <span className="flex h-8 items-center pr-1.5 pointer-coarse:hidden">
            <Kbd>Q</Kbd>
          </span>
        ) : (
          <span
            className={cn(
              "flex h-8 shrink-0 items-center finger:h-11",
              !flush && "pr-0.5",
            )}
          >
            <WithTooltip label={`${submit} task`} shortcut="Enter">
              <Button
                type="submit"
                size="sm"
                disabled={fields === null}
                aria-label={`${submit} task`}
              >
                {submit}
              </Button>
            </WithTooltip>
          </span>
        )}
      </div>
      {folded ? null : (
        <div
          className={cn(
            "flex flex-wrap items-center",
            flush ? "gap-2 pt-1" : "gap-1 border-hairline border-t p-2",
          )}
        >
          <WhenPicker
            date={dueDate}
            time={dueTime}
            today={today}
            onDate={(date) => pick({ dueDate: date }, "date")}
            onTime={(minutes) =>
              pick(
                {
                  dueTime: minutes,
                  // A time's own day, once its words are gone.
                  dueDate:
                    dueDate ??
                    (minutes === null ? null : comingTime(minutes, now)),
                },
                "time",
              )
            }
            onClear={() =>
              clear({ dueDate: null, dueTime: null }, "date", "time")
            }
            field={() => field.current}
          />
          <CoursePicker
            value={courseCode}
            week={week}
            onPick={(code) =>
              code === null
                ? clear({ courseCode: null }, "course")
                : pick({ courseCode: code }, "course")
            }
          />
          {end ? <span className="ml-auto">{end}</span> : null}
        </div>
      )}
    </form>
  );
}

/**
 * Saves a task and shows where it went: its row takes a soft flash as it
 * lands (./arrival), and one in another week says so, with the way there.
 */
export function useSendTask(week: ComposerWeek) {
  const saveTask = useSaveTask();
  const navigate = useNavigate();
  const eastern = useEasternLabel();
  return (uid: string, fields: TaskFields, was?: TaskFields) => {
    const save = () =>
      void saveTask(uid, fields).then((status) => {
        if (status !== "saved") saveFailedNote(status, save);
      });
    save();
    const { dueDate, dueTime, courseCode } = fields;
    // The week shows another course alone: it'd land out of sight.
    if (week.narrowedTo !== undefined && week.narrowedTo !== courseCode)
      void navigate({
        to: TODO_PATH,
        search: (here) => ({ ...here, course: undefined }),
        resetScroll: false,
      });
    if (was && was.dueDate === dueDate) return;
    showArrival(uid);
    if (dueDate === null || weekStartOf(dueDate) === week.weekFirst) return;
    // Shown at once: a failure takes the note's place.
    const today = newYorkClock(Date.now()).date;
    noteToast(
      wentToWords(
        was ? "Moved to" : "Added for",
        dueDate,
        dueTime,
        today,
        eastern,
      ),
      {
        id: TASK_TOAST_ID,
        action: {
          label: "Show",
          onClick: () => {
            showArrival(uid);
            void navigate({ to: TODO_PATH, search: { date: dueDate } });
          },
        },
      },
    );
  };
}

/** Adds a task, wherever the form is. */
export function AddTask({
  week,
  from = null,
  onAdded,
  ...form
}: Pick<
  Parameters<typeof TaskForm>[0],
  "week" | "field" | "folded" | "flush" | "onCancel"
> & {
  /** The day it's started on. */
  from?: IsoDate | null;
  onAdded?: () => void;
}) {
  const send = useSendTask(week);
  const start: QuickAddBase = {
    ...NOTHING_SET,
    dueDate: from,
    courseCode: week.narrowedTo ?? null,
  };
  return (
    <TaskForm
      {...form}
      week={week}
      label="New task"
      submit="Add"
      start={start}
      previewFrom={from}
      onSubmit={(fields, typed) => {
        track("todo_task_added", {
          date: fields.dueDate !== null,
          time: fields.dueTime !== null,
          course: fields.courseCode !== null,
          typed,
        });
        send(newTaskUid(), fields);
        onAdded?.();
      }}
    />
  );
}

/** Changes one of your own tasks: the same form, with what it has. */
export function EditTask({
  uid,
  task,
  week,
  field,
  flush,
  end,
  onClose,
}: {
  uid: string;
  task: TaskFields;
  week: ComposerWeek;
  field: RefObject<HTMLTextAreaElement | null>;
  flush?: boolean;
  end?: ReactNode;
  onClose: () => void;
}) {
  const send = useSendTask(week);
  const [{ title, ...start }] = useState(task);
  const [base] = useState<QuickAddBase>(start);
  return (
    <TaskForm
      week={week}
      label="Title"
      submit="Save"
      title={title}
      start={base}
      field={field}
      flush={flush}
      end={end}
      onSubmit={(fields) => {
        send(uid, fields, task);
        onClose();
      }}
    />
  );
}

/**
 * The panel's: one line at rest, and the whole form once you're in it, over
 * what's below, so the panel holds still. It stays open while there's
 * something in it.
 */
export function PanelComposer({
  week,
  className,
}: {
  week: ComposerWeek;
  className?: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [inside, setInside] = useState(false);
  const typing = useDraft((s) => s.draft !== null && s.draft.from === null);
  const open = inside || typing;
  const asked = useAddRequest((s) => s.open);
  useEffect(() => {
    if (!asked) return;
    stopTask();
    field.current?.focus({ preventScroll: true });
  }, [asked]);
  return (
    <div className={cn("relative h-8 finger:h-11", className)}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: watches focus come and go; its controls are its own */}
      <div
        ref={box}
        // The pickers' popups are this box's too: React's focus events come
        // up through them.
        onFocus={() => setInside(true)}
        onBlur={(e) => {
          if (!box.current?.contains(e.relatedTarget)) setInside(false);
        }}
        className={cn(
          "absolute focus-ring-within ring-1 ring-inset transition-[box-shadow]",
          open
            ? cn(
                // Lifted off its place by its own padding: the words don't move.
                "-inset-x-1 -top-1 z-30 bg-popover shadow-pop ring-hairline",
                RADIUS.container,
              )
            : cn(
                "inset-0 bg-bg ring-hairline hover:ring-hairline-strong",
                RADIUS.control,
              ),
        )}
      >
        <AddTask
          week={week}
          field={field}
          folded={!open}
          onCancel={() => field.current?.blur()}
        />
      </div>
    </div>
  );
}
