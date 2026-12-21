import { describe, expect, it } from "vitest";
import { countWaits, lowered, waitProblems } from "./check-test-waits";

const none = { sleeps: {}, longerLimits: {} };

describe("countWaits", () => {
  it("counts sleeps and longer limits in each file, and leaves out files with none", () => {
    expect(
      countWaits({
        "b.spec.ts":
          "await page.waitForTimeout(900);\nawait page.waitForTimeout(\n  50);",
        "a.spec.ts": "test.slow();\ntest.setTimeout(60_000);",
        "screens/checks.ts": "await expect.poll(read).toBe(1);",
      }),
    ).toEqual({
      sleeps: { "b.spec.ts": 2 },
      longerLimits: { "a.spec.ts": 2 },
    });
  });

  it("isn't fooled by the page's own setTimeout or a config's timeout", () => {
    expect(
      countWaits({
        "a.spec.ts":
          "page.evaluate(() => setTimeout(go, 5)); expect(x).toBeVisible({ timeout: 9 }); page.setDefaultTimeout(5);",
      }),
    ).toEqual(none);
  });
});

describe("waitProblems", () => {
  const budget = { sleeps: { "a.spec.ts": 2 }, longerLimits: {} };

  it("passes a tree that matches its budget", () => {
    expect(waitProblems(budget, budget)).toEqual([]);
  });

  it("fails a count that rose, in a file with a budget or a new one", () => {
    expect(
      waitProblems(
        { sleeps: { "a.spec.ts": 3 }, longerLimits: { "b.spec.ts": 1 } },
        budget,
      ),
    ).toEqual([
      "e2e/a.spec.ts: 3 waitForTimeout, and its budget is 2",
      "e2e/b.spec.ts: 1 test.setTimeout or test.slow, and its budget is 0",
    ]);
  });

  it("fails a count that fell while its budget stayed", () => {
    expect(waitProblems(none, budget)).toEqual([
      "e2e/a.spec.ts: down to 0 waitForTimeout from 2; lower the budget too (--lower)",
    ]);
  });
});

describe("lowered", () => {
  it("lowers what fell and never raises what rose", () => {
    const budget = {
      sleeps: { "a.spec.ts": 2, "b.spec.ts": 1, "c.spec.ts": 1 },
      longerLimits: {},
    };
    const now = {
      sleeps: { "a.spec.ts": 1, "c.spec.ts": 4 },
      longerLimits: { "d.spec.ts": 1 },
    };
    expect(lowered(now, budget)).toEqual({
      sleeps: { "a.spec.ts": 1, "c.spec.ts": 1 },
      longerLimits: {},
    });
  });
});
