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
  it("says the first meeting whole and each other by its start", () => {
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
    ).toBe("MWF 11–11:50am + discussion F 12pm");
    expect(
      words({
        meetings: [
          aTimedMeeting({ days: ["Tu"], start: 690, end: 770 }),
          aTimedMeeting({ days: ["Th"], start: 840, end: 890 }),
        ],
      }),
    ).toBe("Tu 11:30am–12:50pm + Th 2pm");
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
