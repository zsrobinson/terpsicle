import { expect, type Page } from "@playwright/test";

/**
 * The demo's plans (Spring 2027, the mock catalog's term) on this device,
 * once they're saved where Home and Reviews read them: this waits for
 * IndexedDB to hold their courses rather than for a while.
 */
export async function withDemoPlans(page: Page) {
  await page.goto("/schedule/courses?demo=1");
  // The plan is open once it can be shared (the family bar's Share).
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Share" }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(savedCourses)).toBeGreaterThan(0);
}

/** How many courses this device's saved plans hold, in the page. */
async function savedCourses(): Promise<number> {
  // Opened only once the app has made it, so this never creates it.
  const names = (await indexedDB.databases()).map((d) => d.name);
  if (!names.includes("terpsicle")) return 0;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("terpsicle");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    if (!db.objectStoreNames.contains("plans")) return 0;
    const plans = await new Promise<{ courses?: unknown[] }[]>(
      (resolve, reject) => {
        const all = db.transaction("plans").objectStore("plans").getAll();
        all.onsuccess = () => resolve(all.result);
        all.onerror = () => reject(all.error);
      },
    );
    return plans.reduce((n, p) => n + (p.courses?.length ?? 0), 0);
  } finally {
    db.close();
  }
}
