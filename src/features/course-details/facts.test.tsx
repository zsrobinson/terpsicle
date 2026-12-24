import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sectionKey } from "~/core/schema";
import { aCourse, aSection } from "~/fixtures";
import { TooltipProvider } from "~/ui/tooltip";
import { CourseFacts } from "./facts";

const course = aCourse({ sections: [aSection({ code: "0101" })] });

function openSeats(seatsTerm?: string) {
  render(
    <TooltipProvider>
      <CourseFacts
        course={course}
        offering={null}
        planetTerp={null}
        ptLoading={false}
        ptFailed={false}
        seats={{ [sectionKey(course.code, "0101")]: [4, 30, 0, null] }}
        seatsTerm={seatsTerm}
        onOpenCourse={() => {}}
      />
    </TooltipProvider>,
  );
  return screen.getByTestId("open-seats");
}

describe("open seats", () => {
  it("say which term they're for, where the page has no term of its own", () => {
    expect(openSeats("Spring 2027")).toHaveTextContent(
      "4 of 30 in 1 section, Spring 2027",
    );
  });

  it("leave it to the page where the page has one", () => {
    expect(openSeats()).toHaveTextContent(/4 of 30 in 1 section$/);
  });
});
