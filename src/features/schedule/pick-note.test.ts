import { describe, expect, it } from "vitest";
import { aCourse, aSection } from "~/fixtures";
import { pickNote } from "./pick-note";

describe("pickNote", () => {
  const two = aCourse({
    sections: [aSection({ code: "0101" }), aSection({ code: "0201" })],
  });

  it("says what tapping a section does", () => {
    expect(pickNote(two, null, false)?.raised).toBe(
      "Tap a section above to add it",
    );
    expect(pickNote(two, "0101", false)?.raised).toBe(
      "Tap a section above to switch",
    );
    expect(pickNote(two, null, false)?.resting).toBe("Tap a section to add it");
    expect(pickNote(two, null, true)?.raised).toBe("Save a copy to add it");
  });

  it("says nothing where the week has nothing to tap", () => {
    const one = aCourse({ sections: [aSection({ code: "0101" })] });
    expect(pickNote(one, "0101", false)).toBeNull();
    // Testudo has no times for it yet (GEMS208F).
    const untimed = aCourse({
      sections: [aSection({ code: "0101", meetings: [] })],
    });
    expect(pickNote(untimed, null, false)).toBeNull();
    expect(pickNote(aCourse({ sections: [] }), null, false)).toBeNull();
  });
});
