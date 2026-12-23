import { create } from "zustand";
import { planCourseColors } from "~/core/color";
import type {
  CourseCode,
  CourseColor,
  LocalId,
  Plan,
  SharePayload,
} from "~/core/schema";
import {
  coursesFromShare,
  decodeShare,
  type ShareDecodeResult,
  sharedViewPlan,
} from "~/core/share";
import { deptOf, useCatalog } from "./catalog-store";
import { newLocalId, nowIso } from "./ids";
import { useUi } from "./ui-store";
import { useWorkspace } from "./workspace-store";

// The shared-link view (SPEC §3.11): a plan from `/schedule?plan=…`, shown read-only
// in place of the person's own plan tabs. Nothing of theirs changes until
// "Save a copy". The codec is core's (`~/core/share`).

export type SharedView = { param: string; payload: SharePayload };

export interface ShareState {
  shared: SharedView | null;
  /** Decodes and shows a shared plan. The result says why it failed, if it did. */
  open: (param: string) => ShareDecodeResult;
  close: () => void;
}

export const useShare = create<ShareState>()((set, get) => ({
  shared: null,

  open: (param) => {
    const current = get().shared;
    if (current?.param === param) return { ok: true, payload: current.payload };
    const result = decodeShare(param);
    set({ shared: result.ok ? { param, payload: result.payload } : null });
    return result;
  },

  close: () => set({ shared: null }),
}));

/**
 * The colors a shared link's plan paints with: the link's own first, then the
 * reader's stored ones, and for a course with neither the color adding it would
 * give it. "Save a copy" keeps exactly these.
 */
export function sharedPlanColors(
  plan: Plan,
  payload: SharePayload,
  stored: Readonly<Partial<Record<CourseCode, CourseColor>>>,
): Readonly<Partial<Record<CourseCode, CourseColor>>> {
  return planCourseColors(plan, { ...stored, ...payload.colors });
}

export interface SavedCopy {
  planId: LocalId;
  /** Sections and courses the current catalog no longer has; they weren't copied. */
  dropped: readonly string[];
}

/**
 * "Save a copy": a new plan in the payload's term, with fresh snapshots from
 * the current catalog (DATA.md §8). Every course keeps the hue the shared view
 * painted it; blocks aren't imported, the person's own being per term. Missing
 * sections are dropped and returned so the caller can name them. Opens the new
 * plan and its term. Null, and nothing changes, when the catalog those courses
 * are in didn't load: they aren't missing, just not here to copy.
 */
export async function saveSharedCopy(
  payload: SharePayload,
): Promise<SavedCopy | null> {
  const { termId } = payload;
  const codes = [
    ...payload.sections.map((key) => key.slice(0, key.indexOf("-"))),
    ...(payload.saved ?? []),
  ];
  await useCatalog.getState().ensureDepts(termId, codes.map(deptOf));
  const catalog = useCatalog.getState().byTerm[termId];
  const listed = catalog?.manifest?.departments;
  if (!catalog || !listed) return null;
  const wanted = new Set(codes.map(deptOf));
  if (
    listed.some((d) => wanted.has(d.code) && catalog.depts[d.code] !== "ready")
  )
    return null;
  const { index } = catalog;
  const { courses, dropped } = coursesFromShare(payload, index);

  // As the shared view painted them, from the same catalog.
  const shown = sharedPlanColors(
    sharedViewPlan(payload, index, "shared-plan", new Date(0).toISOString()),
    payload,
    useWorkspace.getState().colors,
  );
  const colors = Object.fromEntries(
    courses.flatMap((c) => {
      const color = shown[c.courseCode];
      return color ? [[c.courseCode, color]] : [];
    }),
  );
  const planId = newLocalId();
  useWorkspace.getState().dispatch(
    {
      type: "plan/create",
      id: planId,
      termId,
      name: payload.name,
      courses,
      colors,
      now: nowIso(),
    },
    "Saved a copy of the shared schedule",
  );
  useUi.getState().setLastTermId(termId);
  useShare.getState().close();
  return { planId, dropped };
}
