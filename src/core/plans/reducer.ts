import {
  nextCourseColor,
  paintedColor,
  planCourseColors,
  planCourseMeetings,
} from "../color/color";
import type {
  Block,
  CourseCode,
  CourseColor,
  IsoDateTime,
  LocalId,
  Meeting,
  Plan,
  PlanCourse,
  SectionCode,
  SectionKey,
  SectionSnapshot,
  TermId,
} from "../schema";
import { parseSectionKey, sectionKey } from "../schema";
import { tabsInTerm } from "./main-plan";
import { cleanPlanName, copyName, nextPlanName } from "./naming";

// The pure reducer behind the plans store. Everything a person can undo goes
// through here: plans, blocks (per term) and course colors (global, with a
// plan's own hue for a course where it can't wear its global one).
// Ids and times come in on the action, so the reducer stays pure; an action
// that changes nothing returns the same state object, so it isn't pushed on
// the undo stack.

export type PlansState = {
  readonly plans: readonly Plan[];
  readonly blocks: readonly Block[];
  readonly colors: Readonly<Record<CourseCode, CourseColor>>;
};

export const EMPTY_PLANS_STATE: PlansState = {
  plans: [],
  blocks: [],
  colors: {},
};

export type PlacedSection = {
  readonly code: SectionCode;
  readonly snapshot: SectionSnapshot;
};

export type PlanAction =
  /** A new plan at the end of the term's tabs. Name defaults to the next "Schedule X". */
  | {
      type: "plan/create";
      id: LocalId;
      termId: TermId;
      now: IsoDateTime;
      name?: string;
      courses?: readonly PlanCourse[];
      /**
       * The hue each course is shown in, kept as is ("Save a copy" of a shared
       * schedule keeps the hues the link showed). A course without one gets its
       * color as an add would.
       */
      colors?: Readonly<Partial<Record<CourseCode, CourseColor>>>;
    }
  /** Courses put in an empty plan, in the hues they're shown in. One with any course of its own is left alone. */
  | {
      type: "plan/fill";
      planId: LocalId;
      courses: readonly PlanCourse[];
      colors?: Readonly<Partial<Record<CourseCode, CourseColor>>>;
      now: IsoDateTime;
    }
  /** "Copy of X", in the same term, right after it. */
  | { type: "plan/duplicate"; planId: LocalId; id: LocalId; now: IsoDateTime }
  | { type: "plan/rename"; planId: LocalId; name: string; now: IsoDateTime }
  | { type: "plan/delete"; planId: LocalId }
  /** Moves a plan tab to `toIndex` among its term's plans. */
  | { type: "plan/move"; planId: LocalId; toIndex: number }
  /** Adds a course placed in a section, or saved for later (`section: null`). An existing course is switched instead. */
  | {
      type: "course/add";
      planId: LocalId;
      courseCode: CourseCode;
      section: PlacedSection | null;
      now: IsoDateTime;
      /**
       * Every section's meetings (`courseMeetings`): what its dot and ghosts
       * were shown with. Its color keeps clear of its placed section's
       * neighbours first, then of these (`nextCourseColor`). Without them
       * (an MCP client, Plan's handoff), its placed section's.
       */
      meetings?: readonly Meeting[];
    }
  | {
      type: "course/remove";
      planId: LocalId;
      courseCode: CourseCode;
      now: IsoDateTime;
    }
  /** Switches a placed course's section, or places a saved one. */
  | {
      type: "course/switch";
      planId: LocalId;
      courseCode: CourseCode;
      section: PlacedSection;
      now: IsoDateTime;
    }
  | {
      type: "course/save-for-later";
      planId: LocalId;
      courseCode: CourseCode;
      now: IsoDateTime;
    }
  /** Moves a course to `toIndex` in the Courses tab. */
  | {
      type: "course/move";
      planId: LocalId;
      courseCode: CourseCode;
      toIndex: number;
      now: IsoDateTime;
    }
  /** "Keep new times": takes the catalog's current section into the snapshot. */
  | {
      type: "course/accept-change";
      planId: LocalId;
      courseCode: CourseCode;
      snapshot: SectionSnapshot;
      now: IsoDateTime;
    }
  /**
   * Marks one of the plan's placed sections Registered (or not). Keys of
   * sections no longer placed are dropped at the same time.
   */
  | {
      type: "section/registered";
      planId: LocalId;
      sectionKey: SectionKey;
      registered: boolean;
      now: IsoDateTime;
    }
  /**
   * A course's color, picked. In `planId`, where that plan holds its own hue
   * for the course, that hue changes; otherwise its global color does.
   */
  | {
      type: "color/set";
      courseCode: CourseCode;
      color: CourseColor;
      planId?: LocalId;
    }
  | { type: "block/add"; block: Block }
  | {
      type: "block/update";
      blockId: LocalId;
      patch: Partial<Pick<Block, "label" | "days" | "start" | "end">>;
    }
  | { type: "block/remove"; blockId: LocalId };

/**
 * A term's plans in tab order: ties (two devices each made one) the way the
 * main plan breaks them, so it's the first tab everywhere.
 */
export function plansInTerm(state: PlansState, termId: TermId): Plan[] {
  return tabsInTerm(state.plans, termId);
}

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [item] = out.splice(from, 1);
  if (item === undefined) return out;
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
  return out;
}

function updatePlan(
  state: PlansState,
  planId: LocalId,
  now: IsoDateTime,
  change: (courses: readonly PlanCourse[]) => readonly PlanCourse[],
): PlansState {
  const plan = state.plans.find((p) => p.id === planId);
  if (!plan) return state;
  const courses = change(plan.courses);
  if (courses === plan.courses) return state;
  return {
    ...state,
    plans: state.plans.map((p) =>
      p === plan ? { ...p, courses: [...courses], updatedAt: now } : p,
    ),
  };
}

/** The plan's placed sections' keys. */
function placedKeys(plan: Plan): Set<SectionKey> {
  return new Set(
    plan.courses.flatMap((c) =>
      c.sectionCode === null ? [] : [sectionKey(c.courseCode, c.sectionCode)],
    ),
  );
}

function setRegistered(
  state: PlansState,
  action: Extract<PlanAction, { type: "section/registered" }>,
): PlansState {
  const plan = state.plans.find((p) => p.id === action.planId);
  if (!plan) return state;
  const placed = placedKeys(plan);
  const before = plan.registered ?? [];
  const kept = before.filter(
    (k) => placed.has(k) && (action.registered || k !== action.sectionKey),
  );
  const next =
    action.registered &&
    placed.has(action.sectionKey) &&
    !kept.includes(action.sectionKey)
      ? [...kept, action.sectionKey]
      : kept;
  if (next.length === before.length && next.every((k, i) => k === before[i]))
    return state;
  const updated: Plan = { ...withMarks(plan, next), updatedAt: action.now };
  return {
    ...state,
    plans: state.plans.map((p) => (p === plan ? updated : p)),
  };
}

/** A plan with these Registered marks: no field when there are none. */
function withMarks(plan: Plan, registered: SectionKey[]): Plan {
  const { registered: _, ...rest } = plan;
  return registered.length > 0 ? { ...rest, registered } : rest;
}

/** A plan with none of a course's sections marked Registered. */
function withoutMarks(plan: Plan, courseCode: CourseCode): Plan {
  return withMarks(
    plan,
    (plan.registered ?? []).filter(
      (k) => parseSectionKey(k)?.courseCode !== courseCode,
    ),
  );
}

/** A plan with its own hue for a course set (`color`) or dropped (null). */
function withPlanColor(
  plan: Plan,
  courseCode: CourseCode,
  color: CourseColor | null,
): Plan {
  if ((plan.colors?.[courseCode] ?? null) === color) return plan;
  const { [courseCode]: _, ...rest } = plan.colors ?? {};
  const colors = color === null ? rest : { ...rest, [courseCode]: color };
  const { colors: __, ...without } = plan;
  return Object.keys(colors).length > 0 ? { ...without, colors } : without;
}

/**
 * Stores `color` as a course's hue in a plan: as its global color if it has
 * none yet and no other plan holds it (its color on later schedules), else,
 * where its global color paints otherwise or another plan paints it from none,
 * as the plan's own. No other course on any schedule changes hue: a new global
 * color would repaint a course another plan holds without one.
 */
function pinColor(
  state: PlansState,
  planId: LocalId,
  courseCode: CourseCode,
  color: CourseColor,
): PlansState {
  const plan = state.plans.find((p) => p.id === planId);
  if (!plan) return state;
  const global = state.colors[courseCode];
  const elsewhere = state.plans.some(
    (p) =>
      p.id !== planId &&
      !p.colors?.[courseCode] &&
      p.courses.some((c) => c.courseCode === courseCode),
  );
  const asGlobal = !global && !elsewhere;
  const colors = asGlobal
    ? { ...state.colors, [courseCode]: color }
    : state.colors;
  const own =
    asGlobal || (global && paintedColor(global) === paintedColor(color))
      ? null
      : color;
  const next = withPlanColor(plan, courseCode, own);
  if (colors === state.colors && next === plan) return state;
  return {
    ...state,
    colors,
    plans:
      next === plan
        ? state.plans
        : state.plans.map((p) => (p === plan ? next : p)),
  };
}

/**
 * Gives a course its hue as it joins a plan, once: `nextCourseColor` against
 * the plan's other courses as they paint, which is what its dot and ghosts
 * showed (`colorForNewCourse`). Its global color where that's unused here while
 * a hue is, and clear of its neighbours; else the hue `nextCourseColor` ranks
 * best, on this plan only. No other course's color moves.
 */
function withColor(
  state: PlansState,
  planId: LocalId,
  courseCode: CourseCode,
  meetings?: readonly Meeting[],
): PlansState {
  const plan = state.plans.find((p) => p.id === planId);
  const entry = plan?.courses.find((c) => c.courseCode === courseCode);
  if (!plan || !entry) return state;
  const others = plan.courses.filter((c) => c.courseCode !== courseCode);
  const painted = planCourseColors({ ...plan, courses: others }, state.colors);
  const placed = planCourseMeetings(entry).meetings;
  const color = nextCourseColor(
    others.flatMap((c) => {
      const own = painted[c.courseCode];
      return own === undefined
        ? []
        : [{ color: own, meetings: planCourseMeetings(c).meetings }];
    }),
    meetings ?? placed,
    placed,
    state.colors[courseCode],
  );
  return pinColor(state, planId, courseCode, color);
}

/** A plan whose courses all came at once: each in the hue it was shown in (`colors`), or as an add would pick it. */
function withColors(
  state: PlansState,
  plan: Plan,
  colors: Readonly<Partial<Record<CourseCode, CourseColor>>> | undefined,
): PlansState {
  return plan.courses.reduce((next, { courseCode }) => {
    const shown = colors?.[courseCode];
    return shown
      ? pinColor(next, plan.id, courseCode, shown)
      : withColor(next, plan.id, courseCode);
  }, state);
}

function setSection(
  courses: readonly PlanCourse[],
  courseCode: CourseCode,
  section: PlacedSection | null,
): readonly PlanCourse[] {
  const i = courses.findIndex((c) => c.courseCode === courseCode);
  if (i === -1) return courses;
  const current = courses[i];
  if (section === null && current?.sectionCode === null) return courses;
  const next: PlanCourse = section
    ? { courseCode, sectionCode: section.code, snapshot: section.snapshot }
    : { courseCode, sectionCode: null, snapshot: null };
  return courses.map((c, k) => (k === i ? next : c));
}

function renumber(
  state: PlansState,
  termId: TermId,
  ordered: readonly Plan[],
): PlansState {
  const order = new Map(ordered.map((p, i) => [p.id, i]));
  return {
    ...state,
    plans: state.plans.map((p) =>
      p.termId === termId && order.get(p.id) !== p.order
        ? { ...p, order: order.get(p.id) ?? p.order }
        : p,
    ),
  };
}

export function plansReducer(
  state: PlansState,
  action: PlanAction,
): PlansState {
  switch (action.type) {
    case "plan/create": {
      if (state.plans.some((p) => p.id === action.id)) return state;
      const inTerm = plansInTerm(state, action.termId);
      const name =
        (action.name !== undefined ? cleanPlanName(action.name) : null) ??
        nextPlanName(inTerm.map((p) => p.name));
      const plan: Plan = {
        id: action.id,
        termId: action.termId,
        name,
        order: inTerm.reduce((max, p) => Math.max(max, p.order + 1), 0),
        createdAt: action.now,
        updatedAt: action.now,
        courses: [...(action.courses ?? [])],
      };
      return withColors(
        { ...state, plans: [...state.plans, plan] },
        plan,
        action.colors,
      );
    }
    case "plan/fill": {
      const plan = state.plans.find((p) => p.id === action.planId);
      if (!plan || plan.courses.length > 0 || action.courses.length === 0)
        return state;
      const filled: Plan = {
        ...plan,
        courses: [...action.courses],
        updatedAt: action.now,
      };
      return withColors(
        {
          ...state,
          plans: state.plans.map((p) => (p === plan ? filled : p)),
        },
        filled,
        action.colors,
      );
    }
    case "plan/duplicate": {
      const source = state.plans.find((p) => p.id === action.planId);
      if (!source || state.plans.some((p) => p.id === action.id)) return state;
      const inTerm = plansInTerm(state, source.termId);
      const copy: Plan = {
        ...source,
        id: action.id,
        name: copyName(
          source.name,
          inTerm.map((p) => p.name),
        ),
        createdAt: action.now,
        updatedAt: action.now,
        courses: source.courses.map((c) => ({ ...c })),
      };
      const ordered = [...inTerm];
      ordered.splice(ordered.indexOf(source) + 1, 0, copy);
      return renumber(
        { ...state, plans: [...state.plans, copy] },
        source.termId,
        ordered,
      );
    }
    case "plan/rename": {
      const name = cleanPlanName(action.name);
      const plan = state.plans.find((p) => p.id === action.planId);
      if (!plan || name === null || name === plan.name) return state;
      return {
        ...state,
        plans: state.plans.map((p) =>
          p === plan ? { ...p, name, updatedAt: action.now } : p,
        ),
      };
    }
    case "plan/delete": {
      if (!state.plans.some((p) => p.id === action.planId)) return state;
      return {
        ...state,
        plans: state.plans.filter((p) => p.id !== action.planId),
      };
    }
    case "plan/move": {
      const plan = state.plans.find((p) => p.id === action.planId);
      if (!plan) return state;
      const inTerm = plansInTerm(state, plan.termId);
      const from = inTerm.indexOf(plan);
      const to = Math.max(0, Math.min(action.toIndex, inTerm.length - 1));
      if (from === to) return state;
      return renumber(state, plan.termId, move(inTerm, from, to));
    }
    case "course/add": {
      const plan = state.plans.find((p) => p.id === action.planId);
      if (!plan) return state;
      if (plan.courses.some((c) => c.courseCode === action.courseCode)) {
        return action.section
          ? plansReducer(state, {
              ...action,
              type: "course/switch",
              section: action.section,
            })
          : state;
      }
      const entry: PlanCourse = action.section
        ? {
            courseCode: action.courseCode,
            sectionCode: action.section.code,
            snapshot: action.section.snapshot,
          }
        : { courseCode: action.courseCode, sectionCode: null, snapshot: null };
      const added = updatePlan(state, action.planId, action.now, (cs) => [
        ...cs,
        entry,
      ]);
      return withColor(
        added,
        action.planId,
        action.courseCode,
        action.meetings,
      );
    }
    case "course/remove": {
      const removed = updatePlan(state, action.planId, action.now, (cs) =>
        cs.some((c) => c.courseCode === action.courseCode)
          ? cs.filter((c) => c.courseCode !== action.courseCode)
          : cs,
      );
      // Its hue and Registered mark here go with it: added again, it's
      // picked afresh, and nobody has said they're in it.
      if (removed === state) return state;
      return {
        ...removed,
        plans: removed.plans.map((p) =>
          p.id === action.planId
            ? withoutMarks(
                withPlanColor(p, action.courseCode, null),
                action.courseCode,
              )
            : p,
        ),
      };
    }
    case "course/switch":
      return updatePlan(state, action.planId, action.now, (cs) => {
        const current = cs.find((c) => c.courseCode === action.courseCode);
        if (current?.sectionCode === action.section.code) return cs;
        return setSection(cs, action.courseCode, action.section);
      });
    case "course/save-for-later":
      return updatePlan(state, action.planId, action.now, (cs) =>
        setSection(cs, action.courseCode, null),
      );
    case "course/move":
      return updatePlan(state, action.planId, action.now, (cs) => {
        const from = cs.findIndex((c) => c.courseCode === action.courseCode);
        const to = Math.max(0, Math.min(action.toIndex, cs.length - 1));
        return from === -1 || from === to ? cs : move(cs, from, to);
      });
    case "course/accept-change":
      return updatePlan(state, action.planId, action.now, (cs) => {
        const current = cs.find((c) => c.courseCode === action.courseCode);
        if (!current || current.sectionCode === null) return cs;
        return setSection(cs, action.courseCode, {
          code: current.sectionCode,
          snapshot: action.snapshot,
        });
      });
    case "section/registered":
      return setRegistered(state, action);
    case "color/set": {
      const plan = action.planId
        ? state.plans.find((p) => p.id === action.planId)
        : undefined;
      if (plan?.colors?.[action.courseCode]) {
        const next = withPlanColor(plan, action.courseCode, action.color);
        if (next === plan) return state;
        return {
          ...state,
          plans: state.plans.map((p) => (p === plan ? next : p)),
        };
      }
      if (state.colors[action.courseCode] === action.color) return state;
      return {
        ...state,
        colors: { ...state.colors, [action.courseCode]: action.color },
      };
    }
    case "block/add":
      if (state.blocks.some((b) => b.id === action.block.id)) return state;
      return { ...state, blocks: [...state.blocks, action.block] };
    case "block/update": {
      const block = state.blocks.find((b) => b.id === action.blockId);
      if (!block) return state;
      const next: Block = { ...block, ...action.patch };
      if (next.end <= next.start || next.days.length === 0) return state;
      const same =
        next.label === block.label &&
        next.start === block.start &&
        next.end === block.end &&
        next.days.join() === block.days.join();
      if (same) return state;
      return {
        ...state,
        blocks: state.blocks.map((b) => (b === block ? next : b)),
      };
    }
    case "block/remove":
      if (!state.blocks.some((b) => b.id === action.blockId)) return state;
      return {
        ...state,
        blocks: state.blocks.filter((b) => b.id !== action.blockId),
      };
  }
}
