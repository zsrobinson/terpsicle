import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { indexOf } from "~/lib/history-index";
import type { DrillEntry } from "~/state/drill";
import { useUi } from "~/state/ui-store";
import { followStack, type StackMove } from "./drill-stack";
import { setMountedDrills } from "./schedule-nav";
import {
  type ScheduleView,
  useEntryState,
  useScheduleView,
  useViewInUrl,
} from "./schedule-view";
import { useSearchReturn } from "./search-return";

// The sidebar's place, from the URL, and the drill-in views it keeps
// mounted under the top one. The router's history index says how the URL
// moved: a lower index is Back, a higher one Forward or a new entry, the
// same one a replace (drill-stack.ts decides what that does to the views).

export interface SidebarStack {
  view: ScheduleView;
  /** Drill-in views mounted over the tab, innermost last (the URL's on top). */
  stack: readonly DrillEntry[];
}

const SidebarStackContext = createContext<SidebarStack | null>(null);

interface Followed extends SidebarStack {
  index: number;
}

export function SidebarStackProvider({ children }: { children: ReactNode }) {
  const view = useScheduleView();
  const inUrl = useViewInUrl();
  const index = useEntryState(indexOf);
  const [followed, setFollowed] = useState<Followed>(() => ({
    view,
    index,
    stack: view.drill ? [view.drill] : [],
  }));

  // Following the URL while rendering, so a drill-in and the views under it
  // change in the same frame.
  let current = followed;
  if (followed.view !== view || followed.index !== index) {
    const move: StackMove =
      view.tab !== followed.view.tab
        ? "reset"
        : index < followed.index
          ? "back"
          : index > followed.index
            ? "push"
            : "replace";
    current = {
      view,
      index,
      stack: followStack(followed.stack, view.drill, move),
    };
    setFollowed(current);
  }

  useEffect(() => setMountedDrills(current.stack), [current.stack]);

  // A place the URL names is one you can see: moving to another view opens
  // a collapsed sidebar. A plain `/schedule` opening the saved view doesn't.
  const place = JSON.stringify([view.tab, view.drill]);
  const drilled = view.drill !== null;
  const last = useRef<{ place: string; inUrl: boolean } | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = { place, inUrl };
    if (!inUrl || before?.place === place) return;
    if (before ? before.inUrl : drilled) useUi.getState().setSidebarOpen(true);
  }, [place, inUrl, drilled]);
  // After that, so a sidebar Search opened can close again.
  useSearchReturn(view);

  // A move that shows the same view and levels (another plan's tab) renders
  // nobody: the index is for following, not for drawing.
  const { stack } = current;
  const value = useMemo(() => ({ view, stack }), [view, stack]);
  return (
    <SidebarStackContext.Provider value={value}>
      {children}
    </SidebarStackContext.Provider>
  );
}

/** The sidebar's view and its mounted drill-in stack. */
export function useSidebarStack(): SidebarStack {
  const value = useContext(SidebarStackContext);
  if (!value) throw new Error("useSidebarStack outside SidebarStackProvider");
  return value;
}
