import { describe, expect, it } from "vitest";
import { e2eBudgetFaults, unbudgetedLoadLoops } from "./e2e-budgets";

describe("e2e budgets", () => {
  it("finds a test that loads a page in a loop under the default budget", () => {
    const spec = `
async function demoBar(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/schedule?demo=1");
}
test("four loads", { tag: "@critical" }, async ({ page }) => {
  for (const width of [1920, 1680, 1440, 1280]) {
    await demoBar(page, width);
  }
});
test("one load", async ({ page }) => {
  await page.goto("/");
  for (const w of [1, 2]) await page.setViewportSize({ width: w, height: 1 });
});
test("budgeted", async ({ page }) => {
  test.setTimeout(90_000);
  for (const w of [1, 2]) await page.goto(\`/\${w}\`);
});
`;
    expect(unbudgetedLoadLoops(spec)).toEqual(["four loads"]);
  });

  it("follows helpers that call helpers that load", () => {
    const spec = `
const open = async (page) => { await page.reload(); };
function twice(page) { return open(page); }
test("via helpers", async ({ page }) => {
  let i = 0;
  while (i++ < 3) await twice(page);
});
`;
    expect(unbudgetedLoadLoops(spec)).toEqual(["via helpers"]);
  });

  it("holds every browser spec to it (review round 18: the save dot's test timed out after four cold loads in 30s)", () => {
    expect(e2eBudgetFaults(process.cwd())).toEqual([]);
  });
});
