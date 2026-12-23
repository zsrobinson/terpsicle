// The MCP server's account tools (docs/MCP.md, "Signing in"):
// one person's Terpsicle, for an app they connected. Every tool works on
// the account its token was granted by, and only that one: the context is
// built from the token (./handler.ts), and no tool takes an account, user
// or directory ID. Each names the scope it needs and the JSON API routes it
// stands in for (./ledger.ts holds every signed-in route to a tool or a
// written reason it has none).
//
// Tools call the same service functions as the app's routes, with the
// token's account as the session, so an agent's change is the app's change.
import { z } from "zod";
import type { AgentScope } from "~/core/agents/scopes";
import { fourYearView, plansView, settingsView } from "~/core/agents/views";
import { addDays } from "~/core/ics/dates";
import { CourseCodeSchema, IsoDateSchema } from "~/core/schema";
import {
  TODO_LIST_MAX_DAYS,
  TODO_MAX_HIDDEN,
  TodoDeleteTaskInputSchema,
  TodoDoneInputSchema,
  TodoDueTimeSchema,
  TodoHideCourseInputSchema,
  TodoListInputSchema,
  TodoSaveTaskInputSchema,
  TodoTaskUidSchema,
} from "~/core/schema/todo-api";
import { newYorkDateOf } from "~/core/time/zones";
import { hidingKeys, NO_COURSE_KEY } from "~/core/todo/list";
import { taskFieldsOf } from "~/core/todo/tasks";
import type { IdentityRouteContext } from "../../auth/api";
import type { AuthUser } from "../../auth/session";
import { getSettings as notificationSettings } from "../../notifications/api";
import type { UserData } from "../../security/user-keys";
import { agentDocsOf } from "../../sync/store";
import {
  deleteTask,
  done,
  hideCourse,
  saveTask,
  list as todoList,
} from "../../todo/service";
import { hasItem, hiddenCourses, listItems, listTasks } from "../../todo/store";
import type { McpData } from "../data";
import { ToolInputError } from "../lookup";

/** What every tool gets: the token's account, and nothing to name another. */
export interface AccountToolContext {
  env: Env;
  user: AuthUser;
  data: UserData;
  mcp: McpData;
  now: Date;
  origin: string;
  /** The MCP request: its host decides test mode, as the app's routes' does. */
  request: Request;
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface Annotations {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint: boolean;
  openWorldHint: false;
}

export interface AccountTool<S extends z.ZodType = z.ZodType> {
  name: string;
  title: string;
  description: string;
  scope: AgentScope;
  /** The `/api/*` routes this tool stands in for (./ledger.ts). */
  routes: readonly string[];
  inputSchema: S;
  annotations: Annotations;
  // A method, so a tool with its own input type still counts as an AccountTool.
  run(ctx: AccountToolContext, input: z.infer<S>): Promise<unknown>;
}

const tool = <S extends z.ZodType>(t: AccountTool<S>): AccountTool<S> => t;

const READ: Annotations = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: false,
};
const WRITE: Annotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** The app's routes' context, with the token's account as the session. */
export function routeContext(ctx: AccountToolContext): IdentityRouteContext {
  return {
    now: ctx.now,
    waitUntil: ctx.waitUntil,
    request: ctx.request,
    session: { user: ctx.user, sessionId: "agent" },
  };
}

/** What an app route's error means for an agent, in words it can pass on. */
const ROUTE_ERRORS: Record<string, string> = {
  unavailable:
    "That part of Terpsicle is off or can't be reached right now. Try again later.",
  "rate-limited": "Too many changes at once. Wait a few minutes and try again.",
  "invalid-input": "Terpsicle didn't accept that input.",
};

/** A route's answer, or its error as the tool's answer. */
export async function answerOf<T>(result: T | Response): Promise<T> {
  if (!(result instanceof Response)) return result;
  const body = z
    .object({ error: z.string() })
    .safeParse(await result.json().catch(() => null));
  const code = body.success ? body.data.error : "unavailable";
  throw new ToolInputError(
    ROUTE_ERRORS[code] ?? "Terpsicle couldn't do that just now.",
  );
}

/**
 * A tool's input held to its route's own schema, so a tool never accepts
 * more than the app's route would (ranges, lengths, formats).
 */
function routeInput<S extends z.ZodType>(
  schema: S,
  value: unknown,
): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new ToolInputError(
    `Terpsicle didn't accept that${issue ? `: ${issue.message}` : ""}.`,
  );
}

const NoInput = z.object({});

const TodoRange = z.object({
  from: IsoDateSchema.optional().describe(
    "First day (YYYY-MM-DD, New York's calendar). Default: today.",
  ),
  to: IsoDateSchema.optional().describe(
    `Last day, at most ${TODO_LIST_MAX_DAYS} days after from. Default: two weeks after from.`,
  ),
});

const SaveTaskInput = z.object({
  uid: TodoTaskUidSchema.optional().describe(
    "An own task's uid (own-…) to change it: anything left out stays as it is. Omit to add a new task.",
  ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe("Needed for a new task."),
  course: CourseCodeSchema.nullable()
    .optional()
    .describe("The course it's for, like CMSC351. Null for none."),
  dueDate: IsoDateSchema.nullable()
    .optional()
    .describe(
      "YYYY-MM-DD on New York's calendar. Null for no date, and so no time.",
    ),
  dueTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional()
    .describe("HH:MM, 24-hour, New York time. Needs a date; null for all day."),
});

/** "14:30" → minutes after midnight. */
function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return TodoDueTimeSchema.parse((h ?? 0) * 60 + (m ?? 0));
}

/**
 * The app's routes answer "ok" for a uid the person doesn't have (their
 * screens only name what they show); an agent can mistype one, and would
 * then tell them it's done.
 */
function noItem(uid: string): ToolInputError {
  return new ToolInputError(
    `Nothing changed: they have no Todo item ${uid}. It may have left ELMS or been deleted. terpsicle_list_todo lists their items and uids.`,
  );
}

/** Whether hiding or showing `key` reaches any of their items, whenever it's due. */
async function isTodoCourse(
  ctx: AccountToolContext,
  key: string,
): Promise<boolean> {
  // What has no course is grouped, but isn't a course: hidden, it would take
  // their own tasks with it, and Todo has no way to do that.
  if (key === NO_COURSE_KEY) return false;
  const keys = new Set([key]);
  const items = [
    ...(await listItems(ctx.data, ctx.user.id, null)),
    ...(await listTasks(ctx.data, ctx.user.id, null, { undated: true })),
  ];
  // Every code an item carries counts, so which one their plans pick doesn't.
  return items.some((item) => hidingKeys(item, keys, new Set()).length > 0);
}

export const ACCOUNT_TOOLS = [
  tool({
    name: "terpsicle_list_plans",
    title: "List my schedule plans",
    scope: "read",
    routes: ["sync/pull"],
    description:
      "The signed-in person's schedule plans from Terpsicle's Schedule, newest term first: each plan's name, term, whether it's their main plan for the term, and its courses with the section placed (null when saved for later) and whether they marked it registered. Use umd_get_sections or umd_check_schedule on the public server for times and seats.",
    inputSchema: NoInput,
    annotations: READ,
    run: async (ctx) => {
      const { plans, settings } = await agentDocsOf(ctx.data, ctx.user.id);
      return { plans: plansView(plans, settings?.mainPlans ?? {}) };
    },
  }),
  tool({
    name: "terpsicle_get_four_year_plan",
    title: "Get my four-year plan",
    scope: "read",
    routes: ["sync/pull"],
    description:
      "The signed-in person's four-year plans from Terpsicle's Plan: each semester's courses, placeholders (like CMSC4XX or any DSHS course) and credit from before UMD. Grades are never included.",
    inputSchema: NoInput,
    annotations: READ,
    run: async (ctx) => {
      const { fourYear } = await agentDocsOf(ctx.data, ctx.user.id);
      return { plans: fourYear.map(fourYearView) };
    },
  }),
  tool({
    name: "terpsicle_get_settings",
    title: "Get my settings",
    scope: "read",
    routes: ["sync/pull"],
    description:
      "The signed-in person's settings that change what fits: walking pace and accessible routes, extra minutes between classes, busy times they blocked off each term (work, practice) and each term's main plan.",
    inputSchema: NoInput,
    annotations: READ,
    run: async (ctx) => {
      const { plans, settings } = await agentDocsOf(ctx.data, ctx.user.id);
      return settingsView(settings, plans);
    },
  }),
  tool({
    name: "terpsicle_get_notification_settings",
    title: "Get my notification settings",
    scope: "read",
    routes: ["notifications/settings"],
    description:
      "How Terpsicle reaches the signed-in person: which notifications (seat openings, Chat mentions and replies, Todo's Due tomorrow) go to their inbox, push and email. Changing them stays in Terpsicle's Settings.",
    inputSchema: NoInput,
    annotations: READ,
    run: async (ctx) =>
      answerOf(await notificationSettings(ctx.env, routeContext(ctx))),
  }),
  tool({
    name: "terpsicle_list_todo",
    title: "List my Todo",
    scope: "read",
    routes: ["todo/list"],
    description:
      "The signed-in person's Todo: ELMS assignments and events, and their own tasks, due in a range of days (default the next two weeks), with which are done. Own tasks with no date are always listed. Each item's uid is what terpsicle_set_task_done and the task tools take.",
    inputSchema: TodoRange,
    annotations: READ,
    run: async (ctx, input) => {
      const from = input.from ?? newYorkDateOf(ctx.now.getTime());
      const to = input.to ?? addDays(from, 13);
      return answerOf(
        await todoList(
          ctx.env,
          routeInput(TodoListInputSchema, { from, to }),
          routeContext(ctx),
        ),
      );
    },
  }),
  tool({
    name: "terpsicle_save_task",
    title: "Add or change a Todo task",
    scope: "todo:write",
    routes: ["todo/save-task"],
    description:
      "Add one of the signed-in person's own Todo tasks, or change one (pass its uid and only what changes; null clears a course, date or time). Own tasks stay in Terpsicle; nothing goes to ELMS. Dates are New York's.",
    inputSchema: SaveTaskInput,
    annotations: { ...WRITE, idempotentHint: false },
    run: async (ctx, input) => {
      const { uid } = input;
      const tasks = uid
        ? await listTasks(ctx.data, ctx.user.id, null, { undated: true })
        : [];
      const task = tasks.find((t) => t.uid === uid);
      if (uid && !task) throw noItem(uid);
      const before = task ? taskFieldsOf(task) : null;
      const title = input.title ?? before?.title;
      if (title === undefined)
        throw new ToolInputError("A new task needs a title.");
      const dueDate =
        input.dueDate === undefined ? (before?.dueDate ?? null) : input.dueDate;
      if (input.dueTime && !dueDate)
        throw new ToolInputError("A dueTime needs a dueDate.");
      const dueTime =
        input.dueTime === undefined
          ? (before?.dueTime ?? null)
          : input.dueTime && minutesOf(input.dueTime);
      const result = await answerOf(
        await saveTask(
          ctx.env,
          routeInput(TodoSaveTaskInputSchema, {
            uid: uid ?? `own-${crypto.randomUUID()}`,
            title,
            courseCode:
              input.course === undefined
                ? (before?.courseCode ?? null)
                : input.course,
            dueDate,
            // No date, no time: clearing the date takes the kept time too.
            dueTime: dueDate === null ? null : dueTime,
          }),
          routeContext(ctx),
        ),
      );
      if (result.status === "out-of-range")
        throw new ToolInputError(
          "That date is too far from today for a task. Pick one within the next year.",
        );
      if (result.status === "too-many")
        throw new ToolInputError(
          "They have as many own tasks as Terpsicle keeps. Deleting finished ones makes room.",
        );
      return result;
    },
  }),
  tool({
    name: "terpsicle_set_task_done",
    title: "Check off a Todo item",
    scope: "todo:write",
    routes: ["todo/done"],
    description:
      "Mark one of the signed-in person's Todo items done, or not done, by its uid from terpsicle_list_todo. Works for ELMS items and own tasks; ELMS itself isn't changed.",
    inputSchema: z.object({
      uid: z.string().min(1).max(200),
      done: z.boolean().default(true),
    }),
    annotations: WRITE,
    run: async (ctx, input) => {
      const has = await hasItem(ctx.env.DB, ctx.user.id, input.uid);
      const result = await answerOf(
        await done(
          ctx.env,
          routeInput(TodoDoneInputSchema, input),
          routeContext(ctx),
        ),
      );
      if (!has) throw noItem(input.uid);
      return result;
    },
  }),
  tool({
    name: "terpsicle_delete_task",
    title: "Delete a Todo task",
    scope: "todo:write",
    routes: ["todo/delete-task"],
    description:
      "Delete one of the signed-in person's own Todo tasks by its uid (own-…). ELMS items can't be deleted, only checked off. There's no undo from here.",
    inputSchema: z.object({ uid: TodoTaskUidSchema }),
    annotations: { ...WRITE, destructiveHint: true },
    run: async (ctx, input) => {
      const has = await hasItem(ctx.env.DB, ctx.user.id, input.uid);
      const result = await answerOf(
        await deleteTask(
          ctx.env,
          routeInput(TodoDeleteTaskInputSchema, input),
          routeContext(ctx),
        ),
      );
      if (!has) throw noItem(input.uid);
      return result;
    },
  }),
  tool({
    name: "terpsicle_hide_todo_course",
    title: "Hide or show a course in Todo",
    scope: "todo:write",
    routes: ["todo/hide-course"],
    description:
      "Hide one of the signed-in person's ELMS courses from their Todo (a course they dropped, or a club), or show it again. key is the item's courseCode, or its courseLabel when it has no code.",
    inputSchema: z.object({
      key: z.string().min(1).max(300),
      hidden: z.boolean().default(true),
    }),
    annotations: WRITE,
    run: async (ctx, input) => {
      const { key } = input;
      const hidden = await hiddenCourses(ctx.env.DB, ctx.user.id);
      // One they hid can be shown again after its items are gone.
      if (!hidden.includes(key) && !(await isTodoCourse(ctx, key)))
        throw new ToolInputError(
          `Nothing changed: no item in their Todo is in "${key}". Use an item's courseCode from terpsicle_list_todo, or its courseLabel when it has no code.`,
        );
      const result = await answerOf(
        await hideCourse(
          ctx.env,
          routeInput(TodoHideCourseInputSchema, input),
          routeContext(ctx),
        ),
      );
      if (
        input.hidden &&
        !(await hiddenCourses(ctx.env.DB, ctx.user.id)).includes(key)
      )
        throw new ToolInputError(
          `Nothing changed: they've hidden ${TODO_MAX_HIDDEN} courses, the most Todo keeps. Showing one again makes room.`,
        );
      return result;
    },
  }),
] as const satisfies readonly AccountTool[];
