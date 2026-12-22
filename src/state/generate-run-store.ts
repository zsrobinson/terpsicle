import { create } from "zustand";
import type { GenerateRequest, GenerateResult, TermId } from "~/core/schema";

// The Generate tab's state, apart from the code that runs a search: the shell
// reads it for a generated plan's name and to drop a result that's gone,
// while the tab itself, the generator and its worker client load when
// Generate is first opened (scripts/check-bundle.ts). The actions are in
// ~/features/generate/run-store.

export type RunStatus =
  | { kind: "idle" }
  /** Loading the courses, seats, routes and ratings the request needs. */
  | { kind: "loading" }
  | { kind: "running"; steps: number; found: number }
  | {
      kind: "done";
      request: GenerateRequest;
      result: GenerateResult;
      durationMs: number;
    }
  /** `reload`: only a newer version of the page can run it (a deploy). */
  | { kind: "error"; message: string; reload?: boolean };

/**
 * What the tab shows: the form, or the latest results under a one-line
 * summary of what was asked (UX-REVIEW §4.8). A finished run shows its
 * results; "Edit" goes back to the form.
 */
export type GenerateView = "form" | "results";

/** A generated plan's name by its rank: "Option 3". */
export const optionLabel = (rank: number) => `Option ${rank}`;

export interface GenerateRunState {
  termId: TermId | null;
  status: RunStatus;
  /**
   * A chip changed and the results are being ranked again: the last ones
   * stay on screen, dimmed, until the new ones land (SPEC §3.9, "Live
   * results").
   */
  refreshing: boolean;
  /** The option in a link didn't survive a rerun. Keep the form usable. */
  missingOption: boolean;
  /**
   * Which one the tab shows when next opened. While it's on screen the URL
   * says (`/schedule/generate?view=results`); this remembers it.
   */
  view: GenerateView;
  /**
   * The results' "Includes" filter: the open courses the listed schedules
   * take, null for any. A schedule's details step through the same list.
   */
  include: string | null;
  setView: (view: GenerateView) => void;
  /** Forgets the last run; one still going is stopped (run-store.ts). */
  reset: () => void;
}

export const INITIAL_RUN_STATE = {
  termId: null,
  status: { kind: "idle" },
  refreshing: false,
  missingOption: false,
  view: "form",
  include: null,
} satisfies Partial<GenerateRunState>;

export const useGenerateRun = create<GenerateRunState>()((set, get) => ({
  ...INITIAL_RUN_STATE,
  setView: (view) => {
    if (get().view !== view) set({ view });
  },
  reset: () => set(INITIAL_RUN_STATE),
}));
