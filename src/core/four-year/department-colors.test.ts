import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defaultCourseColor } from "~/core/color";
import {
  COURSE_COLORS,
  DEPARTMENT_COLORS_MAX,
  SyncedPrefsSchema,
} from "~/core/schema";
import type { FourYearEntry } from "~/core/schema/four-year";
import {
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import {
  departmentColorOverrides,
  departmentColors,
  departmentOf,
  entryDepartment,
  withDepartmentColor,
} from "./department-colors";

let n = 0;
function course(code: string): FourYearEntry {
  n += 1;
  return aFourYearEntry({ id: `entry_c${n}`, code });
}

describe("departmentOf and entryDepartment", () => {
  it("reads the department from a code, an honors code or a pattern", () => {
    expect(departmentOf("CMSC132")).toBe("CMSC");
    expect(departmentOf("MATH241H")).toBe("MATH");
    expect(departmentOf("CMSC4XX")).toBe("CMSC");
  });

  it("gives placeholders and transfer credit a department when they have one", () => {
    expect(entryDepartment(aFourYearEntry({ code: "SOCY201" }))).toBe("SOCY");
    expect(entryDepartment(aFourYearWildcardEntry())).toBe("CMSC");
    expect(
      entryDepartment(
        aFourYearWildcardEntry({
          wildcard: { kind: "pattern", pattern: "ARTTXXX" },
        }),
      ),
    ).toBe("ARTT");
    expect(
      entryDepartment(
        aFourYearWildcardEntry({ wildcard: { kind: "gen-ed", code: "DSHS" } }),
      ),
    ).toBeNull();
    expect(
      entryDepartment(
        aFourYearCreditEntry({
          countsAs: "CHEM135",
          equivalentPattern: "BIOL1XX",
        }),
      ),
    ).toBe("CHEM");
    expect(
      entryDepartment(aFourYearCreditEntry({ equivalentPattern: "CHEM1XX" })),
    ).toBe("CHEM");
    expect(entryDepartment(aFourYearCreditEntry())).toBeNull();
  });
});

describe("departmentColors", () => {
  const plan = aFourYear({
    entries: [
      course("CMSC131"),
      course("CMSC132"),
      course("CMSC216"),
      course("MATH140"),
      course("MATH141"),
      course("SOCY100"),
    ],
  });

  it("colors every department, the biggest first, each its own color", () => {
    const colors = departmentColors(plan, {});
    expect([...colors.keys()]).toEqual(["CMSC", "MATH", "SOCY"]);
    expect(colors.get("CMSC")).toBe(defaultCourseColor("CMSC", []));
    expect(new Set(colors.values()).size).toBe(3);
  });

  it("lets a pick win, and steers the defaults off it", () => {
    const mathDefault = departmentColors(plan, {}).get("MATH");
    if (mathDefault === undefined) throw new Error("MATH has no color");
    const colors = departmentColors(plan, { CMSC: mathDefault });
    expect(colors.get("CMSC")).toBe(mathDefault);
    expect(colors.get("MATH")).not.toBe(mathDefault);
    expect(new Set(colors.values()).size).toBe(3);
  });

  it("ignores picks for departments the plan doesn't have", () => {
    const colors = departmentColors(plan, { HIST: "teal" });
    expect(colors.has("HIST")).toBe(false);
    expect(colors).toEqual(departmentColors(plan, {}));
  });

  it("keeps colors when a course is added", () => {
    const before = departmentColors(plan, {});
    const more = aFourYear({
      entries: [...plan.entries, course("CMSC250"), course("ZOOL101")],
    });
    const after = departmentColors(more, {});
    for (const [dept, color] of before) expect(after.get(dept)).toBe(color);
    expect(after.has("ZOOL")).toBe(true);
  });

  it("counts placeholders and transfer credit toward their department", () => {
    const doc = aFourYear({
      entries: [
        aFourYearWildcardEntry({ id: "entry_w1" }),
        aFourYearWildcardEntry({ id: "entry_w2" }),
        aFourYearCreditEntry({ id: "entry_cr", countsAs: "CHEM135" }),
        aFourYearCreditEntry({ id: "entry_none" }),
        aFourYearWildcardEntry({
          id: "entry_g",
          wildcard: { kind: "gen-ed", code: "DSHS" },
        }),
      ],
    });
    expect([...departmentColors(doc, {}).keys()]).toEqual(["CMSC", "CHEM"]);
  });

  it("never moves a color when a department with fewer blocks joins", () => {
    const dept = fc.stringMatching(/^[A-Z]{4}$/);
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(dept, fc.integer({ min: 2, max: 5 })), {
          minLength: 1,
          maxLength: 14,
          selector: ([d]) => d,
        }),
        dept,
        (depts, added) => {
          fc.pre(!depts.some(([d]) => d === added));
          const entries = depts.flatMap(([d, count]) =>
            Array.from({ length: count }, (_, i) => course(`${d}${100 + i}`)),
          );
          const before = departmentColors(aFourYear({ entries }), {});
          const after = departmentColors(
            aFourYear({ entries: [...entries, course(`${added}100`)] }),
            {},
          );
          for (const [d, color] of before) expect(after.get(d)).toBe(color);
        },
      ),
    );
  });

  it("keeps a plan's few departments in far-apart hues", () => {
    const doc = aFourYear({
      entries: [
        ...["CMSC131", "CMSC132", "CMSC216", "CMSC250"].map(course),
        ...["MATH140", "MATH141", "MATH240"].map(course),
        ...["ENGL101", "ENGL394"].map(course),
        course("STAT400"),
      ],
    });
    const colors = [...departmentColors(doc, {}).values()];
    const close = new Set(["violet", "indigo", "blue"]);
    expect(colors.filter((c) => close.has(c)).length).toBeLessThanOrEqual(1);
  });

  it("spreads over the whole palette before repeating a color", () => {
    const depts = [..."ABCDEFGHIJK"].map((letter) => letter.repeat(4));
    const doc = aFourYear({ entries: depts.map((d) => course(`${d}100`)) });
    const colors = [...departmentColors(doc, {}).values()];
    expect(new Set(colors.slice(0, COURSE_COLORS.length)).size).toBe(
      COURSE_COLORS.length,
    );
  });
});

describe("department color prefs", () => {
  it("reads nothing picked from prefs without the plan key", () => {
    expect(departmentColorOverrides({})).toEqual({});
  });

  it("picks, changes and clears a color, the same prefs when nothing changes", () => {
    const picked = withDepartmentColor({}, "CMSC", "violet");
    expect(departmentColorOverrides(picked)).toEqual({ CMSC: "violet" });
    expect(withDepartmentColor(picked, "CMSC", "violet")).toBe(picked);
    const changed = withDepartmentColor(picked, "CMSC", "teal");
    expect(departmentColorOverrides(changed)).toEqual({ CMSC: "teal" });
    const cleared = withDepartmentColor(changed, "CMSC", null);
    expect(departmentColorOverrides(cleared)).toEqual({});
    expect(withDepartmentColor(cleared, "CMSC", null)).toBe(cleared);
  });

  it("keeps the other keys, and the newest picks past the most kept", () => {
    let prefs = SyncedPrefsSchema.parse({
      home: { dismissed: ["install"] },
      plan: { later: true },
    });
    for (let i = 0; i <= DEPARTMENT_COLORS_MAX; i++)
      prefs = withDepartmentColor(
        prefs,
        `A${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}A`,
        "blue",
      );
    const picks = Object.keys(departmentColorOverrides(prefs));
    expect(picks).toHaveLength(DEPARTMENT_COLORS_MAX);
    expect(picks).not.toContain("AAAA");
    expect(prefs.home).toEqual({ dismissed: ["install"] });
    expect(SyncedPrefsSchema.parse(prefs)).toEqual(prefs);
    expect(prefs.plan).toMatchObject({ later: true });
  });

  it("parses old prefs, and turns away a key that isn't a department", () => {
    expect(SyncedPrefsSchema.parse({}).plan).toBeUndefined();
    expect(
      SyncedPrefsSchema.safeParse({
        plan: { departmentColors: { cmsc: "blue" } },
      }).success,
    ).toBe(false);
    expect(
      SyncedPrefsSchema.safeParse({
        plan: { departmentColors: { CMSC: "red" } },
      }).success,
    ).toBe(false);
  });
});
