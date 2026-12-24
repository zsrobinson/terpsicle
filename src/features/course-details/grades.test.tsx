import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  aCourse,
  aGradeRecord,
  anInstructor,
  aPlanetTerpDept,
  aSection,
  someCourseGrades,
  someGrades,
} from "~/fixtures";
import { quietTooltips, TooltipProvider } from "~/ui/tooltip";
import { Grades } from "./grades";

/** A chip's words: the face you see, not the unseen copy that sets its width. */
function chipNames(group: HTMLElement): string[] {
  return within(group)
    .getAllByRole("radio")
    .map(
      (r) => r.querySelector(":scope > :not([aria-hidden])")?.textContent ?? "",
    );
}

// Three instructors in PlanetTerp's history; only Ada Brandt teaches this term.
const course = aCourse({
  sections: [aSection({ instructors: ["Ada Brandt"] })],
});
const planetTerp = aPlanetTerpDept({
  instructors: {
    brandt: anInstructor(),
    cole: anInstructor({ slug: "cole", name: "Ben Cole" }),
    ames: anInstructor({ slug: "ames", name: "Cy Ames" }),
  },
  names: { "ada brandt": "brandt" },
  courses: {
    CMSC351: someCourseGrades({
      byInstructor: {
        brandt: aGradeRecord(),
        cole: aGradeRecord({
          counts: someGrades({ A: 200 }),
          latestTermId: "201701",
        }),
        ames: aGradeRecord(),
      },
    }),
  },
});

function renderGrades() {
  return render(
    <TooltipProvider>
      <Grades course={course} planetTerp={planetTerp} loading={false} />
    </TooltipProvider>,
  );
}

describe("Grades", () => {
  it("puts this term's instructors first, and the rest under Past instructors", async () => {
    const user = userEvent.setup();
    renderGrades();
    const chips = screen.getByRole("radiogroup", { name: "Whose grades" });
    expect(chipNames(chips)).toEqual(["All instructors", "Ada Brandt"]);
    expect(
      within(chips).getByRole("radio", { name: "All instructors" }),
    ).toHaveAttribute("aria-checked", "true");
    const sentence = () =>
      screen.getByText(/of letter grades were A or B/).textContent;
    const everyone = sentence();

    await user.click(
      within(chips).getByRole("button", { name: /Past instructors/ }),
    );
    expect(
      screen.getAllByRole("menuitemradio").map((i) => i.textContent),
    ).toEqual(["Ben Cole", "Cy Ames"]);
    await user.click(screen.getByRole("menuitemradio", { name: "Ben Cole" }));
    // The menu's chip keeps its words (RULES §1) and names the pick; no chip
    // is checked, and the line under the bars says whose grades these are.
    expect(
      within(chips).getByRole("button", { name: "Past instructors: Ben Cole" }),
    ).toBeInTheDocument();
    expect(
      within(chips).getByRole("radio", { name: "All instructors" }),
    ).toHaveAttribute("aria-checked", "false");
    // Years before the section's "through Spring 2026": when they last did.
    expect(screen.getByText(/^Ben Cole: /)).toHaveTextContent(
      /semesters?, last in Spring 2017\.$/,
    );
    expect(sentence()).not.toBe(everyone);
  });

  it("puts many of this term's instructors in a menu, not a wall of chips", async () => {
    const user = userEvent.setup();
    // ENGL101 has dozens: six here, past the chips' four.
    const names = ["Ada", "Bo", "Cy", "Di", "Ed", "Flo"].map(
      (first) => `${first} Lee`,
    );
    const slugs = names.map((n) => n.toLowerCase().replace(" ", "-"));
    const many = aCourse({
      sections: names.map((name, i) =>
        aSection({ code: `010${i + 1}`, instructors: [name] }),
      ),
    });
    const file = aPlanetTerpDept({
      instructors: Object.fromEntries(
        slugs.map((slug, i) => [slug, anInstructor({ slug, name: names[i] })]),
      ),
      names: Object.fromEntries(
        slugs.map((slug, i) => [names[i]?.toLowerCase(), slug]),
      ),
      courses: {
        CMSC351: someCourseGrades({
          byInstructor: Object.fromEntries(
            slugs.map((slug) => [slug, aGradeRecord()]),
          ),
        }),
      },
    });
    render(
      <TooltipProvider>
        <Grades course={many} planetTerp={file} loading={false} />
      </TooltipProvider>,
    );
    const chips = screen.getByRole("radiogroup", { name: "Whose grades" });
    expect(chipNames(chips)).toEqual(["All instructors"]);
    await user.click(
      within(chips).getByRole("button", { name: /This term's 6/ }),
    );
    expect(
      screen.getAllByRole("menuitemradio").map((i) => i.textContent),
    ).toEqual(names);
    await user.click(screen.getByRole("menuitemradio", { name: "Di Lee" }));
    // The menu's button names who's shown.
    expect(
      within(chips).getByRole("button", { name: "This term's 6: Di Lee" }),
    ).toBeInTheDocument();
  });

  it("draws no tooltip on a chip whose words are whole", () => {
    renderGrades();
    const chips = screen.getByRole("radiogroup", { name: "Whose grades" });
    for (const chip of within(chips).getAllByRole("radio"))
      expect(chip).not.toHaveAttribute("data-tooltip");
  });

  it("draws the bars under the sentence", () => {
    renderGrades();
    expect(screen.getByTestId("grade-bars")).toBeInTheDocument();
    expect(screen.getByText(/students over 6 semesters/)).toBeInTheDocument();
  });

  it("names the shades, and says a segment's share is of all grades", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider delayDuration={0}>
        <Grades course={course} planetTerp={planetTerp} loading={false} />
      </TooltipProvider>,
    );
    const legend = screen.getByRole("list", { name: "Shades" });
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((i) => i.textContent),
    ).toEqual(["Plus", "Straight", "Minus"]);
    const plainA = document.querySelector('[data-grade="A"]');
    if (!plainA) throw new Error("no plain A segment");
    // The first test's menu hushed tooltips as it closed; this is a new page.
    quietTooltips(0);
    await user.hover(plainA);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      /^A: [\d,]+ students · \d+% of all grades$/,
    );
  });

  it("says when PlanetTerp has nothing", () => {
    render(
      <TooltipProvider>
        <Grades
          course={aCourse({ code: "CMSC999" })}
          planetTerp={planetTerp}
          loading={false}
        />
      </TooltipProvider>,
    );
    expect(
      screen.getByText("PlanetTerp has no grades for CMSC999 yet."),
    ).toBeInTheDocument();
  });

  it("says the file didn't load, rather than that there are no grades", () => {
    render(
      <TooltipProvider>
        <Grades course={course} planetTerp={null} loading={false} failed />
      </TooltipProvider>,
    );
    expect(
      screen.getByText(/Couldn't load grades from PlanetTerp/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/has no grades/)).toBeNull();
  });
});
