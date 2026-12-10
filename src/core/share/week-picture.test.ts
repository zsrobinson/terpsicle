import { describe, expect, it } from "vitest";
import { aCourse, anUntimedMeeting, aSection, aTimedMeeting } from "~/fixtures";
import type { SectionRef } from "../catalog/catalog-index";
import { type Course, type Section, sectionKey } from "../schema";
import {
  WEEK_PICTURE,
  weekPictureFileName,
  weekPictureLayout,
} from "./week-picture";

function ref(
  course: Course,
  section: Section = course.sections[0] ?? aSection(),
): SectionRef {
  return { key: sectionKey(course.code, section.code), course, section };
}

const cmsc351 = aCourse({
  code: "CMSC351",
  sections: [aSection({ meetings: [aTimedMeeting()] })],
});
const engl393 = aCourse({
  code: "ENGL393",
  sections: [
    aSection({
      meetings: [
        aTimedMeeting({
          days: ["Tu", "Th"],
          start: 14 * 60,
          end: 15 * 60 + 15,
        }),
      ],
    }),
  ],
});

function layout(sections: readonly SectionRef[], colors = {}) {
  return weekPictureLayout({
    title: "Schedule A",
    subtitle: "Spring 2027",
    sections,
    colors,
  });
}

describe("weekPictureLayout", () => {
  it("draws the weekdays from 8am to 5pm when the classes fit inside", () => {
    const week = layout([ref(cmsc351), ref(engl393)]);
    expect(week.days.map((d) => d.label)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
    ]);
    expect(week.hours.map((h) => h.label)).toEqual([
      "8am",
      "9am",
      "10am",
      "11am",
      "12pm",
      "1pm",
      "2pm",
      "3pm",
      "4pm",
      "5pm",
    ]);
    expect(week.grid.height).toBe(9 * WEEK_PICTURE.hourHeight);
    expect(week.title).toBe("Schedule A");
    expect(week.subtitle).toBe("Spring 2027");
    expect(week.footer).toBeNull();
  });

  it("puts each meeting in its day's column, at its time, in its course color", () => {
    const week = layout([ref(cmsc351), ref(engl393)], {
      CMSC351: "green",
      ENGL393: "purple",
    });
    // MWF for CMSC351, TuTh for ENGL393.
    expect(week.classes).toHaveLength(5);
    const monday = week.days[0];
    const cmsc = week.classes.find(
      (c) =>
        c.code === "CMSC351" &&
        monday &&
        c.x >= monday.x &&
        c.x < monday.x + monday.width,
    );
    expect(cmsc?.color).toBe("green");
    expect(cmsc?.time).toBe("10am–10:50am");
    // 10am is two hours below the 8am line.
    const tenAm = week.grid.y + 2 * WEEK_PICTURE.hourHeight;
    expect(cmsc?.y).toBeCloseTo(tenAm + 1);
    const engl = week.classes.filter((c) => c.code === "ENGL393");
    expect(engl.map((c) => c.color)).toEqual(["purple", "purple"]);
    expect(engl[0]?.time).toBe("2pm–3:15pm");
    // Every box stays inside the grid.
    for (const c of week.classes) {
      expect(c.x).toBeGreaterThanOrEqual(week.grid.x);
      expect(c.x + c.width).toBeLessThanOrEqual(week.grid.x + week.grid.width);
      expect(c.y + c.height).toBeLessThanOrEqual(
        week.grid.y + week.grid.height,
      );
    }
  });

  it("grows the hours and adds a weekend column only when a class needs them", () => {
    const evening = aCourse({
      code: "MUSC130",
      sections: [
        aSection({
          meetings: [
            aTimedMeeting({ days: ["Sa"], start: 18 * 60, end: 19 * 60 + 30 }),
          ],
        }),
      ],
    });
    const week = layout([ref(cmsc351), ref(evening)]);
    expect(week.days.map((d) => d.day)).toEqual([
      "M",
      "Tu",
      "W",
      "Th",
      "F",
      "Sa",
    ]);
    expect(week.hours.at(-1)?.label).toBe("8pm");
    expect(week.hours[0]?.label).toBe("8am");
  });

  it("sets overlapping classes side by side", () => {
    const clash = aCourse({
      code: "STAT400",
      sections: [
        aSection({
          meetings: [aTimedMeeting({ days: ["M"], start: 630, end: 700 })],
        }),
      ],
    });
    const week = layout([ref(cmsc351), ref(clash)]);
    const monday = week.classes.filter((c) => c.x < (week.days[1]?.x ?? 0));
    expect(monday).toHaveLength(2);
    const [a, b] = [...monday].sort((p, q) => p.x - q.x);
    expect(a && b && a.x + a.width).toBeLessThanOrEqual(b?.x ?? 0);
  });

  it("leaves the times off a box too short for two lines", () => {
    const short = aCourse({
      code: "PHYS299",
      sections: [
        aSection({
          meetings: [aTimedMeeting({ days: ["F"], start: 480, end: 505 })],
        }),
      ],
    });
    const [box] = layout([ref(short)]).classes;
    expect(box?.code).toBe("PHYS299");
    expect(box?.time).toBeNull();
  });

  it("names the sections with no set times under the grid", () => {
    const online = aCourse({
      code: "ENGL101",
      sections: [aSection({ meetings: [anUntimedMeeting()] })],
    });
    const week = layout([ref(cmsc351), ref(online)]);
    expect(week.footer).toBe("No set times: ENGL101");
    expect(week.classes.every((c) => c.code !== "ENGL101")).toBe(true);
    expect(week.height).toBe(
      week.grid.y +
        week.grid.height +
        WEEK_PICTURE.footerHeight +
        WEEK_PICTURE.padding,
    );
  });

  it("still lays out an empty week", () => {
    const week = layout([]);
    expect(week.classes).toEqual([]);
    expect(week.days).toHaveLength(5);
    expect(week.footer).toBeNull();
  });
});

describe("weekPictureFileName", () => {
  it("names the file for the plan", () => {
    expect(weekPictureFileName("Schedule A")).toBe("Schedule A week.png");
  });

  it("drops what a file system won't take", () => {
    expect(weekPictureFileName('Fall: "the real one"/v2')).toBe(
      "Fall the real one v2 week.png",
    );
    expect(weekPictureFileName("..hidden\nplan")).toBe("hidden plan week.png");
  });

  it("falls back when nothing is left", () => {
    expect(weekPictureFileName("  /// ")).toBe("Schedule week.png");
  });
});
