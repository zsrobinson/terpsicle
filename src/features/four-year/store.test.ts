import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canUndo } from "~/core/plans/history";
import type { FourYearDoc } from "~/core/schema/four-year";
import { aFourYear, aFourYearEntry } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import { INITIAL_FOUR_YEAR_STORE, useFourYear, whenSaved } from "./store";

// Plan open in two tabs (or the scheduler's sync, or an import on
// /settings, writing four-year docs while Plan is open): the other writer
// changes IndexedDB, and this tab must show it, or its next save puts its
// older copy back over the other tab's change.

const NOW = "2026-10-01T15:00:00.000Z";
const WAIT = { timeout: 5_000 };
const SLOW = 10_000;
const DOC = "fouryear_two_tabs_01";

const present = () => useFourYear.getState().history.present.docs;
const codes = (doc: FourYearDoc | undefined) =>
  (doc?.entries ?? []).flatMap((e) => (e.kind === "course" ? [e.code] : []));

let name: string;
let here: TerpsicleDb;
/** The same database, as another tab holds it. */
let there: TerpsicleDb;
let count = 0;

/** What another tab's store does: read the doc, change it, save it whole. */
async function editElsewhere(
  change: (doc: FourYearDoc) => FourYearDoc,
): Promise<void> {
  const doc = await there.fourYear.get(DOC);
  if (!doc) throw new Error("No doc in the other tab");
  await there.fourYear.put(change(doc));
}

describe("Plan's store with another tab", () => {
  beforeEach(async () => {
    name = `plan-tabs-${++count}`;
    here = new TerpsicleDb(name);
    there = new TerpsicleDb(name);
    useFourYear.setState(INITIAL_FOUR_YEAR_STORE);
    await useFourYear.getState().start(here);
    useFourYear.getState().dispatch({
      type: "add-doc",
      doc: aFourYear({ id: DOC }),
    });
    await whenSaved();
  });

  afterEach(async () => {
    useFourYear.getState().stopSaving();
    await whenSaved();
    here.close();
    there.close();
    await new TerpsicleDb(name).delete();
  });

  it("names what undoing a fresh start took back, with no toast for the start", () => {
    const { dispatch, undo, redo } = useFourYear.getState();
    const before = useFourYear.getState().notice;
    dispatch({
      type: "create",
      id: "fouryear_started_01",
      firstTermId: "202608",
      now: NOW,
    });
    expect(useFourYear.getState().notice).toBe(before);
    undo();
    expect(useFourYear.getState().notice).toMatchObject({
      kind: "undo",
      label: "Started a four-year plan",
    });
    redo();
    expect(useFourYear.getState().notice).toMatchObject({
      kind: "redo",
      label: "Started a four-year plan",
    });
  });

  it(
    "shows another tab's change, and keeps it through this tab's next edit",
    async () => {
      await editElsewhere((doc) => ({
        ...doc,
        entries: [aFourYearEntry({ id: "entry_there", code: "CMSC131" })],
        updatedAt: NOW,
      }));
      await vi.waitFor(
        () => expect(codes(present()[0])).toEqual(["CMSC131"]),
        WAIT,
      );

      useFourYear.getState().dispatch({
        type: "add",
        docId: DOC,
        entry: aFourYearEntry({ id: "entry_here", code: "MATH140" }),
        now: NOW,
      });
      await whenSaved();

      expect(codes(await there.fourYear.get(DOC))).toEqual([
        "CMSC131",
        "MATH140",
      ]);
    },
    SLOW,
  );

  it(
    "never undoes another tab's change",
    async () => {
      useFourYear.getState().dispatch({
        type: "rename",
        docId: DOC,
        name: "Here",
        now: NOW,
      });
      await whenSaved();
      await editElsewhere((doc) => ({ ...doc, name: "There", updatedAt: NOW }));
      await vi.waitFor(() => expect(present()[0]?.name).toBe("There"), WAIT);

      // The rename here was replaced: there's nothing left of it to undo.
      useFourYear.getState().undo();
      await whenSaved();
      expect(present()[0]?.name).toBe("There");
      expect((await there.fourYear.get(DOC))?.name).toBe("There");
    },
    SLOW,
  );

  it(
    "drops a plan another tab deleted",
    async () => {
      await there.fourYear.delete(DOC);
      await vi.waitFor(() => expect(present()).toEqual([]), WAIT);
      expect(canUndo(useFourYear.getState().history)).toBe(false);
    },
    SLOW,
  );

  it(
    "keeps this tab's undo through its own writes and a read on coming back",
    async () => {
      useFourYear.getState().dispatch({
        type: "rename",
        docId: DOC,
        name: "Here",
        now: NOW,
      });
      await whenSaved();
      // The table's watcher has read this tab's own write back by now.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await useFourYear.getState().refresh();
      expect(canUndo(useFourYear.getState().history)).toBe(true);

      useFourYear.getState().undo();
      await whenSaved();
      expect(present()[0]?.name).toBe("My plan");
    },
    SLOW,
  );

  it("keeps a change that couldn't be saved, and saves it with the next", async () => {
    const full = vi
      .spyOn(here, "transaction")
      .mockRejectedValueOnce(new DOMException("Full", "QuotaExceededError"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    useFourYear.getState().dispatch({
      type: "add",
      docId: DOC,
      entry: aFourYearEntry({ id: "entry_here", code: "MATH140" }),
      now: NOW,
    });
    await whenSaved();
    expect(full).toHaveBeenCalled();
    full.mockRestore();
    expect(useFourYear.getState().storageFailed).toBe(true);

    // Coming back to Plan reads the table again: the change is only here.
    await useFourYear.getState().refresh();
    expect(codes(present()[0])).toEqual(["MATH140"]);

    // Another plan's change is saved, and this one's with it.
    useFourYear.getState().dispatch({
      type: "add-doc",
      doc: aFourYear({ id: "fouryear_two_tabs_02" }),
    });
    await whenSaved();
    expect(codes(await there.fourYear.get(DOC))).toEqual(["MATH140"]);
    expect(useFourYear.getState().storageFailed).toBe(false);
  });

  it("stops watching once it stops saving (signing out and removing plans)", async () => {
    useFourYear.getState().stopSaving();
    await there.fourYear.clear();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(present().map((d) => d.id)).toEqual([DOC]);
  });
});
