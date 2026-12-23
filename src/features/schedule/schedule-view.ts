import {
  type AnyRoute,
  type AnyRouter,
  type ParsedLocation,
  replaceEqualDeep,
  useRouter,
} from "@tanstack/react-router";
import { useCallback, useSyncExternalStore } from "react";
import {
  BLOCK_PATH,
  CONNECTION_PATH,
  COURSE_PATH,
  RESULT_PATH,
  TAB_PATHS,
  WALK_SETTINGS_PATH,
} from "~/core/routing/schedule-location";
import { CourseCodeSchema, type RailTab } from "~/core/schema/primitives";
import {
  BlockParamSchema,
  ConnectionIdSchema,
  DrillSearchSchema,
  GenerateTabSearchSchema,
  ResultIdSchema,
  ScheduleHistoryStateSchema,
} from "~/core/schema/schedule-url";
import { historyFollower } from "~/lib/view-transition";
import type { DrillEntry } from "~/state/drill";
import {
  type GenerateView,
  optionLabel,
  useGenerateRun,
} from "~/state/generate-run-store";
import { useUi } from "~/state/ui-store";
import { tabById } from "./tabs";

// Where the scheduler is, read from the router: each rail tab and each
// drill-in is a route (src/routes/_app/schedule.*.tsx), so the URL is the one
// source of "which tab, which view". src/features/schedule/README.md, "URL state".

/** The sidebar's place: a rail tab, and the view drilled into over it. */
export interface ScheduleView {
  tab: RailTab;
  drill: DrillEntry | null;
}

const TAB_BY_PATH = new Map<string, RailTab>(
  Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab as RailTab]),
);

/** A path param as the URL spells it, decoded once. */
function decoded(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The route a location matches, by id, and its raw path params. */
export function routeAt(
  router: AnyRouter,
  pathname: string,
): { id: string | undefined; params: Record<string, string> } {
  const [, params, route] = router.getMatchedRoutes(pathname) as [
    unknown,
    Record<string, string>,
    AnyRoute | undefined,
  ];
  return { id: route?.id, params };
}

/**
 * The view a scheduler URL shows, or null for one that names none (plain
 * `/schedule`, which opens the saved view) or isn't the scheduler's. A
 * drill-in's path param that isn't valid names no drill-in.
 */
export function viewAt(
  router: AnyRouter,
  location: Pick<ParsedLocation, "pathname" | "search" | "state">,
): ScheduleView | null {
  const { id, params } = routeAt(router, location.pathname);
  if (!id) return null;
  const tabRoute = TAB_BY_PATH.get(id);
  if (tabRoute) return { tab: tabRoute, drill: null };
  const over = DrillSearchSchema.parse(location.search).tab;
  if (id === COURSE_PATH) {
    const code = CourseCodeSchema.safeParse(
      decoded(params.code)?.toUpperCase(),
    );
    const { detailsTab } = ScheduleHistoryStateSchema.parse(location.state);
    return {
      tab: over ?? "courses",
      drill: code.success
        ? {
            kind: "course",
            courseCode: code.data,
            ...(detailsTab ? { tab: detailsTab } : {}),
          }
        : null,
    };
  }
  if (id === CONNECTION_PATH) {
    const connectionId = ConnectionIdSchema.safeParse(
      decoded(params.connectionId),
    );
    return {
      tab: over ?? "problems",
      drill: connectionId.success
        ? { kind: "connection", connectionId: connectionId.data }
        : null,
    };
  }
  if (id === BLOCK_PATH) {
    const blockId = BlockParamSchema.safeParse(decoded(params.blockId));
    return {
      tab: over ?? "courses",
      drill: blockId.success ? { kind: "block", blockId: blockId.data } : null,
    };
  }
  if (id === WALK_SETTINGS_PATH)
    return { tab: over ?? "problems", drill: { kind: "walk-settings" } };
  if (id === RESULT_PATH) {
    const resultId = ResultIdSchema.safeParse(decoded(params.resultId));
    return {
      tab: over ?? "generate",
      drill: resultId.success
        ? { kind: "generated-plan", resultId: resultId.data }
        : null,
    };
  }
  return null;
}

/** The URL's location, read once per move and shared by everything below. */
interface Place {
  raw: AnyRouter["history"]["location"];
  location: ParsedLocation;
  /** The route's id. */
  route: string | undefined;
  view: ScheduleView | null;
}

const places = new WeakMap<AnyRouter, Place>();

/**
 * What a location says. A part that says the same as at the last move keeps
 * its identity (the router's own structural sharing), so nothing that reads
 * it renders again.
 */
function placeAt(router: AnyRouter, raw: Place["raw"]): Place {
  const last = places.get(router);
  if (last && last.raw === raw) return last;
  const parsed = router.parseLocation(raw, last?.location);
  const view = viewAt(router, parsed);
  const place: Place = {
    raw,
    location: parsed,
    route: routeAt(router, parsed.pathname).id,
    view: last ? replaceEqualDeep(last.view, view) : view,
  };
  places.set(router, place);
  return place;
}

/**
 * A part of the URL's place, as soon as it changes: the history tells its
 * subscribers at once, while the router's state follows once the route has
 * loaded. The sidebar answers a click in the same frame (a route whose chunk
 * is still coming shows its skeleton), except that a move with a view
 * transition waits for the transition to capture the page it leaves
 * (`historyFollower`, ~/lib/view-transition).
 *
 * `select` returns a string, number or boolean, or an object `placeAt`
 * keeps; a component renders again only when that changes, so ask for the
 * least you draw.
 */
function usePlace<T>(select: (place: Place) => T): T {
  const router = useRouter();
  const follower = historyFollower(router);
  return useSyncExternalStore(
    follower.subscribe,
    () => select(placeAt(router, follower.getSnapshot())),
    () => select(placeAt(router, router.history.location)),
  );
}

/** A part of the history entry's state (Back's label, the entry's index). */
export function useEntryState<T extends string | number | boolean | undefined>(
  select: (state: unknown) => T,
): T {
  return usePlace((place) => select(place.location.state));
}

/** The saved view, while a plain `/schedule` opens it: one object per tab. */
const SAVED_VIEWS = Object.fromEntries(
  Object.keys(TAB_PATHS).map((tab) => [tab, { tab, drill: null }]),
) as Record<RailTab, ScheduleView>;

const whole = (view: ScheduleView): ScheduleView => view;

/** The view on screen: the URL's, or the saved one while `/schedule` opens it. */
export function useScheduleView(): ScheduleView {
  return useInView(whole);
}

/**
 * One fact about the view on screen ("is Generate open?"). A component that
 * draws the same on every tab asks for only what it draws, so a tool switch
 * never renders it (README.md, "Speed"). `select` follows `usePlace`'s rule.
 */
export function useInView<T>(select: (view: ScheduleView) => T): T {
  const router = useRouter();
  const follower = historyFollower(router);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const stops = [
        follower.subscribe(onChange),
        // The one thing read from the store: it changes on every hover too.
        useUi.subscribe((ui, was) => {
          if (ui.lastTab !== was.lastTab) onChange();
        }),
      ];
      return () => {
        for (const stop of stops) stop();
      };
    },
    [follower],
  );
  const at = (raw: Place["raw"]) =>
    select(placeAt(router, raw).view ?? SAVED_VIEWS[useUi.getState().lastTab]);
  return useSyncExternalStore(
    subscribe,
    () => at(follower.getSnapshot()),
    () => at(router.history.location),
  );
}

/** Whether the URL itself names a view (not plain `/schedule`). */
export function useViewInUrl(): boolean {
  return usePlace((place) => place.view !== null);
}

const openCourseOf = ({ drill }: ScheduleView): string | null =>
  drill?.kind === "course" ? drill.courseCode : null;

/** The course open in the sidebar (course details on top), if any. */
export function useOpenCourse(): string | null {
  return useInView(openCourseOf);
}

/** The walk whose details are open, if any: its connection's id. */
export function useOpenConnection(): string | null {
  return useInView(({ drill }) =>
    drill?.kind === "connection" ? drill.connectionId : null,
  );
}

/**
 * The course whose sections the calendar shows as ghosts: a hovered search
 * result first, else the course open in the sidebar.
 */
export function useGhostCourse(): string | null {
  const open = useOpenCourse();
  return useUi((s) => s.hoverCourse) ?? open;
}

/**
 * The URL's own params for a tab's route while it's on screen (Search's text,
 * Generate's results), else null. Hidden panels keep what they last showed.
 */
export function useTabSearch(tab: RailTab): Record<string, unknown> | null {
  return usePlace(({ location, route }) =>
    route === TAB_PATHS[tab] ? location.search : null,
  );
}

/** Generate's view as its URL names it; null on every other route. */
const generateViewAt = ({ location, route }: Place): GenerateView | null =>
  route === TAB_PATHS.generate
    ? (GenerateTabSearchSchema.parse(location.search).view ?? "form")
    : null;

/** Whether Generate is on screen with its results, not its form. */
export function useGenerateResults(): boolean {
  return usePlace((place) => generateViewAt(place) === "results");
}

/**
 * Generate's form or its results: the URL's while the tab is on screen
 * (`?view=results`), else what it showed last. One answer, so going to or
 * from Generate draws none of it again.
 */
export function useGenerateView(): GenerateView {
  const remembered = useGenerateRun((s) => s.view);
  return usePlace((place) => generateViewAt(place) ?? remembered);
}

/** A restored option gets its rank after the URL has already landed. */
export function useOpenDrillName(): string | null {
  const entry = useInView(({ drill }) => drill);
  return useGenerateRun(({ status }) => {
    if (!entry) return null;
    return entry.kind === "generated-plan"
      ? resultName(entry.resultId, status)
      : drillName(entry);
  });
}

/** A drill-in's short name: "CMSC351", "Connection", "Option 3". */
export function drillName(entry: DrillEntry): string {
  switch (entry.kind) {
    case "course":
      return entry.courseCode;
    case "connection":
      return "Connection";
    // Never its label: the name goes in the history's state, and a block's
    // label is the person's own words.
    case "block":
      return entry.blockId === null ? "New block" : "Block";
    case "walk-settings":
      return "Walk settings";
    case "generated-plan":
      return resultName(entry.resultId);
  }
}

/** Whether a drill-in's name is set in Geist Mono (codes). */
export function drillMono(entry: DrillEntry): boolean {
  return entry.kind === "course";
}

/** A generated plan's name, while its run is here: "Option 3". */
function resultName(
  resultId: string,
  status = useGenerateRun.getState().status,
): string {
  if (status.kind !== "done") return "Schedule";
  const i = status.result.results.findIndex((r) => r.id === resultId);
  return i >= 0 ? optionLabel(i + 1) : "Schedule";
}

/** The view by its short name, for Back's label: "Search", "CMSC351". */
export function viewName(view: ScheduleView): { label: string; mono: boolean } {
  if (view.drill)
    return { label: drillName(view.drill), mono: drillMono(view.drill) };
  return { label: tabById(view.tab).label, mono: false };
}
