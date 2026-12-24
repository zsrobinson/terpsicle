import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import {
  COURSE_INDEX_MANIFEST_KEY,
  courseSearchKey,
  planetTerpIndexKey,
} from "~/core/schema";
import {
  aCourseIndexManifest,
  aCourseSearchFile,
  aPlanetTerpIndex,
  aPlanetTerpManifest,
  FIXTURE_HASH,
} from "~/fixtures";
import { SearchBox } from "./search-box";
import {
  fakeReviewsClient,
  publishFiles,
  renderPage,
  resetReviewsUi,
  setAccount,
} from "./testing";

// The thin /reviews' box (`outside`): every result opens on PlanetTerp, and
// no page of ours lists the ones that don't fit.

const SMITHS = ["Ann", "Bo", "Cy", "Di", "Ed", "Flo", "Gus"];

beforeEach(() => {
  resetReviewsUi();
  setAccount({ reviews: "on" });
  fakeReviewsClient();
  publishFiles({
    [COURSE_INDEX_MANIFEST_KEY]: aCourseIndexManifest(),
    [courseSearchKey(FIXTURE_HASH)]: aCourseSearchFile({
      courses: [["BMGT398", "Smith Start Mentorship", 3, 3, []]],
    }),
    "planetterp/manifest.json": aPlanetTerpManifest({
      index: { hash: FIXTURE_HASH },
    }),
    [planetTerpIndexKey(FIXTURE_HASH)]: aPlanetTerpIndex({
      instructors: Object.fromEntries(
        SMITHS.map((first) => [
          `smith_${first.toLowerCase()}`,
          [`${first} Smith`, ["ENGL"]],
        ]),
      ),
    }),
  });
});

const names = () =>
  screen.getAllByRole("option").map((o) => o.textContent ?? "");

describe("the thin page's search", () => {
  it("says how many more match, and lists them in place, by pointer or by Enter", async () => {
    const user = userEvent.setup();
    await renderPage(<SearchBox variant="page" outside />);
    const box = screen.getByRole("combobox");
    await user.type(box, "smith");
    const more = await screen.findByRole("option", {
      name: "2 more instructors",
    });
    // Courses still show without a scroll past every Smith.
    expect(names()).toHaveLength(7);
    expect(names().at(-1)).toContain("BMGT398");
    await user.click(more);
    expect(
      await screen.findByRole("option", { name: /Gus Smith/ }),
    ).toHaveAttribute("href", "https://planetterp.com/professor/smith_gus");
    expect(screen.queryByRole("option", { name: /more/ })).toBeNull();
    expect(names()).toHaveLength(8);

    // Something else typed starts folded again; the keyboard opens it too.
    await user.clear(box);
    await user.type(box, "smit");
    await screen.findByRole("option", { name: "2 more instructors" });
    for (let i = 0; i < 5; i++) fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(
      await screen.findByRole("option", { name: /Gus Smith/ }),
    ).toBeVisible();
  });

  it("offers no page of every result: there isn't one", async () => {
    const user = userEvent.setup();
    await renderPage(<SearchBox variant="page" outside />);
    await user.type(screen.getByRole("combobox"), "smith");
    await screen.findByRole("option", { name: "2 more instructors" });
    expect(screen.queryByRole("option", { name: /Every result/ })).toBeNull();
  });
});
