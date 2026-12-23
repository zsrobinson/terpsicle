import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { testudoCourseUrl } from "~/core/schema/keys";
import { aCourse } from "~/fixtures";
import { DetailsHeader } from "./header";

const show = (description: string) =>
  render(
    <DetailsHeader
      course={aCourse({ code: "PSYC100", description })}
      facts={null}
      testudoUrl={testudoCourseUrl("202701", "PSYC100")}
      aboutOpen={false}
      onAbout={() => undefined}
    />,
  );

describe("a course's description", () => {
  it("offers Testudo's page in place of a link the catalog lost", () => {
    show("An introduction to psychology. Click here for course syllabus.");
    expect(
      screen.getByText("An introduction to psychology."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/click here/i)).toBeNull();
    expect(
      screen.getByRole("link", { name: "More on Testudo" }),
    ).toHaveAttribute("href", testudoCourseUrl("202701", "PSYC100"));
  });

  it("offers nothing more when the words are whole", () => {
    show("An introduction to psychology.");
    expect(screen.queryByRole("link", { name: "More on Testudo" })).toBeNull();
  });
});
