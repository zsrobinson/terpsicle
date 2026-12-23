import { create } from "zustand";
import { releaseShot, type Shot } from "./screenshot";

// The feedback sheet's draft, in memory only: closing the sheet (Esc, a
// click away) keeps it, and how its sending is going with it; sending clears
// it; Undo after sending brings the words back. Never stored in the browser.

export type SheetMode = "bug" | "idea" | "pin";

export type ShotState =
  | { status: "none" }
  | { status: "taking" }
  | { status: "ready"; shot: Shot }
  | { status: "failed"; reason: "too-big" | "error" | "unreadable" };

export interface FeedbackDraft {
  mode: SheetMode;
  /** "What happened?" or "What would help?". */
  text: string;
  /** "What did you expect?": bugs only. */
  expected: string;
  includeContext: boolean;
  includeShot: boolean;
  reply: boolean;
  shot: ShotState;
}

type Words = Pick<FeedbackDraft, "mode" | "text" | "expected">;

interface DraftState extends FeedbackDraft {
  /** On its way: a second press, or a reopened sheet's, sends nothing. */
  sending: boolean;
  /** Why the last try didn't send. */
  error: string | null;
  /** Whether a sheet is open to say so. */
  open: boolean;
  set: (patch: Partial<FeedbackDraft>) => void;
  setShot: (shot: ShotState) => void;
  /** After sending: empty, the boxes back on, the kind kept. */
  clear: () => void;
  /**
   * Undo after sending: the words come back (not the screenshot), above any
   * typed since.
   */
  restore: (words: Words) => void;
}

const EMPTY: FeedbackDraft = {
  mode: "bug",
  text: "",
  expected: "",
  includeContext: true,
  includeShot: true,
  reply: false,
  shot: { status: "none" },
};

/** `back` above `since`, unless it's still in there. */
const above = (back: string, since: string) =>
  since.includes(back) ? since : [back, since].filter(Boolean).join("\n\n");

export const useDraft = create<DraftState>()((set, get) => ({
  ...EMPTY,
  sending: false,
  error: null,
  open: false,
  set: (patch) => set(patch),
  setShot: (shot) => {
    const was = get().shot;
    if (
      was.status === "ready" &&
      (shot.status !== "ready" || shot.shot !== was.shot)
    )
      releaseShot(was.shot);
    set({ shot });
  },
  clear: () => {
    get().setShot({ status: "none" });
    set({
      ...EMPTY,
      mode: get().mode === "pin" ? "bug" : get().mode,
      error: null,
    });
  },
  restore: ({ mode, text, expected }) =>
    set((now) => ({
      mode,
      text: above(text, now.text),
      expected: above(expected, now.expected),
    })),
}));
