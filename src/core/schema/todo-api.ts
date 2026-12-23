import { z } from "zod";
import {
  FeedItemKindSchema,
  FeedItemSchema,
  FeedSourceSchema,
} from "./ics-feed";
import {
  CourseCodeSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  SectionCodeSchema,
} from "./primitives";

// Terpsicle Todo's routes (docs/V3.md §3.8), all `auth: "user"`. The feed
// link goes in exactly one place, `todo/connect`'s input: nothing here that
// the server answers has a field that could hold it (V3 §5.1).

/** Items kept from 30 days ago … */
export const TODO_WINDOW_PAST_DAYS = 30;
/** … to a year ahead (V3 §3.4). */
export const TODO_WINDOW_AHEAD_DAYS = 365;
/** Feed items kept per person, at most. */
export const TODO_MAX_FEED_ITEMS = 1_500;
/** Items in one dropped file, at most (V3 §3.7). */
export const TODO_MAX_FILE_ITEMS = 1_000;
/** The longest span `todo/list` answers for. */
export const TODO_LIST_MAX_DAYS = 120;
/** The largest `todo/import-file` request, in bytes. */
export const TODO_IMPORT_MAX_BYTES = 1_048_576;
/** Your own tasks kept per person, at most. */
export const TODO_MAX_TASKS = 500;

/**
 * Why a fetch failed: a code from this fixed list, never a message, because
 * `fetch()` errors and responses can carry the URL (V3 §3.5). `key` is a
 * link we couldn't decrypt (its key was retired too early).
 */
export const TodoFetchErrorSchema = z.union([
  z.enum([
    "timeout",
    "network",
    "too-large",
    "not-a-calendar",
    "bad-redirect",
    "key",
  ]),
  z.string().regex(/^http-[1-5]\d\d$/),
]);
export type TodoFetchError = z.infer<typeof TodoFetchErrorSchema>;

/** A status ELMS answered with that isn't a 2xx or a redirect: `http-404`. */
export const TodoHttpErrorSchema = z
  .templateLiteral(["http-", z.number().int()])
  .check(z.regex(/^http-[1-5]\d\d$/));
export type TodoHttpError = z.infer<typeof TodoHttpErrorSchema>;

/** Why fetching a link failed before there was a body to read: the fetcher's codes. */
export const TodoFetchFailureSchema = z.union([
  z.enum(["timeout", "network", "too-large", "bad-redirect"]),
  TodoHttpErrorSchema,
]);
export type TodoFetchFailure = z.infer<typeof TodoFetchFailureSchema>;

/**
 * Why connecting failed, for the form's sentence and analytics: the
 * fetcher's code, or `not-recognized` when ELMS answered 200 with something
 * that isn't a calendar. Codes only: nothing here can hold the link.
 */
export const TodoConnectReasonSchema = z.union([
  TodoFetchFailureSchema,
  z.literal("not-recognized"),
]);
export type TodoConnectReason = z.infer<typeof TodoConnectReasonSchema>;

export const TodoFeedStatusSchema = z.enum(["active", "paused", "broken"]);
export type TodoFeedStatus = z.infer<typeof TodoFeedStatusSchema>;

/** A connected feed, as the app sees it. There's no field for the link. */
export const TodoFeedStateSchema = z.strictObject({
  source: z.literal("elms"),
  /** `broken`: ELMS stopped sharing the link; paste a new one. */
  status: TodoFeedStatusSchema,
  lastSuccessAt: IsoDateTimeSchema.nullable(),
  lastFetchAt: IsoDateTimeSchema.nullable(),
  lastError: TodoFetchErrorSchema.nullable(),
  itemCount: z.number().int().min(0),
});
export type TodoFeedState = z.infer<typeof TodoFeedStateSchema>;

/**
 * Where an item came from: the ELMS feed, a dropped file, or `own`, a task
 * the person typed in Terpsicle (V3 §3.10), which never goes to ELMS.
 */
export const TodoItemSourceSchema = z.enum([
  ...FeedSourceSchema.options,
  "own",
]);
export type TodoItemSource = z.infer<typeof TodoItemSourceSchema>;

/** An own task's uid: `own-` and a random part the app makes. */
export const TodoTaskUidSchema = z
  .string()
  .regex(/^own-[A-Za-z0-9-]{8,64}$/, "An own task's uid");

/** One deadline or event from the feed or a dropped file, or an own task. */
export const TodoItemSchema = z.strictObject({
  uid: z.string().min(1).max(200),
  source: TodoItemSourceSchema,
  title: z.string().min(1).max(300),
  /** The ELMS course name, shown when there's no code. */
  courseLabel: z.string().min(1).max(300).nullable(),
  /**
   * The label's first course code. The app re-matches the label against the
   * person's plans (`matchFeedCourse`, then `pickFeedCourse`) for its color.
   */
  courseCode: CourseCodeSchema.nullable(),
  sectionCode: SectionCodeSchema.nullable(),
  kind: FeedItemKindSchema,
  dueAt: IsoDateTimeSchema.nullable(),
  /** Null only for an own task with no date: it's listed under "No date". */
  dueDate: IsoDateSchema.nullable(),
  /** An ELMS URL; never any other host. */
  link: z.url().nullable(),
});
export type TodoItem = z.infer<typeof TodoItemSchema>;

// ---------- POST /api/todo/connect ----------

export const TodoConnectInputSchema = z.strictObject({
  /** What was pasted; `parseFeedLink` decides whether it's a feed link. */
  url: z.string().max(2_048),
});
export type TodoConnectInput = z.infer<typeof TodoConnectInputSchema>;

export const TodoConnectResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("connected"),
    feed: TodoFeedStateSchema,
    items: z.array(TodoItemSchema),
  }),
  z.strictObject({ status: z.literal("invalid-link") }),
  /** ELMS didn't answer (a timeout, a network error, a 5xx). */
  z.strictObject({
    status: z.literal("unreachable"),
    reason: TodoConnectReasonSchema,
  }),
  /** It answered, but not with a calendar (a 4xx, a redirect off ELMS, a page). */
  z.strictObject({
    status: z.literal("not-a-calendar"),
    reason: TodoConnectReasonSchema,
  }),
]);
export type TodoConnectResult = z.infer<typeof TodoConnectResultSchema>;

// ---------- POST /api/todo/disconnect ----------

export const TodoDisconnectInputSchema = z.strictObject({});
export const TodoDisconnectResultSchema = z.strictObject({
  status: z.literal("disconnected"),
});
export type TodoDisconnectResult = z.infer<typeof TodoDisconnectResultSchema>;

// ---------- POST /api/todo/list ----------

const DAY_MS = 86_400_000;

export const TodoListInputSchema = z
  .strictObject({ from: IsoDateSchema, to: IsoDateSchema })
  .refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
      return days >= 0 && days <= TODO_LIST_MAX_DAYS;
    },
    { message: `At most ${TODO_LIST_MAX_DAYS} days, from before to` },
  );
export type TodoListInput = z.infer<typeof TodoListInputSchema>;

export const TodoListResultSchema = z.strictObject({
  /** Null until ELMS is connected (file items can still be listed). */
  feed: TodoFeedStateSchema.nullable(),
  /** Items due from `from` through `to`, by date then time. */
  items: z.array(TodoItemSchema),
  /** The UIDs among `items` marked done. */
  done: z.array(z.string()),
  /** The course groups the person hid ("Hide CMSC216"): their keys. */
  hidden: z.array(z.string()),
  /**
   * With no ELMS and nothing in the range: they do have items or tasks, on
   * other dates. Only sent then, and only when true: a tab from before it
   * refuses an answer with a field it doesn't know.
   */
  elsewhere: z.literal(true).optional(),
});
export type TodoListResult = z.infer<typeof TodoListResultSchema>;

// ---------- POST /api/todo/done ----------

export const TodoDoneInputSchema = z.strictObject({
  uid: z.string().min(1).max(200),
  done: z.boolean(),
});
export type TodoDoneInput = z.infer<typeof TodoDoneInputSchema>;
export const TodoDoneResultSchema = z.strictObject({ status: z.literal("ok") });
export type TodoDoneResult = z.infer<typeof TodoDoneResultSchema>;

// ---------- POST /api/todo/refresh ----------

export const TodoRefreshInputSchema = z.strictObject({});
export const TodoRefreshResultSchema = z.strictObject({
  /** `too-soon`: fetched in the last 5 minutes; `failed`: see `feed.lastError`. */
  status: z.enum(["fetched", "too-soon", "failed"]),
  feed: TodoFeedStateSchema.nullable(),
});
export type TodoRefreshResult = z.infer<typeof TodoRefreshResultSchema>;

// ---------- POST /api/todo/import-file ----------

/**
 * One item from a dropped file, parsed in the browser with `parseIcs`: only
 * the structured fields, never the file's text or descriptions (V3 §3.7).
 * The server re-derives the course codes from the words.
 */
export const TodoFileItemSchema = FeedItemSchema.pick({
  uid: true,
  title: true,
  courseLabel: true,
  kind: true,
  dueAt: true,
  dueDate: true,
  link: true,
}).strict();
export type TodoFileItem = z.infer<typeof TodoFileItemSchema>;

export const TodoImportFileInputSchema = z.strictObject({
  items: z.array(TodoFileItemSchema).max(TODO_MAX_FILE_ITEMS),
});
export type TodoImportFileInput = z.infer<typeof TodoImportFileInputSchema>;

export const TodoImportFileResultSchema = z.strictObject({
  status: z.literal("imported"),
  added: z.number().int().min(0),
  /** Already on the ELMS feed, outside the dates we keep, or repeated. */
  skipped: z.number().int().min(0),
});
export type TodoImportFileResult = z.infer<typeof TodoImportFileResultSchema>;

// ---------- POST /api/todo/hide-course ----------

/** Course groups a person can hide, at most. */
export const TODO_MAX_HIDDEN = 100;

/**
 * Hides a course group's items everywhere in Todo, or shows them again. The
 * key is the group's: a course code, or the ELMS course name when the feed
 * gave no code (`courseKey` in src/core/todo/list.ts).
 */
export const TodoHideCourseInputSchema = z.strictObject({
  key: z.string().min(1).max(300),
  hidden: z.boolean(),
});
export type TodoHideCourseInput = z.infer<typeof TodoHideCourseInputSchema>;
export const TodoHideCourseResultSchema = z.strictObject({
  status: z.literal("ok"),
});
export type TodoHideCourseResult = z.infer<typeof TodoHideCourseResultSchema>;

// ---------- POST /api/todo/save-task ----------

/** Minutes after midnight on New York's clock: 0 is 12am, 1439 is 11:59pm. */
export const TodoDueTimeSchema = z.number().int().min(0).max(1_439);

/**
 * Adds an own task, or changes one: the same uid is the same task, so a
 * retry or Undo's put-back can't make two. The title is plain text.
 */
export const TodoSaveTaskInputSchema = z
  .strictObject({
    uid: TodoTaskUidSchema,
    title: z.string().trim().min(1).max(300),
    courseCode: CourseCodeSchema.nullable(),
    /** Null: "No date". */
    dueDate: IsoDateSchema.nullable(),
    /** New York's clock; null with a date is all day. */
    dueTime: TodoDueTimeSchema.nullable(),
  })
  .refine((t) => t.dueTime === null || t.dueDate !== null, {
    message: "A time needs a date",
    path: ["dueTime"],
  });
export type TodoSaveTaskInput = z.infer<typeof TodoSaveTaskInputSchema>;

export const TodoSaveTaskResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("saved"), item: TodoItemSchema }),
  /** A new task past {@link TODO_MAX_TASKS}. */
  z.strictObject({ status: z.literal("too-many") }),
  /** A date outside the ones Todo keeps: 30 days back to a year ahead. */
  z.strictObject({ status: z.literal("out-of-range") }),
]);
export type TodoSaveTaskResult = z.infer<typeof TodoSaveTaskResultSchema>;

// ---------- POST /api/todo/delete-task ----------

/** Deletes an own task and its done mark; ELMS and file items can't be. */
export const TodoDeleteTaskInputSchema = z.strictObject({
  uid: TodoTaskUidSchema,
});
export type TodoDeleteTaskInput = z.infer<typeof TodoDeleteTaskInputSchema>;
export const TodoDeleteTaskResultSchema = z.strictObject({
  status: z.literal("ok"),
});
export type TodoDeleteTaskResult = z.infer<typeof TodoDeleteTaskResultSchema>;
