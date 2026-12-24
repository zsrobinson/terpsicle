import { describe, expect, it } from "vitest";
import type { FitLabel } from "~/core/schema";
import { anUntimedMeeting, aTbaMeeting, aTimedMeeting } from "~/fixtures";
import {
  compactTimeRange,
  deliveryWords,
  fitTone,
  fitWords,
  genEdGroupWords,
  meetingKindWords,
  meetingWords,
  permissionWords,
} from "./words";

const LABELS: readonly [FitLabel, string, string][] = [
  [{ kind: "fits" }, "Fits", "ok"],
  [{ kind: "in-plan" }, "In your schedule", "plain"],
  [{ kind: "no-set-times" }, "No set times", "muted"],
  [
    { kind: "overlaps", with: { kind: "course", courseCode: "ENGL393" } },
    "Overlaps ENGL393",
    "warn",
  ],
  [
    {
      kind: "overlaps",
      with: { kind: "block", blockId: "work", label: "Work" },
    },
    "Overlaps Work",
    "warn",
  ],
  [
    {
      kind: "not-enough-time",
      direction: "after",
      courseCode: "CMSC330",
    },
    "Not enough time after CMSC330",
    "error",
  ],
];

describe("fit labels", () => {
  it.each(LABELS)("%o reads %s", (label, full, tone) => {
    expect(fitWords(label)).toBe(full);
    expect(fitTone(label)).toBe(tone);
  });
});

describe("meeting words", () => {
  it("reads days, times, room and kind", () => {
    expect(meetingWords(aTimedMeeting())).toBe("MWF 10–10:50am IRB 0324");
    expect(
      meetingWords(
        aTimedMeeting({
          days: ["Tu"],
          start: 840,
          end: 890,
          kind: "discussion",
          building: "ESJ",
          room: "2101",
        }),
      ),
    ).toBe("Tu 2–2:50pm ESJ 2101 discussion");
  });

  it("leaves out the kind or the place when asked", () => {
    const lab = aTimedMeeting({
      days: ["Th"],
      kind: "lab",
      start: 780,
      end: 890,
    });
    expect(meetingWords(lab, { kind: false })).toBe("Th 1–2:50pm IRB 0324");
    expect(meetingWords(lab, { kind: false, place: false })).toBe(
      "Th 1–2:50pm",
    );
  });

  it("keeps both halves of a range that crosses noon", () => {
    expect(compactTimeRange(690, 740)).toBe("11:30am–12:20pm");
    expect(compactTimeRange(540, 590)).toBe("9–9:50am");
    expect(compactTimeRange(720, 770)).toBe("12–12:50pm");
  });

  it("says when there are no set times", () => {
    expect(meetingWords(anUntimedMeeting())).toBe("Online, no set times");
    expect(meetingWords(aTbaMeeting())).toBe("Times TBA ESJ 2101 (discussion)");
  });

  it("says each meeting's kind as its whole word, never a piece of one", () => {
    // Owner, review round 15: "Never 'Dis', 'Disc' or any fragment."
    expect(
      (["lecture", "discussion", "lab", "other"] as const).map(
        (k) => meetingKindWords(k).long,
      ),
    ).toEqual(["Lecture", "Discussion", "Lab", "Meeting"]);
    expect(Object.keys(meetingKindWords("discussion"))).toEqual(["long"]);
  });
});

describe("deliveryWords", () => {
  it("chips everything but in-person", () => {
    expect(deliveryWords("f2f")).toBeNull();
    expect(deliveryWords("blended")).toBe("Blended");
    expect(deliveryWords("online-sync")).toBe("Online");
    expect(deliveryWords("online-async")).toBe("Online, async");
  });
});

describe("genEdGroupWords", () => {
  it("spells out conditions", () => {
    expect(
      genEdGroupWords([
        { code: "DSNL", condition: "if taken with GEOL110" },
        { code: "DSNS" },
      ]),
    ).toBe("DSNL (if taken with GEOL110) or DSNS");
  });
});

describe("permissionWords", () => {
  it("puts Testudo's Perm Req in plain words", () => {
    expect(permissionWords("Perm Req")).toBe("Required from the department");
    // A flag Testudo adds later shows as written.
    expect(permissionWords("Dept Consent")).toBe("Dept Consent");
  });
});

describe("saysMeetingKinds", () => {
  it("says Lec, Dis and Lab only when a course has more than lectures", async () => {
    const { saysMeetingKinds } = await import("./words");
    const { aCourse, aMeeting, aSection } = await import("~/fixtures");
    const lectures = aCourse({
      sections: [aSection({ meetings: [aMeeting({ kind: "lecture" })] })],
    });
    expect(saysMeetingKinds(lectures)).toBe(false);
    const withDiscussion = aCourse({
      sections: [
        aSection({
          meetings: [
            aMeeting({ kind: "lecture" }),
            aMeeting({ kind: "discussion" }),
          ],
        }),
      ],
    });
    expect(saysMeetingKinds(withDiscussion)).toBe(true);
  });
});

describe("descriptionParts", () => {
  it("leaves out a link's words, which the catalog has without the link", async () => {
    const { descriptionParts } = await import("./words");
    // PSYC100, WEID139T and GVPT356, Spring 2027.
    expect(
      descriptionParts(
        "Research requirement: may involve participation in research. Click here for course syllabus.",
      ),
    ).toEqual({
      text: "Research requirement: may involve participation in research.",
      more: true,
    });
    expect(descriptionParts("Click here for more course information.")).toEqual(
      { text: null, more: true },
    );
    expect(
      descriptionParts(
        "An Ideas Course (AIE): http://ter.ps/iamFEARLESS Click here for more information on the Fearless Ideas Courses.",
      ),
    ).toEqual({
      text: "An Ideas Course (AIE): http://ter.ps/iamFEARLESS",
      more: true,
    });
  });

  it("keeps every other description as Testudo wrote it", async () => {
    const { descriptionParts } = await import("./words");
    const clicks = "Students learn to work with click stream data. (Lab too.)";
    expect(descriptionParts(clicks)).toEqual({ text: clicks, more: false });
    expect(descriptionParts(null)).toEqual({ text: null, more: false });
  });
});

describe("sectionNoteParts", () => {
  it("splits who can register from the rest, and keeps every other word", async () => {
    const { sectionNoteParts } = await import("./words");
    expect(
      sectionNoteParts(
        "Course will be based on the Android platform. (No Android hardware is required -- students can use simulators.)",
        null,
      ),
    ).toEqual({
      restriction: null,
      other:
        "Course will be based on the Android platform. (No Android hardware is required -- students can use simulators.)",
      more: false,
    });
    const restriction =
      "These sections are currently restricted to students with less than 60 credit hours completed.";
    expect(
      sectionNoteParts(
        `${restriction} For further information, please click here.`,
        restriction,
      ),
    ).toEqual({ restriction, other: null, more: true });
    expect(sectionNoteParts(null, null)).toEqual({
      restriction: null,
      other: null,
      more: false,
    });
  });
});
