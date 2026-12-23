// The MCP account tools' plan writes (`plans:write`; docs/MCP.md,
// "Signing in"). An agent changes plans the way another device of
// the person's would: read the stored docs with their revs, apply one
// action with the app's own reducer (Schedule's `plansReducer`, Plan's
// `fourYearReducer`), and push what changed through sync's own `push`, each
// doc with the rev it read as its base. Another device saving in between is
// a conflict: it reads again and retries once, then says so rather than
// overwrite anything. src/server/sync/store.ts stays the only file naming
// the sync table.
//
// Four-year docs come whole, grades included, only so the push keeps them:
// the reducer carries them along, and answers drop them before anything is
// shaped for the agent (V3.md §2.5).
import { z } from "zod";
import { fourYearView, planView } from "~/core/agents/views";
import { snapshotOf } from "~/core/catalog/catalog-index";
import { termLabel } from "~/core/catalog/terms";
import {
  type FourYearAction,
  type FourYearState,
  fourYearReducer,
} from "~/core/four-year/reducer";
import { readTermInput } from "~/core/mcp/terms";
import { mainPlansAfterDelete } from "~/core/plans/main-plan";
import {
  type PlanAction,
  type PlansState,
  plansReducer,
} from "~/core/plans/reducer";
import {
  type MainPlans,
  type Plan,
  PlanNameSchema,
  type SettingsDoc,
  type SyncPushDoc,
  SyncPushDocSchema,
  type TermId,
} from "~/core/schema";
import {
  FOUR_YEAR_MAX_ENTRIES,
  type FourYearDoc,
} from "~/core/schema/four-year";
import { McpTermSchema } from "~/core/schema/mcp";
import { findCourse, findSection } from "../../published";
import { push } from "../../sync/api";
import { docsForChange } from "../../sync/store";
import {
  catalogTerm,
  readCourseCode,
  readSectionKey,
  ToolInputError,
} from "../lookup";
import {
  type AccountTool,
  type AccountToolContext,
  type Annotations,
  answerOf,
  routeContext,
} from "./tools";

type Docs = Awaited<ReturnType<typeof docsForChange>>;

/** What one write changes, or why it changes nothing. */
type Change = { docs: SyncPushDoc[]; answer: unknown } | { unchanged: string };

const CONFLICT = {
  status: "conflict",
  tellThem:
    "Their plans changed on another device at the same moment, so nothing was saved. Read them again and try once more.",
};

/**
 * Builds the change from freshly read docs and pushes it; on a conflict,
 * reads again and builds it once more. `build` throws a ToolInputError for
 * a request that can't apply (no such plan, no such course).
 *
 * Docs save one by one, so a course can go in while its color meets a
 * conflict: once the plan itself is in, the answer is that it saved.
 */
export async function save(
  ctx: AccountToolContext,
  build: (docs: Docs) => Promise<Change> | Change,
): Promise<unknown> {
  let saved: object | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const change = await build(await docsForChange(ctx.data, ctx.user.id));
    if ("unchanged" in change && saved) break;
    if ("unchanged" in change)
      return { status: "unchanged", tellThem: change.unchanged };
    const docs = change.docs.map((d) => SyncPushDocSchema.parse(d));
    const result = await answerOf(
      await push(ctx.env, { docs }, routeContext(ctx)),
    );
    if (result.results.every((r) => r.status === "ok"))
      return { status: "saved", ...(change.answer as object) };
    if (result.results.some((r) => r.status === "too-many-plans"))
      throw new ToolInputError(
        "They have as many plans as Terpsicle keeps. Deleting one they don't need makes room.",
      );
    if (result.results.some((r) => r.kind !== "settings" && r.status === "ok"))
      saved = change.answer as object;
  }
  return saved ? { status: "saved", ...saved } : CONFLICT;
}

const id = () => crypto.randomUUID();
const nowIso = (ctx: AccountToolContext) => ctx.now.toISOString();

// ---------- Schedule's plans ----------

function plansState(docs: Docs): PlansState {
  return {
    plans: docs.plans.map((p) => p.doc),
    blocks: docs.settings?.doc.blocks ?? [],
    colors: docs.settings?.doc.colors ?? {},
  };
}

/** Each term's stored choice of main plan; `mainPlanFor` reads it. */
function mainPlansOf(docs: Docs): Readonly<MainPlans> {
  return docs.settings?.doc.mainPlans ?? {};
}

function planOf(docs: Docs, planId: string): Plan {
  const found = docs.plans.find((p) => p.doc.id === planId)?.doc;
  if (!found)
    throw new ToolInputError(
      `They have no plan ${planId}. terpsicle_list_plans lists their plans and ids.`,
    );
  return found;
}

/** The docs a plan action changed: plans saved, and settings for a new course color. */
function planChange(
  docs: Docs,
  action: PlanAction,
  answer: (next: PlansState) => unknown,
  unchanged: string,
): Change {
  const before = plansState(docs);
  const next = plansReducer(before, action);
  if (next === before) return { unchanged };
  const rev = new Map(docs.plans.map((p) => [p.doc.id, p.rev]));
  const out: SyncPushDoc[] = [];
  for (const plan of next.plans) {
    const old = before.plans.find((p) => p.id === plan.id);
    if (old !== plan)
      out.push({
        kind: "plan",
        id: plan.id,
        baseRev: rev.get(plan.id) ?? 0,
        body: plan,
      });
  }
  // A new course's color lives in the settings doc.
  if (next.colors !== before.colors)
    out.push(...settingsChange(docs, { colors: { ...next.colors } }));
  return { docs: out, answer: answer(next) };
}

/**
 * The settings doc with `patch`, to push. None before its first save: the app
 * makes it, and a color or a main plan alone isn't worth making one here.
 */
function settingsChange(
  docs: Docs,
  patch: Partial<Pick<SettingsDoc, "colors" | "mainPlans">>,
): SyncPushDoc[] {
  if (!docs.settings) return [];
  return [
    {
      kind: "settings",
      id: "settings",
      baseRev: docs.settings.rev,
      body: { ...docs.settings.doc, ...patch },
    },
  ];
}

/**
 * Deletes `plan`, passing main to the next tab as the app does. Docs save one
 * by one, so the plan can go in while the settings meet a conflict: then
 * `docs` no longer has it, and only main is left to pass on, unless another
 * device has chosen a different one since.
 */
function deletePlanChange(docs: Docs, plan: Plan): Change {
  const stored = docs.plans.find((p) => p.doc.id === plan.id);
  const live = docs.plans.map((p) => p.doc);
  const mainPlans = mainPlansOf(docs);
  const next = mainPlansAfterDelete(
    mainPlans,
    stored ? live : [...live, plan],
    plan.id,
  );
  const out: SyncPushDoc[] = [
    ...(stored
      ? [
          {
            kind: "plan" as const,
            id: plan.id,
            baseRev: stored.rev,
            body: null,
          },
        ]
      : []),
    ...(next === mainPlans ? [] : settingsChange(docs, { mainPlans: next })),
  ];
  if (out.length === 0) return { unchanged: "That plan is already gone." };
  return {
    docs: out,
    answer: {
      deleted: { id: plan.id, name: plan.name, term: termLabel(plan.termId) },
    },
  };
}

const PlanId = z
  .string()
  .min(8)
  .max(64)
  .describe("The plan's id, from terpsicle_list_plans.");

const WRITE: Annotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const tool = <S extends z.ZodType>(t: AccountTool<S>): AccountTool<S> => t;

export const PLAN_WRITE_TOOLS = [
  tool({
    name: "terpsicle_create_plan",
    title: "Create a schedule plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      'Start a new, empty schedule plan in a term, after the term\'s other plans (named "Schedule B" and so on unless a name is given). Add courses with terpsicle_add_course.',
    inputSchema: z.object({
      term: McpTermSchema,
      name: PlanNameSchema.optional(),
    }),
    annotations: { ...WRITE, idempotentHint: false },
    run: async (ctx, input) => {
      const { term } = await catalogTerm(ctx.mcp, input.term);
      const planId = id();
      return save(ctx, (docs) =>
        planChange(
          docs,
          {
            type: "plan/create",
            id: planId,
            termId: term.id,
            now: nowIso(ctx),
            ...(input.name ? { name: input.name } : {}),
          },
          (next) => {
            const plan = next.plans.find((p) => p.id === planId);
            return {
              plan: plan ? planView(plan, next.plans, mainPlansOf(docs)) : null,
            };
          },
          "Nothing changed.",
        ),
      );
    },
  }),
  tool({
    name: "terpsicle_rename_plan",
    title: "Rename a schedule plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description: "Rename one of the signed-in person's schedule plans.",
    inputSchema: z.object({ plan_id: PlanId, name: PlanNameSchema }),
    annotations: WRITE,
    run: (ctx, input) =>
      save(ctx, (docs) => {
        const plan = planOf(docs, input.plan_id);
        return planChange(
          docs,
          {
            type: "plan/rename",
            planId: plan.id,
            name: input.name,
            now: nowIso(ctx),
          },
          (next) => ({
            plan: planView(
              next.plans.find((p) => p.id === plan.id) ?? plan,
              next.plans,
              mainPlansOf(docs),
            ),
          }),
          `It's already called ${input.name}.`,
        );
      }),
  }),
  tool({
    name: "terpsicle_delete_plan",
    title: "Delete a schedule plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Delete one of the signed-in person's schedule plans, on every device. There's no undo from here: confirm with them first.",
    inputSchema: z.object({ plan_id: PlanId }),
    annotations: { ...WRITE, destructiveHint: true },
    run: (ctx, input) => {
      // As first read: a retry may find it gone.
      let plan: Plan | null = null;
      return save(ctx, (docs) => {
        plan ??= planOf(docs, input.plan_id);
        return deletePlanChange(docs, plan);
      });
    },
  }),
  tool({
    name: "terpsicle_add_course",
    title: "Add a course to a plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Add a course to one of the signed-in person's schedule plans, placed in a section (like CMSC351-0101) or saved for later when no section is given. A course already in the plan switches to that section; section null saves it for later, which takes away the one it had. Check the week with umd_check_schedule first if it matters.",
    inputSchema: z.object({
      plan_id: PlanId,
      course: z.string().min(1).max(20).describe("Like CMSC351."),
      section: z
        .string()
        .min(1)
        .max(20)
        .nullable()
        .optional()
        .describe(
          "Like CMSC351-0101 or 0101. Omit to add the course without one. Null takes a placed course out of its section and saves it for later.",
        ),
    }),
    annotations: WRITE,
    run: async (ctx, input) => {
      const courseCode = readCourseCode(input.course);
      return save(ctx, async (docs) => {
        const plan = planOf(docs, input.plan_id);
        const term = termLabel(plan.termId);
        const inPlan = plan.courses.some((c) => c.courseCode === courseCode);
        let section = null;
        if (input.section) {
          const key = readSectionKey(
            // The section alone, or with its course: "0101", "CMSC351 0101".
            /^[A-Z0-9]{1,4}$/i.test(input.section.trim())
              ? `${courseCode}-${input.section.trim()}`
              : input.section,
          );
          const found = await findSection(ctx.env.DATA, plan.termId, key);
          if (!found || found.course.code !== courseCode)
            throw new ToolInputError(
              `${key} isn't a section of ${courseCode} in ${term}. umd_get_sections lists them.`,
            );
          section = {
            code: found.section.code,
            snapshot: snapshotOf(found.section),
          };
        } else if (
          !inPlan &&
          !(await findCourse(ctx.env.DATA, plan.termId, courseCode))
        ) {
          throw new ToolInputError(
            `Testudo doesn't list ${courseCode} in ${term}. umd_search_courses finds courses.`,
          );
        }
        return planChange(
          docs,
          inPlan && input.section === null
            ? {
                type: "course/save-for-later",
                planId: plan.id,
                courseCode,
                now: nowIso(ctx),
              }
            : {
                type: "course/add",
                planId: plan.id,
                courseCode,
                section,
                now: nowIso(ctx),
              },
          (next) => ({
            plan: planView(
              next.plans.find((p) => p.id === plan.id) ?? plan,
              next.plans,
              mainPlansOf(docs),
            ),
          }),
          "The plan already has that.",
        );
      });
    },
  }),
  tool({
    name: "terpsicle_remove_course",
    title: "Remove a course from a plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Take a course out of one of the signed-in person's schedule plans, with its section. To keep it without a section, use terpsicle_add_course with section null.",
    inputSchema: z.object({
      plan_id: PlanId,
      course: z.string().min(1).max(20).describe("Like CMSC351."),
    }),
    annotations: { ...WRITE, destructiveHint: true },
    run: (ctx, input) => {
      const courseCode = readCourseCode(input.course);
      return save(ctx, (docs) => {
        const plan = planOf(docs, input.plan_id);
        return planChange(
          docs,
          {
            type: "course/remove",
            planId: plan.id,
            courseCode,
            now: nowIso(ctx),
          },
          (next) => ({
            plan: planView(
              next.plans.find((p) => p.id === plan.id) ?? plan,
              next.plans,
              mainPlansOf(docs),
            ),
          }),
          `${courseCode} isn't in that plan.`,
        );
      });
    },
  }),
  tool({
    name: "terpsicle_set_registered",
    title: "Mark a section registered",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Mark one of a plan's placed sections as registered on Testudo (or not), as the Register tab does. It only records what they did on Testudo; it registers them for nothing.",
    inputSchema: z.object({
      plan_id: PlanId,
      section: z.string().min(1).max(20).describe("Like CMSC351-0101."),
      registered: z.boolean().default(true),
    }),
    annotations: WRITE,
    run: (ctx, input) => {
      const sectionKey = readSectionKey(input.section);
      return save(ctx, (docs) => {
        const plan = planOf(docs, input.plan_id);
        const placed = plan.courses.some(
          (c) =>
            c.sectionCode && `${c.courseCode}-${c.sectionCode}` === sectionKey,
        );
        if (!placed)
          throw new ToolInputError(
            `${sectionKey} isn't placed in that plan. Add it with terpsicle_add_course first.`,
          );
        return planChange(
          docs,
          {
            type: "section/registered",
            planId: plan.id,
            sectionKey,
            registered: input.registered,
            now: nowIso(ctx),
          },
          (next) => ({
            plan: planView(
              next.plans.find((p) => p.id === plan.id) ?? plan,
              next.plans,
              mainPlansOf(docs),
            ),
          }),
          "Nothing changed.",
        );
      });
    },
  }),

  // ---------- Plan's four-year plans ----------

  tool({
    name: "terpsicle_add_four_year_course",
    title: "Add a course to a four-year plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Add a course to a semester of one of the signed-in person's four-year plans (from terpsicle_get_four_year_plan), at the end of that semester.",
    inputSchema: z.object({
      plan_id: PlanId.describe("The four-year plan's id."),
      term: z
        .string()
        .min(1)
        .max(20)
        .describe('The semester: a name like "Fall 2027", or an id (YYYYMM).'),
      course: z.string().min(1).max(20).describe("Like CMSC351."),
    }),
    annotations: { ...WRITE, idempotentHint: false },
    run: (ctx, input) => {
      const code = readCourseCode(input.course);
      const term = readFourYearTerm(input.term);
      return save(ctx, (docs) =>
        fourYearChange(docs, input.plan_id, {
          type: "add",
          docId: input.plan_id,
          entry: {
            kind: "course",
            id: id(),
            term,
            code,
            credits: null,
            genEdChoices: {},
            source: "typed",
            transcript: null,
          },
          now: nowIso(ctx),
        }),
      );
    },
  }),
  tool({
    name: "terpsicle_move_four_year_entry",
    title: "Move a course in a four-year plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Move a course or placeholder to another semester of a four-year plan, at its end. Entry ids come from terpsicle_get_four_year_plan.",
    inputSchema: z.object({
      plan_id: PlanId.describe("The four-year plan's id."),
      entry_id: z.string().min(8).max(64),
      term: z
        .string()
        .min(1)
        .max(20)
        .describe('The semester: "Fall 2027" or YYYYMM.'),
    }),
    annotations: WRITE,
    run: (ctx, input) => {
      const term = readFourYearTerm(input.term);
      return save(ctx, (docs) =>
        fourYearChange(docs, input.plan_id, {
          type: "move",
          docId: input.plan_id,
          entryId: input.entry_id,
          term,
          now: nowIso(ctx),
        }),
      );
    },
  }),
  tool({
    name: "terpsicle_remove_four_year_entry",
    title: "Remove a course from a four-year plan",
    scope: "plans:write",
    routes: ["sync/push"],
    description:
      "Take a course, placeholder or credit out of a four-year plan, on every device. There's no undo from here.",
    inputSchema: z.object({
      plan_id: PlanId.describe("The four-year plan's id."),
      entry_id: z.string().min(8).max(64),
    }),
    annotations: { ...WRITE, destructiveHint: true },
    run: (ctx, input) =>
      save(ctx, (docs) =>
        fourYearChange(docs, input.plan_id, {
          type: "remove",
          docId: input.plan_id,
          entryId: input.entry_id,
          now: nowIso(ctx),
        }),
      ),
  }),
] as const satisfies readonly AccountTool[];

/** A four-year column: a term id or name, listed by Testudo or not. */
function readFourYearTerm(input: string): TermId {
  const termId = readTermInput(input);
  if (!termId)
    throw new ToolInputError(
      `"${input}" isn't a semester. Write a name like "Fall 2027" or an id (YYYYMM).`,
    );
  return termId;
}

function withoutGrades(doc: FourYearDoc) {
  const { grades: _, ...rest } = doc;
  return rest;
}

function fourYearChange(
  docs: Docs,
  docId: string,
  action: FourYearAction,
): Change {
  const stored = docs.fourYear.find((d) => d.doc.id === docId);
  if (!stored)
    throw new ToolInputError(
      `They have no four-year plan ${docId}. terpsicle_get_four_year_plan lists them.`,
    );
  if (
    action.type === "add" &&
    stored.doc.entries.length >= FOUR_YEAR_MAX_ENTRIES
  )
    throw new ToolInputError(
      `A four-year plan holds up to ${FOUR_YEAR_MAX_ENTRIES} courses. Remove one to add another.`,
    );
  const before: FourYearState = { docs: docs.fourYear.map((d) => d.doc) };
  const next = fourYearReducer(before, action);
  const changed = next.docs.find((d) => d.id === docId);
  if (next === before || !changed || changed === stored.doc)
    return {
      unchanged:
        "Nothing changed: check the entry id and semester with terpsicle_get_four_year_plan.",
    };
  return {
    docs: [
      { kind: "four-year", id: docId, baseRev: stored.rev, body: changed },
    ],
    answer: { plan: fourYearView(withoutGrades(changed)) },
  };
}
