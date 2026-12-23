import { describe, expect, it } from "vitest";
import { aCourse, anUntimedMeeting, aSection } from "~/fixtures";
import { pickNote } from "./drawer-note";

describe("pickNote", () => {
  const two = aCourse({
    sections: [aSection({ code: "0101" }), aSection({ code: "0201" })],
  });

  it("says what tapping a section does", () => {
    expect(pickNote(two, null, false)).toBe("Tap a section to add it");
    expect(pickNote(two, "0101", false)).toBe("Tap a section to switch");
    expect(pickNote(two, null, true)).toBe("Save a copy to add it");
  });

  it("says why the week has none of a course's sections", () => {
    const withMeetings = (section: Parameters<typeof aSection>[0]) =>
      pickNote(
        aCourse({ sections: [aSection({ code: "0101", ...section })] }),
        null,
        false,
      );
    // Testudo has no times for it (GEMS208F); its row has Testudo's words.
    expect(withMeetings({ meetings: [] })).toBe("No set times");
    expect(
      withMeetings({
        delivery: "online-async",
        meetings: [anUntimedMeeting()],
      }),
    ).toBe("Online, no set times");
    expect(
      withMeetings({ delivery: "f2f", meetings: [anUntimedMeeting()] }),
    ).toBe("No set times yet");
  });

  it("says nothing of a course whose one section is on the week, or that has none", () => {
    const one = aCourse({ sections: [aSection({ code: "0101" })] });
    expect(pickNote(one, "0101", false)).toBeNull();
    expect(pickNote(aCourse({ sections: [] }), null, false)).toBeNull();
  });
});
