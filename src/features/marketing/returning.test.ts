import "fake-indexeddb/auto";
import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasOwnWork, RETURNING_FLAG_KEY } from "~/core/routing";
import { aBlock, aFourYear, aFourYearEntry, aPlan } from "~/fixtures";
import { TerpsicleDb } from "~/state/db";
import { markReturning, readOwnWork, returningCheckScript } from "./returning";

let dbCount = 0;

const ownWork = (name: string) =>
  new Promise<boolean>((resolve) => readOwnWork(name, hasOwnWork, resolve));

async function databaseNames(): Promise<string[]> {
  return (await indexedDB.databases()).flatMap((d) => (d.name ? [d.name] : []));
}

const checked = "__terpsicleReturningCheck";

afterEach(() => {
  window.localStorage.clear();
  delete (window as unknown as Record<string, unknown>)[checked];
  document.documentElement.removeAttribute("data-landing");
  vi.restoreAllMocks();
});

describe("readOwnWork", () => {
  it("finds nothing, and creates no database, when there isn't one", async () => {
    const name = `returning-${++dbCount}`;
    expect(await ownWork(name)).toBe(false);
    expect(await databaseNames()).not.toContain(name);
  });

  it("reads the app's own database, and leaves it usable", async () => {
    const name = `returning-${++dbCount}`;
    const db = new TerpsicleDb(name);
    await db.plans.put(aPlan({ courses: [] }));
    await db.fourYear.put(aFourYear());
    db.close();
    expect(await ownWork(name)).toBe(false);

    for (const add of [
      () => db.plans.put(aPlan()),
      () => db.blocks.put(aBlock()),
      () => db.fourYear.put(aFourYear({ entries: [aFourYearEntry()] })),
    ]) {
      await db.open();
      await Promise.all(
        [db.plans, db.blocks, db.fourYear].map((t) => t.clear()),
      );
      await add();
      db.close();
      expect(await ownWork(name)).toBe(true);
    }
  });
});

describe("the returning flag", () => {
  it("is set once there's something of their own, and never unset here", () => {
    const flag = () => window.localStorage.getItem(RETURNING_FLAG_KEY);
    const empty = { plans: [aPlan({ courses: [] })], blocks: [], fourYear: [] };
    markReturning(empty);
    expect(flag()).toBeNull();
    markReturning({ ...empty, plans: [aPlan()] });
    expect(flag()).toBe("1");
    markReturning(empty);
    expect(flag()).toBe("1");
  });
});

describe("returningCheckScript", () => {
  const root = document.documentElement;
  const run = () => new Function(returningCheckScript)();

  it("runs once per document, so a second run can't hide the page again", async () => {
    run();
    expect(root.getAttribute("data-landing")).toBe("checking");
    // No database and no flag: the page shows.
    await waitFor(() => expect(root.hasAttribute("data-landing")).toBe(false));
    // What TanStack does after hydration when the text differs.
    run();
    expect(root.hasAttribute("data-landing")).toBe(false);
  });

  it("leaves the page alone when Back or Forward loaded it", () => {
    window.localStorage.setItem(RETURNING_FLAG_KEY, "1");
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { type: "back_forward" } as PerformanceNavigationTiming,
    ]);
    run();
    expect(root.hasAttribute("data-landing")).toBe(false);
  });

  // The app's own database, as the scheduler leaves it.
  const saved = async (plans: ReturnType<typeof aPlan>[]) => {
    const db = new TerpsicleDb();
    await db.open();
    await Promise.all([db.plans, db.blocks, db.fourYear].map((t) => t.clear()));
    await db.plans.bulkPut(plans);
    db.close();
  };

  it("with no flag but their own work saved, keeps the page hidden, sets the flag and goes", async () => {
    await saved([aPlan()]);
    const replace = vi
      .spyOn(window.location, "replace")
      .mockImplementation(() => {});
    run();
    await waitFor(() => expect(replace).toHaveBeenCalledOnce());
    expect(replace.mock.calls[0]?.[0]).toMatch(/^\/schedule/);
    expect(root.getAttribute("data-landing")).toBe("checking");
    expect(window.localStorage.getItem(RETURNING_FLAG_KEY)).toBe("1");
  });

  it("with only an empty Schedule A saved, shows the page", async () => {
    await saved([aPlan({ courses: [] })]);
    const replace = vi
      .spyOn(window.location, "replace")
      .mockImplementation(() => {});
    run();
    await waitFor(() => expect(root.hasAttribute("data-landing")).toBe(false));
    expect(replace).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(RETURNING_FLAG_KEY)).toBeNull();
  });

  it("is one self-contained script", () => {
    expect(() => new Function(returningCheckScript)).not.toThrow();
    expect(returningCheckScript).not.toMatch(/\bimport\b|__vite|require\(/);
  });
});
