import { describe, expect, it } from "vitest";
import { anUntimedMeeting, aSection, aTimedMeeting } from "~/fixtures";
import {
  instructorsLabel,
  sectionTimes,
  sectionTimesWords,
} from "./section-words";

const words = (section: Parameters<typeof aSection>[0]) =>
  sectionTimesWords(sectionTimes(aSection(section)));

describe("section words", () => {
  it("says every meeting whole, and what it is where it isn't a lecture", () => {
    expect(
      words({
        meetings: [
          aTimedMeeting({ days: ["M", "W", "F"], start: 660, end: 710 }),
          aTimedMeeting({
            days: ["F"],
            start: 720,
            end: 770,
            kind: "discussion",
          }),
        ],
      }),
    ).toBe("MWF 11–11:50am + Discussion F 12–12:50pm");
    expect(
      words({
        meetings: [
          aTimedMeeting({ days: ["Tu"], start: 690, end: 770 }),
          aTimedMeeting({ days: ["Th"], start: 840, end: 890 }),
        ],
      }),
    ).toBe("Tu 11:30am–12:50pm + Th 2–2:50pm");
  });

  it("says a narrow row's other meetings by their start, each its own", () => {
    const lab = aTimedMeeting({
      days: ["F"],
      start: 720,
      end: 770,
      kind: "lab",
    });
    const { more } = sectionTimes(
      aSection({ meetings: [aTimedMeeting({}), lab, lab] }),
    );
    expect(more.map((m) => m.start)).toEqual(["F 12pm", "F 12pm"]);
    expect(new Set(more.map((m) => m.id)).size).toBe(2);
  });

  it("says Online for async sections and No set times for TBA", () => {
    expect(
      words({ delivery: "online-async", meetings: [anUntimedMeeting()] }),
    ).toBe("Online");
    expect(words({ meetings: [] })).toBe("No set times");
  });

  it("names instructors, or says TBA", () => {
    expect(instructorsLabel(aSection({ instructors: [] }))).toBe(
      "Instructor TBA",
    );
    expect(
      instructorsLabel(aSection({ instructors: ["Ada Brandt", "Bo Chen"] })),
    ).toBe("Ada Brandt, Bo Chen");
  });
});
