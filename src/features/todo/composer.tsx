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
  useMemo,
  useRef,
  useState,
} from "react";
import { z } from "zod";
import { create } from "zustand";
import { signInPagePath } from "~/core/auth/return-path";
import {
  type CourseCode,
  CourseCodeSchema,
  type CourseColor,
  type IsoDate,
  IsoDateSchema,
} from "~/core/schema";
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
  taskDateInWindow,
  weekStartOf,
  withoutWords,
} from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import { useEasternLabel } from "~/hooks/use-eastern-label";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { FIELD_BOX } from "~/ui/input";
import { Kbd } from "~/ui/kbd";
import { POPUP_CARD } from "~/ui/popup";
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

/** What's been typed and picked in a form so far. */
interface Typed {
  text: string;
  /** What was picked, over what the form starts with. */
  picked: Partial<QuickAddBase>;
  /**
   * Kinds no longer read from the words: one that was picked, and, in a task
   * being changed, one its title already had ("Read Friday's handout").
   */
  settled: ReadonlySet<QuickAddKind>;
}

const NOTHING_TYPED: Typed = { text: "", picked: {}, settled: new Set() };

/**
 * The new task being written, one for every place it can be: a press outside
 * the form closes it and keeps the words, for the panel, a day or a phone's
 * sheet to bring back. Esc and Add clear it.
 */
export const useTyped = create<Typed>()(() => NOTHING_TYPED);

export function clearTyped(): void {
  useTyped.setState(NOTHING_TYPED);
}

/** A form closing: the words stay, but not a day or course for no words. */
export function leaveTyped(): void {
  if (useTyped.getState().text.trim() === "") clearTyped();
}

/** What a new task starts with: the course the week's narrowed to. */
function newTask(week: ComposerWeek): QuickAddBase {
  return { ...NOTHING_SET, courseCode: week.narrowedTo ?? null };
}

/** A day pressed is the task's, in place of one the kept words named. */
export function typeOnDay(date: IsoDate, week: ComposerWeek): void {
  const { text, picked, settled } = useTyped.getState();
  const parse = parseQuickAdd(text, {
    now: Date.now(),
    courses: week.courses,
    ignore: settled,
  });
  const named = parse.parts.some((part) => part.kind === "date");
  useTyped.setState({
    text: withoutWords(text, parse, ["date"]),
    picked: { ...picked, dueDate: date },
    settled: named ? new Set<QuickAddKind>([...settled, "date"]) : settled,
  });
}

/**
 * What's been changed in tasks but not saved, by uid: a press outside a
 * task's form keeps it too, for that task's form to bring back. Esc and Save
 * clear it.
 */
const useEdits = create<Record<string, Typed | undefined>>()(() => ({}));

export function clearEdits(uid: string): void {
  useEdits.setState({ [uid]: undefined });
}

// ---------- Across a sign-in ----------

/** sessionStorage: what was typed when the session had ended, for after it. */
const TYPED_KEY = "terpsicle:todo-typed";

const TypedSchema = z.object({
  text: z.string(),
  picked: z
    .object({
      courseCode: CourseCodeSchema.nullable(),
      dueDate: IsoDateSchema.nullable(),
      dueTime: z.number().int().min(0).max(1439).nullable(),
    })
    .partial(),
  settled: z.array(z.enum(["date", "time", "course"])),
});
const KeptTypedSchema = z.object({
  /** Whose words: another account signing in here doesn't get them. */
  userId: z.string(),
  typed: TypedSchema,
  edits: z.record(z.string(), TypedSchema),
});

const plain = (typed: Typed) => ({ ...typed, settled: [...typed.settled] });
const live = (typed: z.infer<typeof TypedSchema>): Typed => ({
  ...typed,
  settled: new Set(typed.settled),
});

/** Goes to sign in and back here, with what's been typed. */
export function signInKeepingTyped(): void {
  const userId = useAccount.getState().user?.id;
  if (userId) {
    const edits = Object.entries(useEdits.getState()).flatMap(([uid, typed]) =>
      typed ? [[uid, plain(typed)] as const] : [],
    );
    try {
      sessionStorage.setItem(
        TYPED_KEY,
        JSON.stringify({
          userId,
          typed: plain(useTyped.getState()),
          edits: Object.fromEntries(edits),
        } satisfies z.infer<typeof KeptTypedSchema>),
      );
    } catch {
      // Blocked or full: signing in still works, without the words.
    }
  }
  const { pathname, search } = window.location;
  window.location.assign(signInPagePath(pathname + search));
}

/** Back from that sign-in: the words, where they were, once. */
export function useTypedAfterSignIn(userId: string | null): void {
  useEffect(() => {
    if (userId === null) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(TYPED_KEY);
      sessionStorage.removeItem(TYPED_KEY);
    } catch {
      return;
    }
    if (raw === null) return;
    const kept = KeptTypedSchema.safeParse(parseJson(raw));
    if (!kept.success || kept.data.userId !== userId) return;
    if (useTyped.getState().text.trim() === "")
      useTyped.setState(live(kept.data.typed));
    for (const [uid, typed] of Object.entries(kept.data.edits))
      useEdits.setState({ [uid]: live(typed) });
  }, [userId]);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The task being added, for the week to show where it will be (./calendar). */
interface Draft extends TaskFields {
  /** The day whose form it's in, which needs no card of it. */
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
  "whitespace-pre-wrap break-words px-2 py-1.5 text-sm finger:py-2 finger:text-base";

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
  typed: { text, picked, settled },
  onTyped,
  start,
  field,
  folded = false,
  boxed = false,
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
  typed: Typed;
  onTyped: (next: Typed) => void;
  /** What the task has before any words: all it had, or its course. */
  start: QuickAddBase;
  field: RefObject<HTMLTextAreaElement | null>;
  /** The panel's, at rest: the field alone, one line. */
  folded?: boolean;
  /** In a sheet, which isn't its size: it draws a field's own box. */
  boxed?: boolean;
  /**
   * Shows the task on the week as it's typed; the day it was started on,
   * which holds the form itself, has no need to.
   */
  previewFrom?: IsoDate | null;
  /** More for the task, at the end of its controls: its ⋯. */
  end?: ReactNode;
  /** `typed`: whether a date, time or course was read from the words. */
  onSubmit: (fields: TaskFields, typed: boolean) => void;
  /** Esc in the field. A popover or sheet closes on it by itself. */
  onCancel?: (event: KeyboardEvent) => void;
}) {
  const eastern = useEasternLabel();
  // Read as it's typed: "today" and "5pm" are New York's right now.
  const now = Date.now();
  const today = newYorkClock(now).date;
  const base = { ...start, ...picked };
  const parse = parseQuickAdd(text, {
    now,
    courses: week.courses,
    ignore: settled,
  });
  const due = quickAddDue(parse, base);
  // A time with no day of its own is due the next day it comes round.
  const dated =
    base.dueDate !== null || parse.parts.some((part) => part.kind === "date");
  const fields = quickAddFields(text, parse, base);
  const wordsClass = cn(WORDS, folded && "overflow-hidden whitespace-pre");
  const describedBy = useId();
  const id = useId();

  // Words already there are gone on from their end.
  useEffect(() => {
    const el = field.current;
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [field]);

  /** Something picked: it takes the place of the words read as the same. */
  const pick = (next: Partial<QuickAddBase>, ...kinds: QuickAddKind[]) => {
    onTyped({
      text: withoutWords(text, parse, kinds),
      picked: { ...base, ...next },
      settled: new Set([...settled, ...kinds]),
    });
  };
  /** Not a date, or not a course: its words are the title's again. */
  const clear = (next: Partial<QuickAddBase>, ...kinds: QuickAddKind[]) => {
    onTyped({
      text,
      picked: { ...base, ...next },
      settled: new Set([...settled, ...kinds]),
    });
  };

  const preview = previewFrom !== undefined && !folded && fields !== null;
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
    // Said here, with the words still in the field, to change the date.
    if (!taskDateInWindow(fields.dueDate, today)) {
      saveFailedNote("out-of-range", send, signInKeepingTyped);
      return;
    }
    onSubmit(fields, parse.parts.length > 0);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Enter saves, but not the one that ends a word in an IME.
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
    if (event.key === "Escape") onCancel?.(event);
  };

  return (
    <form
      onSubmit={send}
      aria-label={submit === "Add" ? "Add a task" : "Edit task"}
      className={cn(
        "flex w-full flex-col",
        // Focus in the words rings the whole form, as Chat's composer.
        boxed
          ? cn(FIELD_BOX, "p-0")
          : cn("focus-ring-within", RADIUS.container),
      )}
    >
      <div className={cn("flex items-start", !folded && "p-1")}>
        <div className="relative min-w-0 flex-1 finger:my-0.5">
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
            onChange={(e) =>
              onTyped({
                text: e.target.value.replace(/\s*\n\s*/g, " "),
                picked,
                settled,
              })
            }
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
          <span className="flex h-8 shrink-0 items-center pr-0.5 finger:h-11">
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
        <div className="flex flex-wrap items-center gap-1 border-hairline border-t p-2">
          <WhenPicker
            date={dueDate}
            time={dueTime}
            today={today}
            onDate={(date) => pick({ dueDate: date }, "date")}
            onTime={(minutes) =>
              pick(
                {
                  dueTime: minutes,
                  // Its words go, and would take that day with them.
                  ...(dated
                    ? {}
                    : {
                        dueDate:
                          minutes === null ? dueDate : comingTime(minutes, now),
                      }),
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
  return (
    uid: string,
    fields: TaskFields,
    {
      was,
      onRefused,
    }: {
      /** What the task being changed was. */
      was?: TaskFields;
      /** The server won't take it as it is: trying again wouldn't help. */
      onRefused?: () => void;
    } = {},
  ) => {
    const save = () =>
      void saveTask(uid, fields).then((status) => {
        if (status === "saved") return;
        if (status !== "failed") onRefused?.();
        saveFailedNote(status, save, signInKeepingTyped);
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
  blank = false,
  onAdded,
  onCancel,
  ...form
}: Pick<
  Parameters<typeof TaskForm>[0],
  "week" | "field" | "folded" | "boxed" | "onCancel"
> & {
  /** The day whose form this is (`typeOnDay` gave the task that day). */
  from?: IsoDate | null;
  /** The panel's, while the words are in another form. */
  blank?: boolean;
  onAdded?: () => void;
}) {
  const send = useSendTask(week);
  const typed = useTyped();
  return (
    <TaskForm
      {...form}
      week={week}
      label="New task"
      submit="Add"
      typed={blank ? NOTHING_TYPED : typed}
      onTyped={useTyped.setState}
      start={newTask(week)}
      previewFrom={from}
      onCancel={(event) => {
        clearTyped();
        onCancel?.(event);
      }}
      onSubmit={(fields, read) => {
        track("todo_task_added", {
          date: fields.dueDate !== null,
          time: fields.dueTime !== null,
          course: fields.courseCode !== null,
          typed: read,
        });
        const sent = useTyped.getState();
        clearTyped();
        send(newTaskUid(), fields, {
          // Its words go back where they were, unless there are others now.
          onRefused: () => {
            if (useTyped.getState().text.trim() === "") useTyped.setState(sent);
          },
        });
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
  boxed,
  end,
  onClose,
}: {
  uid: string;
  task: TaskFields;
  week: ComposerWeek;
  field: RefObject<HTMLTextAreaElement | null>;
  boxed?: boolean;
  end?: ReactNode;
  onClose: () => void;
}) {
  const send = useSendTask(week);
  const { title, ...start } = task;
  const asIs = useMemo(
    (): Typed => ({
      text: title,
      picked: {},
      settled: new Set(
        parseQuickAdd(title, {
          now: Date.now(),
          courses: week.courses,
        }).parts.map((part) => part.kind),
      ),
    }),
    [title, week.courses],
  );
  const kept = useEdits((s) => s[uid]);
  return (
    <TaskForm
      week={week}
      label="Title"
      submit="Save"
      typed={kept ?? asIs}
      onTyped={(next) =>
        next.text === title && Object.keys(next.picked).length === 0
          ? clearEdits(uid)
          : useEdits.setState({ [uid]: next })
      }
      start={start}
      field={field}
      boxed={boxed}
      end={end}
      onCancel={() => clearEdits(uid)}
      onSubmit={(fields) => {
        clearEdits(uid);
        send(uid, fields, {
          was: task,
          // The task keeps the change for its form to bring back.
          onRefused: () => {
            if (!useEdits.getState()[uid])
              useEdits.setState({ [uid]: kept ?? asIs });
          },
        });
        onClose();
      }}
    />
  );
}

/**
 * The panel's: one line at rest, and the whole form once you're in it, raised
 * over what's below as a popover is, so the panel holds still. A press
 * outside folds it again, its line saying what's been typed.
 */
export function PanelComposer({
  week,
  className,
}: {
  week: ComposerWeek;
  className?: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const elsewhere = useDraft((s) => s.draft !== null && s.draft.from !== null);
  const asked = useAddRequest((s) => s.open);
  useEffect(() => {
    if (!asked) return;
    stopTask();
    field.current?.focus({ preventScroll: true });
  }, [asked]);
  // React's events come up through the pickers' popups too, wherever they
  // are on the page: a press or focus that didn't pass here is outside.
  const inside = useRef<Event>(null);
  const box = useRef<HTMLDivElement>(null);
  // A floating layer while it's open, to what asks (POSITIONER, ~/ui/popup).
  const layer = open ? { "data-floating": "" } : {};
  useEffect(() => {
    if (!open) return;
    const onEvent = (event: Event) => {
      if (inside.current === event) return;
      // Focus a picker hands back as it closes doesn't reach React.
      if (event.target instanceof Node && box.current?.contains(event.target))
        return;
      leaveTyped();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onEvent);
    document.addEventListener("focusin", onEvent);
    return () => {
      document.removeEventListener("pointerdown", onEvent);
      document.removeEventListener("focusin", onEvent);
    };
  }, [open]);
  return (
    <div data-add-task="" className={cn("relative h-8 finger:h-11", className)}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: watches presses and focus come and go; its controls are its own */}
      <div
        ref={box}
        {...layer}
        onPointerDown={(e) => {
          inside.current = e.nativeEvent;
        }}
        onFocus={(e) => {
          inside.current = e.nativeEvent;
          setOpen(true);
        }}
        className={cn(
          "absolute",
          open
            ? // Lifted off its place by its own padding: the words don't move.
              cn(POPUP_CARD, "-inset-x-1 -top-1 z-30")
            : cn(
                "inset-0 bg-bg ring-1 ring-hairline ring-inset hover:ring-hairline-strong",
                RADIUS.control,
              ),
        )}
      >
        <AddTask
          week={week}
          field={field}
          folded={!open}
          blank={elsewhere}
          onCancel={(event) => {
            event.stopPropagation();
            setOpen(false);
            field.current?.blur();
          }}
        />
      </div>
    </div>
  );
}
